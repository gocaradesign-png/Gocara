import { NextResponse } from "next/server";
import {
  isWebsiteCaptureViewport,
  MAX_WEBSITE_BATCH_CAPTURES,
  normalizeWebsiteUrl,
  WEBSITE_CAPTURE_VIEWPORTS,
  type WebsiteBatchCaptureResult,
} from "@/lib/domain";
import { ImageValidationError, validateAuditImage } from "@/lib/ai/image-validation";
import {
  captureWebsiteImage,
  discoverWebsitePages,
  getWebsiteCaptureProvider,
  getWebsiteDiscoveryProvider,
  WebsiteCaptureError,
  WebsiteDiscoveryError,
} from "@/lib/website-capture/provider";
import { resolvePublicWebsiteUrl, UnsafeWebsiteDestinationError } from "@/lib/website-capture/safe-egress-proxy";

const MAX_BATCH_REQUEST_BYTES = 32 * 1024;
const DISCOVERY_TIMEOUT_MS = 25_000;
const CAPTURE_TIMEOUT_MS = 45_000;

export const maxDuration = 60;

interface ValidatedBatchRequestBody {
  websiteUrl: string;
  pages: string[];
  viewport: string;
}

class InvalidBatchRequestError extends Error {}

function batchErrorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readBatchRequest(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new InvalidBatchRequestError();
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_BATCH_REQUEST_BYTES) throw new InvalidBatchRequestError();
  if (!request.body) throw new InvalidBatchRequestError();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BATCH_REQUEST_BYTES) {
        await reader.cancel();
        throw new InvalidBatchRequestError();
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof InvalidBatchRequestError) throw error;
    throw new InvalidBatchRequestError();
  } finally {
    reader.releaseLock();
  }

  const bodyBytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bodyBytes)) as unknown;
  } catch {
    throw new InvalidBatchRequestError();
  }
}

function normalizedPageUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname ||
      url.username || url.password) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function isValidBatchRequestBody(value: unknown): value is ValidatedBatchRequestBody {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "websiteUrl" in value &&
    "pages" in value &&
    "viewport" in value &&
    typeof value.websiteUrl === "string" &&
    Array.isArray(value.pages) &&
    value.pages.every((page) => typeof page === "string") &&
    typeof value.viewport === "string"
  );
}

function safeCaptureError(error: unknown): string {
  if (error instanceof WebsiteCaptureError) {
    if (error.code === "unavailable") return error.detail || "Website screenshot capture is unavailable right now.";
    if (error.code === "timeout") return error.detail || "This page took too long to capture. You can retry it.";
    if (error.code === "blocked") return error.detail || "This page or redirect was blocked because it left the public saved website origin.";
    return error.detail || "Website screenshot capture failed. You can retry this page.";
  }
  if (error instanceof ImageValidationError) {
    if (error.status === 413) return "The captured image was too large to display. You can retry this page.";
    if (error.status === 415) return "The capture provider returned an unsupported image. You can retry this page.";
  }
  return "Website screenshot capture failed. You can retry this page.";
}

