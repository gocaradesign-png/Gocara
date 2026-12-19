import type { EditorDocument } from "../domain/editor.ts";
import type { FigmaSyncRecord, FigmaSyncStatus, FigmaSyncStatusSnapshot } from "../domain/figma.ts";
import type { GocaraDatabase } from "../db/database.ts";
import { isProjectAccessibleToUser } from "../projects/workspace-cookie.ts";
import type { DesignArtifactSnapshot, DesignValidationReport } from "../workspace/dual-pane-helpers.ts";
import {
  buildFigmaBridgeMutationManifest,
  getFigmaDeepLink,
  getFigmaWebLink,
  type FigmaBridgeMutationManifest,
} from "./bridge-mutation-builder.ts";
import type { StoredFigmaOAuthCredential } from "./figma-oauth.ts";
import { createFigmaSyncSession, type FigmaSyncSession } from "./sync-session.ts";
import {
  computeFigmaDocumentHash,
  evaluateFigmaSyncState,
  extractFigmaTargetFromDocument,
  type EvaluateFigmaSyncStateParams,
} from "./sync-status.ts";

export {
  computeFigmaDocumentHash,
  evaluateFigmaSyncState,
  extractFigmaTargetFromDocument,
  type EvaluateFigmaSyncStateParams,
};

export type FigmaTargetVerificationResult =
  | { ok: true; fileName?: string; frameName?: string }
  | { ok: false; status: number; authorizationRequired?: boolean; error: string };

export interface ExecuteControlledFigmaSyncParams {
  db: GocaraDatabase;
  userId: string;
  isGuest?: boolean;
  projectId: string;
  credential: StoredFigmaOAuthCredential | null;
  authorizationExpired?: boolean;
  originalDocument: EditorDocument;
  approvedDesign: DesignArtifactSnapshot | null;
  updatedDesign?: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  fileKey?: string;
  nodeId?: string;
  frameName?: string;
  forceRetry?: boolean;
  verifyFigmaTarget?: (target: { fileKey: string; nodeId?: string }) => Promise<FigmaTargetVerificationResult>;
}

export type ExecuteControlledFigmaSyncResult =
  | {
      ok: true;
      status: 200;
      idempotentReplay: boolean;
      record: FigmaSyncRecord;
      session: FigmaSyncSession;
      manifest: FigmaBridgeMutationManifest;
      syncSnapshot: FigmaSyncStatusSnapshot;
    }
  | {
      ok: false;
      status: number;
      syncState: FigmaSyncStatus;
      error: string;
      record?: FigmaSyncRecord;
      syncSnapshot: FigmaSyncStatusSnapshot;
    };

function formatVersionLabel(versionNumber: number): string {
  return `Version ${String(versionNumber).padStart(2, "0")}`;
}

