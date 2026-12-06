import "server-only";

import { MAX_SCREENSHOT_BYTES, SUPPORTED_SCREENSHOT_MIME_TYPES, type ScreenshotMimeType } from "@/lib/domain";
import type { AuditImage } from "@/lib/ai/provider";

export class ImageValidationError extends Error {
  readonly status: 400 | 413 | 415;
  constructor(message: string, status: 400 | 413 | 415) {
    super(message);
    this.name = "ImageValidationError";
    this.status = status;
  }
}

function matchesImageSignature(bytes: Uint8Array, mimeType: ScreenshotMimeType) {
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/png") return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  return bytes.length >= 12 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80;
}

export async function validateAuditImage(file: File): Promise<AuditImage> {
  if (!SUPPORTED_SCREENSHOT_MIME_TYPES.includes(file.type as ScreenshotMimeType)) {
    throw new ImageValidationError("Choose a JPG, PNG, or WEBP screenshot.", 415);
  }
  if (file.size === 0) throw new ImageValidationError("Choose a non-empty screenshot file.", 400);
  if (file.size > MAX_SCREENSHOT_BYTES) throw new ImageValidationError("Choose a screenshot smaller than 8 MB.", 413);
  if (file.name.length > 255) throw new ImageValidationError("The screenshot filename is too long.", 400);

  const mimeType = file.type as ScreenshotMimeType;
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new ImageValidationError("The uploaded screenshot could not be read.", 400);
  }
  if (bytes.byteLength !== file.size) {
    throw new ImageValidationError("The uploaded screenshot is incomplete.", 400);
  }
  if (!matchesImageSignature(bytes, mimeType)) {
    throw new ImageValidationError("The uploaded file does not match its declared image format.", 415);
  }

  return { fileName: file.name, mimeType, sizeBytes: file.size, bytes };
}
