import {
  isWebsiteCaptureViewport,
  MAX_SCREENSHOT_BYTES,
  normalizeWebsiteUrl,
  SUPPORTED_SCREENSHOT_MIME_TYPES,
  WEBSITE_CAPTURE_VIEWPORTS,
  type ScreenshotMimeType,
  type WebsiteCaptureViewport,
} from "../domain/design-input.ts";

export interface WebsiteCaptureAuditMetadata {
  url: string;
  viewport: WebsiteCaptureViewport;
  capturedAt: string;
  dimensions: { width: number; height: number };
}

export interface WebsiteCaptureAuditHandoff {
  file: File;
  formData: FormData;
  metadata: WebsiteCaptureAuditMetadata;
}

export function matchesImageSignature(bytes: Uint8Array, mimeType: ScreenshotMimeType): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((val, idx) => bytes[idx] === val);
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 &&
      bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80
    );
  }
  return false;
}

export function validateCapturedBufferForAudit(
  bytes: Uint8Array,
  mimeType: ScreenshotMimeType,
): { valid: true } | { valid: false; reason: string } {
  if (!SUPPORTED_SCREENSHOT_MIME_TYPES.includes(mimeType)) {
    return { valid: false, reason: "Unsupported screenshot format. Must be PNG, JPEG, or WEBP." };
  }
  if (!bytes || bytes.length === 0) {
    return { valid: false, reason: "Captured screenshot buffer is empty." };
  }
  if (bytes.length > MAX_SCREENSHOT_BYTES) {
    return { valid: false, reason: "Captured screenshot buffer exceeds 8 MB maximum size." };
  }
  if (!matchesImageSignature(bytes, mimeType)) {
    return { valid: false, reason: "Captured buffer does not match declared image signature." };
  }
  return { valid: true };
}

export function decodeBase64CaptureToFile(
  base64: string,
  mimeType: ScreenshotMimeType,
  fileName?: string,
): File {
  if (!base64 || typeof base64 !== "string") {
    throw new Error("Base64 string is required to decode capture.");
  }
  const cleanBase64 = base64.replace(/^data:[^;]+;base64,/, "").trim();
  const binaryString = atob(cleanBase64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const validation = validateCapturedBufferForAudit(bytes, mimeType);
  if (!validation.valid) {
    throw new Error(validation.reason);
  }

  const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
  const name = fileName ?? `gocara-capture-${Date.now()}.${ext}`;
  return new File([bytes as unknown as BlobPart], name, { type: mimeType });
}

export function createWebsiteCaptureAuditFile(
  buffer: Uint8Array | ArrayBuffer,
  mimeType: ScreenshotMimeType,
  fileName?: string,
): File {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const validation = validateCapturedBufferForAudit(bytes, mimeType);
  if (!validation.valid) {
    throw new Error(validation.reason);
  }

  const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
  const name = fileName ?? `gocara-capture-${Date.now()}.${ext}`;
  return new File([bytes as unknown as BlobPart], name, { type: mimeType });
}

export function prepareWebsiteCaptureAuditHandoff(params: {
  buffer: Uint8Array | ArrayBuffer | string;
  mimeType: ScreenshotMimeType;
  websiteUrl: string;
  viewport: WebsiteCaptureViewport;
  projectId: string;
  capturedAt?: string;
  fileName?: string;
}): WebsiteCaptureAuditHandoff {
  const normalizedUrl = normalizeWebsiteUrl(params.websiteUrl);
  if (!normalizedUrl) {
    throw new Error("A valid HTTP or HTTPS website URL is required for audit handoff.");
  }

  if (!isWebsiteCaptureViewport(params.viewport)) {
    throw new Error(`Invalid capture viewport: ${String(params.viewport)}.`);
  }

  if (!params.projectId || typeof params.projectId !== "string" || !params.projectId.trim()) {
    throw new Error("A valid projectId is required for audit handoff.");
  }

  const file = typeof params.buffer === "string"
    ? decodeBase64CaptureToFile(params.buffer, params.mimeType, params.fileName)
    : createWebsiteCaptureAuditFile(params.buffer, params.mimeType, params.fileName);

  const capturedAt = params.capturedAt && Number.isFinite(Date.parse(params.capturedAt))
    ? params.capturedAt
    : new Date().toISOString();

  const viewportConfig = WEBSITE_CAPTURE_VIEWPORTS[params.viewport];
  const metadata: WebsiteCaptureAuditMetadata = {
    url: normalizedUrl,
    viewport: params.viewport,
    capturedAt,
    dimensions: { width: viewportConfig.width, height: viewportConfig.height },
  };

  const formData = new FormData();
  formData.append("projectId", params.projectId.trim());
  formData.append("image", file);
  formData.append("source", "website-capture");
  formData.append("websiteUrl", normalizedUrl);
  formData.append("capturedAt", capturedAt);
  formData.append("viewport", params.viewport);

  return { file, formData, metadata };
}