function discoveryErrorResponse(error: WebsiteDiscoveryError) {
  if (error.code === "unavailable") return batchErrorResponse(error.detail || "Website page discovery is unavailable right now.", 503);
  if (error.code === "timeout") return batchErrorResponse(error.detail || "Website page discovery timed out. Try again later.", 504);
  if (error.code === "blocked") return batchErrorResponse(error.detail || "Pages must be discovered on the public saved website origin.", 403);
  return batchErrorResponse(error.detail || "Website page discovery failed. Try again later.", 502);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readBatchRequest(request);
  } catch {
    return batchErrorResponse("The batch capture request must be valid JSON.", 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body) ||
    Object.keys(body).length !== 3 || !("websiteUrl" in body) || !("pages" in body) || !("viewport" in body) ||
    typeof body.websiteUrl !== "string" || !Array.isArray(body.pages) ||
    !body.pages.every((page) => typeof page === "string")) {
    return batchErrorResponse("The batch capture request is incomplete or invalid.", 400);
  }
  if (!isValidBatchRequestBody(body)) {
    return batchErrorResponse("The batch capture request is incomplete or invalid.", 400);
  }
  if (body.pages.length > MAX_WEBSITE_BATCH_CAPTURES) {
    return batchErrorResponse(`Select no more than ${MAX_WEBSITE_BATCH_CAPTURES} pages to capture.`, 400);
  }
  if (body.pages.length < 1 || !isWebsiteCaptureViewport(body.viewport) ||
    "width" in body || "height" in body) {
    return batchErrorResponse("Choose at least one page and a supported capture viewport.", 400);
  }

  const savedUrl = normalizeWebsiteUrl(body.websiteUrl);
  if (!savedUrl || savedUrl !== body.websiteUrl) {
    return batchErrorResponse("Enter the normalized saved HTTP or HTTPS website URL.", 400);
  }
  const savedWebsiteUrl = normalizedPageUrl(savedUrl);
  if (!savedWebsiteUrl) return batchErrorResponse("Enter a valid saved website URL.", 400);
  const requestedUrls = body.pages.map((value) => normalizedPageUrl(value));
  if (requestedUrls.some((url) => !url) ||
    new Set(body.pages).size !== body.pages.length ||
    requestedUrls.some((url, index) => url?.toString() !== body.pages[index])) {
    return batchErrorResponse("Every selected page must be a unique normalized HTTP or HTTPS URL.", 400);
  }
  const pageUrls = requestedUrls as URL[];
  if (pageUrls.some((url) => url.origin !== savedWebsiteUrl.origin)) {
    return batchErrorResponse("Only discovered pages on the saved website origin can be captured.", 403);
  }

  try {
    await resolvePublicWebsiteUrl(savedWebsiteUrl.toString());
    for (const pageUrl of pageUrls) await resolvePublicWebsiteUrl(pageUrl.toString());
  } catch (error) {
    if (error instanceof UnsafeWebsiteDestinationError) {
      return batchErrorResponse("Only public HTTP or HTTPS pages on the saved website origin can be captured.", 403);
    }
    console.error("Website batch destination validation failed.", error instanceof Error ? error.name : "UnknownError");
    return batchErrorResponse("The selected pages could not be validated. Try again later.", 502);
  }

  let discoveredPages;
  try {
    discoveredPages = await discoverWebsitePages(
      getWebsiteDiscoveryProvider(),
      savedUrl,
      DISCOVERY_TIMEOUT_MS,
    );
  } catch (error) {
    if (error instanceof WebsiteDiscoveryError) return discoveryErrorResponse(error);
    console.error("Website batch discovery failed.", error instanceof Error ? error.name : "UnknownError");
    return batchErrorResponse("Website page discovery failed. Try again later.", 502);
  }

  const discoveryByUrl = new Map(discoveredPages.map((page) => [page.url, page]));
  const authorizedPages = body.pages.map((url) => discoveryByUrl.get(url));
  if (authorizedPages.some((page) => !page)) {
    return batchErrorResponse("One or more selected pages are no longer in the saved website discovery results. Discover pages again.", 403);
  }

  const viewportName = body.viewport;
  const viewport = WEBSITE_CAPTURE_VIEWPORTS[viewportName];
  const captureProvider = getWebsiteCaptureProvider();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (let index = 0; index < pageUrls.length; index += 1) {
        const requestedUrl = body.pages[index] as string;
        const normalizedUrl = pageUrls[index].toString();
        const discoveredPage = authorizedPages[index]!;
        controller.enqueue(encoder.encode(`${JSON.stringify({
          type: "progress",
          current: index + 1,
          total: pageUrls.length,
          requestedUrl,
        })}\n`));

        let result: WebsiteBatchCaptureResult;
        try {
          const capturedImage = await captureWebsiteImage(
            captureProvider,
            normalizedUrl,
            CAPTURE_TIMEOUT_MS,
            viewport,
            savedWebsiteUrl.origin,
          );
          const captureFile = new File(
            [new Uint8Array(capturedImage.bytes)],
            capturedImage.fileName,
            { type: capturedImage.mimeType },
          );
          const validatedImage = await validateAuditImage(captureFile);
          result = {
            requestedUrl,
            normalizedUrl,
            pathname: pageUrls[index].pathname,
            ...(capturedImage.title || discoveredPage?.title
              ? { title: capturedImage.title ?? discoveredPage?.title }
              : {}),
            viewport: viewportName,
            imageWidth: capturedImage.width,
            imageHeight: capturedImage.height,
            status: "captured",
            imageMimeType: validatedImage.mimeType,
            imageBase64: Buffer.from(validatedImage.bytes).toString("base64"),
          };
        } catch (error) {
          if (!(error instanceof WebsiteCaptureError) && !(error instanceof ImageValidationError)) {
            console.error("Website batch page capture failed.", error instanceof Error ? error.name : "UnknownError");
          }
          result = {
            requestedUrl,
            normalizedUrl,
            pathname: pageUrls[index].pathname,
            ...(discoveredPage?.title ? { title: discoveredPage.title } : {}),
            viewport: viewportName,
            status: "failed",
            errorMessage: safeCaptureError(error),
          };
        }

        controller.enqueue(encoder.encode(`${JSON.stringify({ type: "result", result })}\n`));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
