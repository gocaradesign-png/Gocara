import {
  MAX_SCREENSHOT_BYTES,
  SUPPORTED_SCREENSHOT_MIME_TYPES,
  type ScreenshotMimeType,
} from "../domain/design-input.ts";
import type { ScreenshotReconstructionResult } from "../reconstruction/screenshot-reconstructor.ts";
import {
  UX_AUDIT_EXPORT_FORMAT_OPTIONS,
  generateUxAuditExportCode,
  type UxAuditExportFormat,
  type UxAuditExportResult,
} from "./ux-audit-export.ts";

export interface DesignToCodeFileValidation {
  valid: boolean;
  error?: string;
}

/**
 * Validates screenshot file metadata against the canonical upload constraints
 * before running browser reconstruction.
 */
export function validateDesignToCodeScreenshotMeta(file: {
  type: string;
  size: number;
}): DesignToCodeFileValidation {
  if (!SUPPORTED_SCREENSHOT_MIME_TYPES.includes(file.type as ScreenshotMimeType)) {
    return {
      valid: false,
      error: "Unsupported file type. Choose a PNG, JPG, or WebP screenshot.",
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_SCREENSHOT_BYTES) {
    return {
      valid: false,
      error: "Screenshot must be a non-empty file under 8 MB.",
    };
  }
  return { valid: true };
}

/**
 * Derives a clean PascalCase screen/component title from an uploaded filename.
 */
export function deriveDesignToCodeTitle(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, "").trim();
  const words = stem
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (words.length === 0) return "UploadedScreen";
  const pascal = words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
  return /^[A-Za-z]/.test(pascal) ? pascal : `Screen${pascal}`;
}

export type DirectCodeGenerationOutput = Omit<
  UxAuditExportResult,
  "validatedIndicator" | "snapshotId" | "revision"
>;

/**
 * Converts a reconstructed screenshot EditorDocument into production code
 * without running UX Audit, Improve, Review, or Validate steps.
 */
export function generateDirectCodeFromReconstruction(
  recon: ScreenshotReconstructionResult,
  format: UxAuditExportFormat,
  componentTitle = "UploadedScreen",
): DirectCodeGenerationOutput {
  const formatMeta =
    UX_AUDIT_EXPORT_FORMAT_OPTIONS.find((opt) => opt.id === format) ??
    UX_AUDIT_EXPORT_FORMAT_OPTIONS[0]!;

  if (!recon.supported || !recon.document) {
    return {
      allowed: false,
      reason:
        recon.reason ||
        "Could not extract UI structure from this screenshot. Try a clearer UI screen capture.",
      format,
      formatLabel: formatMeta.label,
      files: [],
      limitations: [],
    };
  }

  return generateUxAuditExportCode(recon.document, format, componentTitle);
}
