import "server-only";

import { validateAuditImage } from "@/lib/ai/image-validation";
import type { AuditImage } from "@/lib/ai/provider";
import { MAX_SCREENSHOT_BYTES } from "@/lib/domain";
import { FigmaProviderError } from "@/lib/figma/provider";
import { resolvePublicWebsiteUrl, UnsafeWebsiteDestinationError } from "@/lib/website-capture/safe-egress-proxy";

export type FigmaDownloadUrlResolver = (value: string) => Promise<URL>;

/**
 * Validates a rendered image location that Figma returned.
 *
 * The location is a temporary signed asset URL. It is only ever used server side to
 * download the image, and it is never returned to a client, logged, or persisted.
 * The existing public destination guard is reused so the download cannot be pointed at a
 * private or loopback address.
 */
export async function resolveFigmaDownloadUrl(value: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new FigmaProviderError("failed", "Figma returned an invalid image location.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new FigmaProviderError("failed", "Figma returned an unusable image location.");
  }
  try {
    await resolvePublicWebsiteUrl(url.toString());
  } catch (error) {
    if (error instanceof UnsafeWebsiteDestinationError) {
      throw new FigmaProviderError("failed", "Figma returned an image location that is not a public address.");
    }
    throw new FigmaProviderError("failed", "The rendered Figma image location could not be validated.");
  }
  return url;
}

/** Reads the pixel size of a PNG from its IHDR chunk. Returns null when it cannot be read. */
export function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  // 8 byte signature, then the IHDR length and type, then width and height.
  if (bytes.length < 24) return null;
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    if (width <= 0 || height <= 0) return null;
    return { width, height };
  } catch {
    return null;
  }
}

async function readBoundedResponseBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new FigmaProviderError("failed", "The rendered Figma image was too large to import.");
  }
  if (!response.body) {
    throw new FigmaProviderError("failed", "The rendered Figma image could not be read.");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new FigmaProviderError("failed", "The rendered Figma image was too large to import.");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof FigmaProviderError) throw error;
    throw new FigmaProviderError("failed", "The rendered Figma image could not be read.");
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/**
 * Downloads a rendered Figma image and validates it with the existing image validation
 * utility, so only real, supported, size limited images can ever be imported.
 */
export async function downloadFigmaImage(options: {
  fetcher: typeof fetch;
  url: URL;
  fileName: string;
  signal?: AbortSignal;
  timeoutMs: number;
  maxBytes?: number;
}): Promise<AuditImage> {
  const maxBytes = options.maxBytes ?? MAX_SCREENSHOT_BYTES;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  const abortFromCaller = () => controller.abort();
  options.signal?.addEventListener("abort", abortFromCaller, { once: true });

  try {
    // The Figma access token is deliberately not sent to the signed asset host.
    const response = await options.fetcher(options.url, {
      headers: { accept: "image/png,image/*" },
      signal: controller.signal,
      cache: "no-store",
    });

    if (response.status === 404) {
      throw new FigmaProviderError("not_found", "The rendered Figma image is no longer available.");
    }
    if (response.status === 429) {
      const retryAfter = response.headers.get("retry-after")?.trim() || undefined;
      const figmaPlanTier = response.headers.get("x-figma-plan-tier")?.trim() || undefined;
      const figmaRateLimitType = response.headers.get("x-figma-rate-limit-type")?.trim() || undefined;
      const contentType = response.headers.get("content-type")?.trim() || undefined;
      const diagnostics = {
        layer: "figma-asset-download" as const,
        host: options.url.origin,
        // Log pathname only; never log signed S3 query parameters
        path: options.url.pathname,
        status: response.status,
        ...(retryAfter ? { retryAfter } : {}),
        ...(figmaPlanTier ? { figmaPlanTier } : {}),
        ...(figmaRateLimitType ? { figmaRateLimitType } : {}),
        ...(contentType ? { contentType } : {}),
        errorType: "asset_download_429",
      };
      console.warn("[figma-import] Rendered Figma asset download returned HTTP 429.", diagnostics);
      throw new FigmaProviderError("rate_limited", "The Figma API rate limit was reached.", diagnostics);
    }
    if (!response.ok) {
      throw new FigmaProviderError(
        "failed",
        `The rendered Figma image could not be downloaded (HTTP ${response.status}).`,
      );
    }

    const bytes = await readBoundedResponseBytes(response, maxBytes);
    const file = new File([new Uint8Array(bytes)], options.fileName, { type: "image/png" });
    try {
      return await validateAuditImage(file);
    } catch {
      throw new FigmaProviderError("failed", "Figma did not return a usable image.");
    }
  } catch (error) {
    if (error instanceof FigmaProviderError) throw error;
    if (controller.signal.aborted) {
      throw new FigmaProviderError("timeout", "The rendered Figma image download timed out.");
    }
    throw new FigmaProviderError("failed", "The rendered Figma image could not be downloaded.");
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}