export async function executeControlledFigmaSync(
  params: ExecuteControlledFigmaSyncParams,
): Promise<ExecuteControlledFigmaSyncResult> {
  const {
    db,
    userId,
    isGuest,
    projectId,
    credential,
    authorizationExpired = false,
    originalDocument,
    approvedDesign,
    updatedDesign,
    validationReport,
    forceRetry = false,
    verifyFigmaTarget,
  } = params;

  const existingHistory = await db.figmaSyncs.listByProject(projectId);

  if (!userId || isGuest) {
    return {
      ok: false,
      status: 401,
      syncState: "not-connected",
      error: "Sign in to Gocara to sync approved designs to Figma.",
      syncSnapshot: evaluateFigmaSyncState({
        figmaConnected: false,
        approvedDesign,
        updatedDesign,
        validationReport,
        history: existingHistory,
      }),
    };
  }

  const project = await db.projects.findById(projectId);
  if (project && !isProjectAccessibleToUser(project, userId)) {
    return {
      ok: false,
      status: 403,
      syncState: "failed",
      error: "You do not have permission to sync this project.",
      syncSnapshot: evaluateFigmaSyncState({
        figmaConnected: Boolean(credential),
        authorizationExpired,
        approvedDesign,
        updatedDesign,
        validationReport,
        history: existingHistory,
      }),
    };
  }

  const extractedTarget = approvedDesign
    ? extractFigmaTargetFromDocument(approvedDesign.document, originalDocument)
    : extractFigmaTargetFromDocument(originalDocument);
  const resolvedFileKey = params.fileKey?.trim() || extractedTarget.fileKey;
  const resolvedNodeId = params.nodeId?.trim() || extractedTarget.nodeId;
  const resolvedFrameName = params.frameName?.trim() || extractedTarget.frameName;

  const validCredential =
    credential && credential.expiresAt > Date.now() ? credential : null;
  const isExpired = authorizationExpired || Boolean(credential && credential.expiresAt <= Date.now());

  const preflight = evaluateFigmaSyncState({
    figmaConnected: Boolean(validCredential),
    authorizationExpired: isExpired,
    approvedDesign,
    updatedDesign,
    validationReport,
    history: existingHistory,
    fileKey: resolvedFileKey,
    nodeId: resolvedNodeId,
  });

  if (!preflight.eligible || !approvedDesign || !validCredential) {
    const httpStatus =
      preflight.status === "not-connected" || preflight.status === "authorization-required"
        ? 401
        : 409;
    return {
      ok: false,
      status: httpStatus,
      syncState: preflight.status,
      error: preflight.reason ?? "Validate and approve this design before syncing to Figma.",
      syncSnapshot: preflight,
    };
  }

  const approvedHash = computeFigmaDocumentHash(approvedDesign.document);
  const idempotencyKey = `${projectId}:${approvedDesign.id}:rev${approvedDesign.revision}:${approvedHash.slice(0, 12)}`;

  if (!forceRetry) {
    const replay = await db.figmaSyncs.findByIdempotencyKey(projectId, idempotencyKey);
    if (replay && replay.status === "synced" && Date.parse(replay.expiresAt) > Date.now()) {
      const replayManifest = buildFigmaBridgeMutationManifest({
        initialDocument: originalDocument,
        modifiedDocument: approvedDesign.document,
        fileKey: replay.fileKey,
        rootNodeId: replay.nodeId,
      });
      const replaySession = createFigmaSyncSession(replayManifest, {
        projectId,
        fileKey: replay.fileKey,
        rootNodeId: replay.nodeId,
      });
      return {
        ok: true,
        status: 200,
        idempotentReplay: true,
        record: replay,
        session: replaySession,
        manifest: replayManifest,
        syncSnapshot: evaluateFigmaSyncState({
          figmaConnected: true,
          approvedDesign,
          updatedDesign,
          validationReport,
          history: existingHistory,
          fileKey: replay.fileKey,
          nodeId: replay.nodeId,
        }),
      };
    }
  }

  const safeFileKey = resolvedFileKey || `gocara-${projectId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "design"}`;
  const nextVersionNumber =
    existingHistory.reduce((max, item) => Math.max(max, item.versionNumber), 0) + 1;
  const versionLabel = formatVersionLabel(nextVersionNumber);

  // If a real Figma fileKey exists and caller supplied a target verifier, check live Figma access safely
  if (resolvedFileKey && verifyFigmaTarget) {
    const verified = await verifyFigmaTarget({ fileKey: resolvedFileKey, nodeId: resolvedNodeId });
    if (!verified.ok) {
      const nowIso = new Date().toISOString();
      const failedRecord = await db.figmaSyncs.recordSync({
        id: `figsync-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        projectId,
        userId,
        versionNumber: nextVersionNumber,
        versionLabel,
        approvedSnapshotId: approvedDesign.id,
        approvedRevision: approvedDesign.revision,
        approvedDesignHash: approvedHash,
        fileKey: safeFileKey,
        ...(resolvedNodeId ? { nodeId: resolvedNodeId } : {}),
        ...(resolvedFrameName ? { frameName: resolvedFrameName } : {}),
        syncCode: "FAILED",
        deepLinkUrl: getFigmaDeepLink(resolvedFileKey, resolvedNodeId),
        webUrl: getFigmaWebLink(resolvedFileKey, resolvedNodeId),
        mutationCount: 0,
        status: "failed",
        errorMessage: verified.error,
        idempotencyKey: `${idempotencyKey}-fail-${Date.now()}`,
        syncedAt: nowIso,
        expiresAt: nowIso,
      });
      const updatedHistory = await db.figmaSyncs.listByProject(projectId);
      const nextState: FigmaSyncStatus = verified.authorizationRequired
        ? "authorization-required"
        : "failed";
      return {
        ok: false,
        status: verified.status,
        syncState: nextState,
        error: verified.error,
        record: failedRecord,
        syncSnapshot: evaluateFigmaSyncState({
          figmaConnected: !verified.authorizationRequired,
          authorizationExpired: Boolean(verified.authorizationRequired),
          approvedDesign,
          updatedDesign,
          validationReport,
          history: updatedHistory,
          fileKey: safeFileKey,
          nodeId: resolvedNodeId,
        }),
      };
    }
  }

  const manifest = buildFigmaBridgeMutationManifest({
    initialDocument: originalDocument,
    modifiedDocument: approvedDesign.document,
    fileKey: resolvedFileKey,
    rootNodeId: resolvedNodeId,
  });

  const session = createFigmaSyncSession(manifest, {
    projectId,
    fileKey: resolvedFileKey,
    rootNodeId: resolvedNodeId,
  });

  const syncedAt = session.createdAt;
  const record = await db.figmaSyncs.recordSync({
    id: `figsync-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    projectId,
    userId,
    versionNumber: nextVersionNumber,
    versionLabel,
    approvedSnapshotId: approvedDesign.id,
    approvedRevision: approvedDesign.revision,
    approvedDesignHash: approvedHash,
    fileKey: safeFileKey,
    ...(resolvedNodeId ? { nodeId: resolvedNodeId } : {}),
    ...(resolvedFrameName ? { frameName: resolvedFrameName } : {}),
    syncCode: session.code,
    deepLinkUrl: session.deepLinkUrl,
    webUrl: session.webUrl,
    mutationCount: manifest.totalMutations,
    status: "synced",
    idempotencyKey,
    syncedAt,
    expiresAt: session.expiresAt,
  });

  const updatedHistory = await db.figmaSyncs.listByProject(projectId);
  return {
    ok: true,
    status: 200,
    idempotentReplay: false,
    record,
    session,
    manifest,
    syncSnapshot: evaluateFigmaSyncState({
      figmaConnected: true,
      approvedDesign,
      updatedDesign,
      validationReport,
      history: updatedHistory,
      fileKey: safeFileKey,
      nodeId: resolvedNodeId,
    }),
  };
}

export function sanitizeFigmaProviderFailure(error: unknown): {
  status: number;
  authorizationRequired: boolean;
  message: string;
} {
  const code =
    error && typeof error === "object" && "code" in error && typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : null;

  if (code) {
    if (code === "unauthorized") {
      return {
        status: 401,
        authorizationRequired: true,
        message: "Your Figma authorization expired or was revoked. Reconnect Figma and retry.",
      };
    }
    if (code === "not_found") {
      return {
        status: 404,
        authorizationRequired: false,
        message: "Target Figma file or frame could not be found. Re-import or check access.",
      };
    }
    if (code === "rate_limited") {
      return {
        status: 429,
        authorizationRequired: false,
        message: "Figma API rate limit reached. Wait a moment and retry sync.",
      };
    }
    if (code === "timeout") {
      return {
        status: 504,
        authorizationRequired: false,
        message: "Figma API timed out while checking the target frame. Retry sync.",
      };
    }
  }
  return {
    status: 502,
    authorizationRequired: false,
    message: "Unable to complete Figma synchronization right now. Retry sync.",
  };
}
