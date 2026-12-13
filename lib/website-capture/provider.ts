import "server-only";

import { WEBSITE_CAPTURE_VIEWPORTS, type DiscoveredWebsitePage, type ScreenshotMimeType, type WebsiteCaptureViewportSize } from "@/lib/domain";
import type { RawExtractedDomSnapshot } from "@/lib/reconstruction/website-dom-reconstructor";
import { PlaywrightWebsiteCaptureProvider } from "@/lib/website-capture/playwright-provider";
import { PlaywrightWebsiteDiscoveryProvider } from "@/lib/website-capture/playwright-discovery-provider";

export interface WebsiteCaptureRequest {
  url: string;
  signal: AbortSignal;
  viewport: WebsiteCaptureViewportSize;
  requiredOrigin?: string;
}

export interface CapturedWebsiteImage {
  fileName: string;
  mimeType: ScreenshotMimeType;
  bytes: Uint8Array;
  width: number;
  height: number;
  title?: string;
  domSnapshot?: RawExtractedDomSnapshot;
}

export interface WebsiteCaptureProvider {
  readonly id: string;
  // Implementations must block private-network targets and revalidate every redirect.
  capture(request: WebsiteCaptureRequest): Promise<CapturedWebsiteImage>;
}

export interface WebsiteDiscoveryRequest {
  url: string;
  signal: AbortSignal;
}

export interface WebsiteDiscoveryProvider {
  readonly id: string;
  discover(request: WebsiteDiscoveryRequest): Promise<DiscoveredWebsitePage[]>;
}

export type WebsiteCaptureErrorCode = "unavailable" | "timeout" | "blocked" | "failed";
export type WebsiteDiscoveryErrorCode = "unavailable" | "timeout" | "blocked" | "failed";

export class WebsiteCaptureError extends Error {
  constructor(
    readonly code: WebsiteCaptureErrorCode,
    readonly detail?: string,
  ) {
    super(detail || "Website screenshot capture failed.");
    this.name = "WebsiteCaptureError";
  }
}

export class WebsiteDiscoveryError extends Error {
  constructor(
    readonly code: WebsiteDiscoveryErrorCode,
    readonly detail?: string,
  ) {
    super(detail || "Website page discovery failed.");
    this.name = "WebsiteDiscoveryError";
  }
}

export class UnavailableWebsiteCaptureProvider implements WebsiteCaptureProvider {
  readonly id = "unavailable";

  async capture(): Promise<CapturedWebsiteImage> {
    throw new WebsiteCaptureError("unavailable");
  }
}

export async function captureWebsiteImage(
  provider: WebsiteCaptureProvider,
  url: string,
  timeoutMs = 15_000,
  viewport: WebsiteCaptureViewportSize = WEBSITE_CAPTURE_VIEWPORTS.desktop,
  requiredOrigin?: string,
): Promise<CapturedWebsiteImage> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      provider.capture({ url, signal: controller.signal, viewport, requiredOrigin }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(new WebsiteCaptureError("timeout"));
        }, timeoutMs);
      }),
    ]);
  } catch (error) {
    if (error instanceof WebsiteCaptureError) throw error;
    throw new WebsiteCaptureError("failed");
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

export async function discoverWebsitePages(
  provider: WebsiteDiscoveryProvider,
  url: string,
  timeoutMs = 20_000,
): Promise<DiscoveredWebsitePage[]> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      provider.discover({ url, signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(new WebsiteDiscoveryError("timeout"));
        }, timeoutMs);
      }),
    ]);
  } catch (error) {
    if (error instanceof WebsiteDiscoveryError) throw error;
    throw new WebsiteDiscoveryError("failed");
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

export function getWebsiteCaptureProvider(): WebsiteCaptureProvider {
  return new PlaywrightWebsiteCaptureProvider();
}

export function getWebsiteDiscoveryProvider(): WebsiteDiscoveryProvider {
  return new PlaywrightWebsiteDiscoveryProvider();
}
