export type DesignInputKind = "screenshot" | "website" | "figma";
export type DesignInputStatus = "empty" | "ready" | "processing" | "unavailable" | "error";
export type ScreenshotSource = "uploaded-screenshot" | "website-capture" | "figma-capture";
export type ScreenshotMimeType = "image/jpeg" | "image/png" | "image/webp";
export const WEBSITE_CAPTURE_VIEWPORTS = {
  desktop: { label: "Desktop", width: 1280, height: 800 },
  tablet: { label: "Tablet", width: 820, height: 1000 },
  mobile: { label: "Mobile", width: 390, height: 844 },
} as const;
export type WebsiteCaptureViewport = keyof typeof WEBSITE_CAPTURE_VIEWPORTS;
export type WebsiteCaptureViewportSize = { width: number; height: number };
export const MAX_DISCOVERED_WEBSITE_PAGES = 10;
export const MAX_WEBSITE_BATCH_CAPTURES = 10;
export type WebsitePageDiscoverySource = "saved-url" | "same-origin-link";
export type WebsiteBatchCaptureStatus = "captured" | "failed";

export interface DiscoveredWebsitePage {
  url: string;
  pathname: string;
  title?: string;
  discoverySource: WebsitePageDiscoverySource;
  selected: false;
}

export interface WebsiteBatchCaptureResult {
  requestedUrl: string;
  normalizedUrl: string;
  pathname: string;
  title?: string;
  viewport: WebsiteCaptureViewport;
  imageWidth?: number;
  imageHeight?: number;
  status: WebsiteBatchCaptureStatus;
  errorMessage?: string;
  imageMimeType?: ScreenshotMimeType;
  imageBase64?: string;
}

export function isWebsiteCaptureViewport(value: unknown): value is WebsiteCaptureViewport {
  return typeof value === "string" && Object.hasOwn(WEBSITE_CAPTURE_VIEWPORTS, value);
}

export const SUPPORTED_SCREENSHOT_MIME_TYPES: readonly ScreenshotMimeType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

export const MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024;

export interface DesignInput {
  id: string;
  projectId: string;
  kind: DesignInputKind;
  status: DesignInputStatus;
  createdAt: string;
  updatedAt?: string;
  source?: ScreenshotSource;
  capture?: { capturedAt: string; viewport?: WebsiteCaptureViewport };
  file?: {
    name: string;
    mimeType: ScreenshotMimeType;
    sizeBytes?: number;
  };
  website?: { url: string };
  figma?: { fileKey?: string; nodeId?: string; connectionState: "not-connected" | "connected" };
  errorMessage?: string;
}

export type WebsiteDesignInput = Omit<DesignInput, "kind" | "website"> & {
  kind: "website";
  status: "ready";
  website: { url: string };
};

// A Figma link is stored as a design reference only. Importing the design or connecting a
// Figma account is not part of this phase, so the connection state stays "not-connected".
export type FigmaDesignInput = Omit<DesignInput, "kind" | "figma"> & {
  kind: "figma";
  status: "ready";
  figma: {
    fileKey: string;
    nodeId?: string;
    connectionState: "not-connected" | "connected";
    url: string;
    normalizedUrl: string;
  };
};

export function normalizeWebsiteUrl(value: string): string | null {
  const trimmedValue = value.trim();
  if (!trimmedValue) return null;

  try {
    const parsedUrl = new URL(trimmedValue);
    if ((parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") ||
      !parsedUrl.hostname || parsedUrl.username || parsedUrl.password) {
      return null;
    }
    return parsedUrl.toString();
  } catch {
    return null;
  }
}
