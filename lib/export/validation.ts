import {
  RedesignResponseValidationError,
  validateRedesignEditorDocument,
} from "../ai/redesign-response-validator.ts";
import type { ExportFormat, ExportRequest } from "./types";
import { EXPORT_FORMATS } from "./types.ts";

export type ExportRequestValidation =
  | { ok: true; request: ExportRequest }
  | { ok: false; reason: string };

const EXPORT_ID_PATTERN = /^[A-Za-z0-9_-]{1,160}$/;

export function isExportFormat(value: unknown): value is ExportFormat {
  return typeof value === "string" && EXPORT_FORMATS.includes(value as ExportFormat);
}

export function validateExportRequest(value: unknown): ExportRequestValidation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, reason: "The export request must be an object." };
  }

  const candidate = value as Record<string, unknown>;
  const allowedKeys = new Set(["projectId", "designInputId", "format", "document"]);
  if (Object.keys(candidate).some((key) => !allowedKeys.has(key))) {
    return { ok: false, reason: "The export request contains unsupported fields." };
  }
  if (typeof candidate.projectId !== "string" || !EXPORT_ID_PATTERN.test(candidate.projectId)) {
    return { ok: false, reason: "The project id is missing or invalid." };
  }
  if (typeof candidate.designInputId !== "string" || !EXPORT_ID_PATTERN.test(candidate.designInputId)) {
    return { ok: false, reason: "The design input id is missing or invalid." };
  }
  if (!isExportFormat(candidate.format)) {
    return { ok: false, reason: "The requested export format is not supported." };
  }

  let document;
  try {
    document = validateRedesignEditorDocument(candidate.document);
  } catch (error) {
    if (error instanceof RedesignResponseValidationError) {
      return { ok: false, reason: "The editor design is missing or invalid." };
    }
    throw error;
  }
  if (document.sourceDesignInputId && document.sourceDesignInputId !== candidate.designInputId) {
    return { ok: false, reason: "The editor design belongs to a different design input." };
  }

  return {
    ok: true,
    request: {
      projectId: candidate.projectId,
      designInputId: candidate.designInputId,
      format: candidate.format,
      document,
    },
  };
}
