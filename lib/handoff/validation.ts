import {
  RedesignResponseValidationError,
  validateRedesignEditorDocument,
} from "../ai/redesign-response-validator.ts";
import type { HandoffRequest, HandoffTarget } from "./types";
import { HANDOFF_TARGETS } from "./types.ts";

export const MAX_HANDOFF_REQUEST_BYTES = 2 * 1024 * 1024;

export type HandoffRequestValidation =
  | { ok: true; request: HandoffRequest }
  | { ok: false; reason: string };

const HANDOFF_ID_PATTERN = /^[A-Za-z0-9_-]{1,160}$/;

export function isHandoffTarget(value: unknown): value is HandoffTarget {
  return typeof value === "string" && HANDOFF_TARGETS.includes(value as HandoffTarget);
}

export function isHandoffRequestSizeAllowed(sizeBytes: number): boolean {
  return Number.isInteger(sizeBytes) && sizeBytes >= 0 && sizeBytes <= MAX_HANDOFF_REQUEST_BYTES;
}

export function validateHandoffRequest(value: unknown): HandoffRequestValidation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, reason: "The handoff request must be an object." };
  }

  const candidate = value as Record<string, unknown>;
  const allowedKeys = new Set(["projectId", "designInputId", "target", "document"]);
  if (Object.keys(candidate).some((key) => !allowedKeys.has(key))) {
    return { ok: false, reason: "The handoff request contains unsupported fields." };
  }
  if (typeof candidate.projectId !== "string" || !HANDOFF_ID_PATTERN.test(candidate.projectId)) {
    return { ok: false, reason: "The project id is missing or invalid." };
  }
  if (typeof candidate.designInputId !== "string" || !HANDOFF_ID_PATTERN.test(candidate.designInputId)) {
    return { ok: false, reason: "The design input id is missing or invalid." };
  }
  if (!isHandoffTarget(candidate.target)) {
    return { ok: false, reason: "The requested handoff target is not supported." };
  }

  let document;
  try {
    document = validateRedesignEditorDocument(candidate.document);
  } catch (error) {
    if (error instanceof RedesignResponseValidationError) {
      return { ok: false, reason: "The editor document is missing or invalid." };
    }
    throw error;
  }
  if (document.sourceDesignInputId && document.sourceDesignInputId !== candidate.designInputId) {
    return { ok: false, reason: "The editor document belongs to a different design input." };
  }

  return {
    ok: true,
    request: {
      projectId: candidate.projectId,
      designInputId: candidate.designInputId,
      target: candidate.target,
      document,
    },
  };
}
