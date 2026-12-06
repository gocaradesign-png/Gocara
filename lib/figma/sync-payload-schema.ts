import type { EditorDocument } from "../domain/editor.ts";
import {
  buildFigmaBridgeMutationManifest,
  type FigmaBridgeMutationManifest,
} from "./bridge-mutation-builder.ts";
import {
  createFigmaSyncSession,
  getFigmaSyncSession,
  type FigmaSyncSession,
} from "./sync-session.ts";

export interface SyncPayloadRequestBody {
  projectId?: string;
  fileKey?: string;
  nodeId?: string;
  initialDocument?: EditorDocument;
  modifiedDocument: EditorDocument;
}

export type SyncPayloadValidationResult =
  | { ok: true; data: SyncPayloadRequestBody }
  | { ok: false; error: string; status: number };

export function isValidEditorDocument(doc: unknown): doc is EditorDocument {
  if (!doc || typeof doc !== "object") return false;
  const candidate = doc as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    Array.isArray(candidate.elements) &&
    typeof candidate.width === "number" &&
    typeof candidate.height === "number"
  );
}

/**
 * Validates the schema of a sync-payload request body.
 */
export function validateSyncPayloadRequestBody(body: unknown): SyncPayloadValidationResult {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Sync payload request must be a valid JSON object.", status: 400 };
  }

  const payload = body as Record<string, unknown>;
  const modifiedDocument = payload.modifiedDocument;
  if (!isValidEditorDocument(modifiedDocument)) {
    return { ok: false, error: "A valid modified EditorDocument with elements is required.", status: 400 };
  }

  const initialDocument = isValidEditorDocument(payload.initialDocument)
    ? payload.initialDocument
    : undefined;

  const fileKey = typeof payload.fileKey === "string" && payload.fileKey.trim()
    ? payload.fileKey.trim()
    : undefined;

  const nodeId = typeof payload.nodeId === "string" && payload.nodeId.trim()
    ? payload.nodeId.trim()
    : undefined;

  const projectId = typeof payload.projectId === "string" && payload.projectId.trim()
    ? payload.projectId.trim()
    : undefined;

  return {
    ok: true,
    data: {
      projectId,
      fileKey,
      nodeId,
      initialDocument,
      modifiedDocument,
    },
  };
}

/**
 * Handles processing a sync-payload request and registers a new Figma sync session.
 */
export function processSyncPayloadRequest(body: unknown):
  | { ok: true; status: 200; session: FigmaSyncSession }
  | { ok: false; status: number; error: string } {
  const validation = validateSyncPayloadRequestBody(body);
  if (!validation.ok) {
    return { ok: false, status: validation.status, error: validation.error };
  }

  const { modifiedDocument, initialDocument, fileKey, nodeId, projectId } = validation.data;

  try {
    const manifest: FigmaBridgeMutationManifest = buildFigmaBridgeMutationManifest({
      initialDocument,
      modifiedDocument,
      fileKey,
      rootNodeId: nodeId,
    });

    const session = createFigmaSyncSession(manifest, {
      projectId,
      fileKey,
      rootNodeId: nodeId,
    });

    return { ok: true, status: 200, session };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to build mutation manifest.";
    return { ok: false, status: 500, error: msg };
  }
}

/**
 * Retrieves and validates an existing sync session for the plugin.
 */
export function processGetSyncPayload(code: string | null | undefined):
  | { ok: true; status: 200; session: FigmaSyncSession }
  | { ok: false; status: number; error: string } {
  if (!code || typeof code !== "string" || !code.trim()) {
    return { ok: false, status: 400, error: "A 6-character sync code query parameter (?code=...) is required." };
  }

  const session = getFigmaSyncSession(code);
  if (!session) {
    return {
      ok: false,
      status: 404,
      error: "Sync session not found or expired. Please generate a new sync code in Gocara.",
    };
  }

  return { ok: true, status: 200, session };
}
