import { isSupportedFigmaPropertyPath, type FigmaPropertyPath } from "./property-mapper.ts";

/**
 * Server side Figma write provider contract (phase 9F-5C).
 *
 * This module defines the typed contract that approved Gocara design changes will use to write
 * property updates back to Figma. It describes an approved write as:
 * - the target file (`fileKey`),
 * - the target node (`nodeId`),
 * - the approved Figma property path (`propertyPath`) coming from the mapping layer,
 * - the new value to write (`newValue`),
 * - the expected value observed before the change (`expectedValue`), reserved for a later
 *   conflict detection step.
 *
 * The contract is provider agnostic: the write capability itself is not implemented here, only
 * the boundary that validates an approved write and turns it into a typed, honest result. A
 * provider implementation performs the real write; until that exists this contract only ever
 * returns an "unsupported" result, never a fake success.
 */
export type FigmaWriteResultStatus = "success" | "unsupported" | "unavailable" | "invalid_request" | "provider_error";

export type FigmaWriteResult =
  | { status: "success"; fileKey: string; nodeId: string; propertyPath: FigmaPropertyPath; newValue: unknown }
  | { status: "unsupported"; fileKey: string; nodeId: string; propertyPath: string; reason: string }
  | { status: "unavailable"; fileKey: string; nodeId: string; propertyPath: string; reason: string }
  | { status: "invalid_request"; reason: string }
  | { status: "provider_error"; fileKey: string; nodeId: string; propertyPath: string; reason: string };

export interface FigmaWriteRequest {
  fileKey: string;
  nodeId: string;
  propertyPath: FigmaPropertyPath;
  newValue: unknown;
  /** The value observed before the change. Reserved for later conflict detection. */
  expectedValue?: unknown;
}

export type FigmaWriteRequestValidation =
  | { ok: true; request: FigmaWriteRequest }
  | { ok: false; reason: string };

export interface FigmaWriteProvider {
  updateNodeProperties(request: unknown): Promise<FigmaWriteResult>;
}

const FIGMA_FILE_KEY_PATTERN = /^[A-Za-z0-9]{8,128}$/;
const FIGMA_NUMERIC_NODE_ID_PATTERN = /^(\d+)[:-](\d+)$/;
const FIGMA_UUID_NODE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isFigmaFileKeyValue(value: unknown): value is string {
  return typeof value === "string" && FIGMA_FILE_KEY_PATTERN.test(value);
}

function normalizeFigmaNodeIdValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const numeric = FIGMA_NUMERIC_NODE_ID_PATTERN.exec(trimmed);
  if (numeric) return `${numeric[1]}:${numeric[2]}`;
  if (FIGMA_UUID_NODE_ID_PATTERN.test(trimmed)) return trimmed;
  return null;
}

/**
 * Validates an approved Figma write request. The property path must come from the approved
 * mapping layer, so anything the mapper does not support is rejected here as well.
 */
export function validateFigmaWriteRequest(value: unknown): FigmaWriteRequestValidation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, reason: "The Figma write request must be an object." };
  }
  const candidate = value as Record<string, unknown>;
  const { fileKey, nodeId, propertyPath, newValue } = candidate;
  if (typeof fileKey !== "string" || !isFigmaFileKeyValue(fileKey)) {
    return { ok: false, reason: "The Figma file key is missing or invalid." };
  }
  const normalizedNodeId = normalizeFigmaNodeIdValue(nodeId);
  if (!normalizedNodeId) {
    return { ok: false, reason: "The Figma node id is missing or invalid." };
  }
  if (typeof propertyPath !== "string" || !isSupportedFigmaPropertyPath(propertyPath)) {
    return { ok: false, reason: "The Figma property path is missing or not supported by the approved mapping layer." };
  }
  if (newValue === undefined || newValue === null) {
    return { ok: false, reason: "The Figma write request is missing a new value." };
  }
  const request: FigmaWriteRequest = {
    fileKey,
    nodeId: normalizedNodeId,
    propertyPath: propertyPath as FigmaPropertyPath,
    newValue,
  };
  const expectedValue = candidate.expectedValue;
  if (expectedValue !== undefined) {
    request.expectedValue = expectedValue;
  }
  return { ok: true, request };
}

/**
 * Contract only write provider. It validates approved write requests and honestly reports that
 * a real Figma write is not available yet. It never writes and never fakes a successful result.
 */
export class ContractOnlyFigmaWriteProvider implements FigmaWriteProvider {
  readonly id = "figma-write-contract";

  async updateNodeProperties(request: unknown): Promise<FigmaWriteResult> {
    const validation = validateFigmaWriteRequest(request);
    if (!validation.ok) {
      return { status: "invalid_request", reason: validation.reason };
    }
    const { fileKey, nodeId, propertyPath } = validation.request;
    return {
      status: "unsupported",
      fileKey,
      nodeId,
      propertyPath,
      reason: "The Figma write operation is not implemented yet.",
    };
  }
}
