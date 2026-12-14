import { NextResponse } from "next/server";
import { ImageValidationError, validateAuditImage } from "@/lib/ai/image-validation";
import { isWebsiteCaptureViewport, normalizeWebsiteUrl, WEBSITE_CAPTURE_VIEWPORTS } from "@/lib/domain";
import { captureRateLimiter, getClientIp } from "@/lib/security/rate-limiter";
import { validateSafeUrlSyntax } from "@/lib/security/ssrf-firewall";
import {
  captureWebsiteImage,
  getWebsiteCaptureProvider,
  WebsiteCaptureError,
} from "@/lib/website-capture/provider";
import { reconstructEditorDocumentFromDom } from "@/lib/reconstruction/website-dom-reconstructor";

const MAX_CAPTURE_REQUEST_BYTES = 16 * 1024;
const CAPTURE_TIMEOUT_MS = 45_000;

export const maxDuration = 60;

class InvalidCaptureRequestError extends Error {
  constructor() {
    super("The website capture request is invalid.");
    this.name = "InvalidCaptureRequestError";
  }
}

function captureErrorResponse(error: string, status: number) {
  return NextResponse.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readCaptureRequest(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new InvalidCaptureRequestError();
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_CAPTURE_REQUEST_BYTES) {
    throw new InvalidCaptureRequestError();
  }
  if (!request.body) throw new InvalidCaptureRequestError();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CAPTURE_REQUEST_BYTES) {
        await reader.cancel();
        throw new InvalidCaptureRequestError();
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof InvalidCaptureRequestError) throw error;
    throw new InvalidCaptureRequestError();
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown;
  } catch {
    throw new InvalidCaptureRequestError();
  }
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = captureRateLimiter.consume(clientIp);
    if (!rateLimit.allowed) {
      return captureErrorResponse("Too many website capture requests. Please try again later.", 429);
    }

    const body = await readCaptureRequest(request);
    if (typeof body !== "object" || body === null || !("url" in body) || typeof body.url !== "string") {
      return captureErrorResponse("Enter a valid HTTP or HTTPS website URL.", 400);
    }
    const url = normalizeWebsiteUrl(body.url);
    if (!url) {
      return captureErrorResponse("Enter a valid HTTP or HTTPS website URL.", 400);
    }

    const ssrfCheck = validateSafeUrlSyntax(url);
    if (!ssrfCheck.ok) {
      return captureErrorResponse(ssrfCheck.reason, ssrfCheck.errorCode === "PRIVATE_IP_BLOCKED" || ssrfCheck.errorCode === "LOCALHOST_BLOCKED" ? 403 : 400);
    }
    const viewportValue = "viewport" in body ? body.viewport : "desktop";
    if (!isWebsiteCaptureViewport(viewportValue) || "width" in body || "height" in body) {
      return captureErrorResponse("Choose a supported website capture viewport.", 400);
    }
    const includeSnapshot = "includeSnapshot" in body && body.includeSnapshot === true;
    const projectId =
      "projectId" in body && typeof body.projectId === "string" && body.projectId.trim()
        ? body.projectId.trim().slice(0, 120)
        : "website";
    const viewport = WEBSITE_CAPTURE_VIEWPORTS[viewportValue];

    const capturedImage = await captureWebsiteImage(
      getWebsiteCaptureProvider(),
      url,
      CAPTURE_TIMEOUT_MS,
      viewport,
    );
    const captureFile = new File(
      [new Uint8Array(capturedImage.bytes)],
      capturedImage.fileName,
      { type: capturedImage.mimeType },
    );
    const validatedImage = await validateAuditImage(captureFile);

    if (includeSnapshot) {
      const reconstruction = reconstructEditorDocumentFromDom(capturedImage.domSnapshot, {
        projectId,
      });
      const imageBase64 = Buffer.from(validatedImage.bytes).toString("base64");
      const payload = {
        ok: true,
        mimeType: validatedImage.mimeType,
        width: capturedImage.width,
        height: capturedImage.height,
        viewport: viewportValue,
        ...(capturedImage.title ? { title: capturedImage.title } : {}),
        imageBase64,
        reconstruction,
      };
      // Keep JSON payload cleanly inside Vercel's 4.5 MB non-streaming limit.
      if (
        Buffer.byteLength(JSON.stringify(payload), "utf8") > 4_200_000 &&
        reconstruction.document?.reconstruction?.capturedWebsiteSnapshot
      ) {
        delete reconstruction.document.reconstruction.capturedWebsiteSnapshot;
      }
      return NextResponse.json(
        payload,
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    const responseBody = new Uint8Array(validatedImage.bytes).buffer;

    return new NextResponse(responseBody, {
      headers: {
        "Content-Type": validatedImage.mimeType,
        "Content-Length": String(validatedImage.sizeBytes),
        "X-Capture-Width": String(capturedImage.width),
        "X-Capture-Height": String(capturedImage.height),
        "X-Capture-Viewport": viewportValue,
        "Cache-Control": "no-store",
        "Content-Disposition": "attachment; filename=\"gocara-website-capture\"",
      },
    });
  } catch (error) {
    if (error instanceof InvalidCaptureRequestError) {
      return captureErrorResponse("The website capture request must be valid JSON.", 400);
    }
    if (error instanceof ImageValidationError) {
      return captureErrorResponse("The capture provider returned an unsupported image.", error.status);
    }
    if (error instanceof WebsiteCaptureError) {
      if (error.code === "unavailable") {
        return captureErrorResponse(
          error.detail || "Website screenshot capture is unavailable because no capture engine is configured.",
          503,
        );
      }
      if (error.code === "timeout") {
        return captureErrorResponse(
          error.detail || "Website screenshot capture timed out before the page finished loading. Try again later.",
          504,
        );
      }
      if (error.code === "blocked") {
        return captureErrorResponse(
          error.detail || "Only public HTTP or HTTPS websites can be captured.",
          403,
        );
      }
      return captureErrorResponse(
        error.detail || "Website screenshot capture failed while loading the target URL. Try again later.",
        502,
      );
    }

    console.error("Website capture request failed.", error instanceof Error ? error.name : "UnknownError");
    return captureErrorResponse("Website screenshot capture failed. Try again later.", 500);
  }
}
