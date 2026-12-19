import type { EditorDocument } from "../domain/editor.ts";
import type { FigmaSyncRecord, FigmaSyncStatusSnapshot } from "../domain/figma.ts";
import type { DesignArtifactSnapshot, DesignValidationReport } from "../workspace/dual-pane-helpers.ts";

/**
 * Browser-safe and server-safe deterministic fingerprint of an EditorDocument's layout and styling.
 * Used identically on client and server for stale-sync and unapproved-edit detection.
 */
export function computeFigmaDocumentHash(doc: EditorDocument): string {
  const canonical = JSON.stringify({
    width: doc.width,
    height: doc.height,
    backgroundColor: doc.backgroundColor,
    elements: doc.elements.map((el) => ({
      id: el.id,
      type: el.type,
      text: el.text ?? null,
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      fontSize: el.fontSize ?? null,
      fontWeight: el.fontWeight ?? null,
      color: el.color ?? null,
      backgroundColor: el.backgroundColor ?? null,
      borderRadius: el.borderRadius ?? null,
      padding: el.padding ?? null,
      margin: el.margin ?? null,
      alignment: el.alignment ?? null,
      figmaNodeId: el.figmaNodeId ?? null,
    })),
  });

  // Two independent 32-bit FNV-1a passes produce a stable 16-hex-char fingerprint everywhere.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i) & 0xffff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function extractFigmaTargetFromDocument(
  doc: EditorDocument,
  fallbackDoc?: EditorDocument,
): { fileKey?: string; nodeId?: string; frameName?: string } {
  const candidates = [doc, fallbackDoc].filter((d): d is EditorDocument => Boolean(d));
  let fileKey: string | undefined;
  let nodeId: string | undefined;
  let frameName: string | undefined;

  for (const cand of candidates) {
    if (!frameName && cand.reconstruction?.pageTitle) {
      frameName = cand.reconstruction.pageTitle;
    }
    if (!fileKey && cand.id.startsWith("doc-figma-")) {
      const rest = cand.id.slice("doc-figma-".length);
      const firstSegment = rest.split("-")[0];
      if (firstSegment && /^[A-Za-z0-9_]{8,64}$/.test(firstSegment)) {
        fileKey = firstSegment;
      }
    }
    if (!nodeId) {
      const withNode = cand.elements.find((el) => typeof el.figmaNodeId === "string" && el.figmaNodeId.trim());
      if (withNode?.figmaNodeId) {
        nodeId = withNode.figmaNodeId.trim();
      }
    }
  }

  return { fileKey, nodeId, frameName };
}

export interface EvaluateFigmaSyncStateParams {
  figmaConnected: boolean;
  authorizationExpired?: boolean;
  approvedDesign: DesignArtifactSnapshot | null;
  updatedDesign?: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  history: ReadonlyArray<FigmaSyncRecord>;
  fileKey?: string;
  nodeId?: string;
}

export function evaluateFigmaSyncState(
  params: EvaluateFigmaSyncStateParams,
): FigmaSyncStatusSnapshot {
  const {
    figmaConnected,
    authorizationExpired = false,
    approvedDesign,
    updatedDesign,
    validationReport,
    history,
    fileKey,
    nodeId,
  } = params;

  const latestSynced = history.find((item) => item.status === "synced");
  const latestRecord = history[0];

  const baseTarget = {
    ...(fileKey ?? latestSynced?.fileKey ? { fileKey: fileKey ?? latestSynced?.fileKey } : {}),
    ...(nodeId ?? latestSynced?.nodeId ? { nodeId: nodeId ?? latestSynced?.nodeId } : {}),
    ...(latestSynced
      ? {
          lastSyncedVersion: latestSynced.versionNumber,
          lastSyncedLabel: latestSynced.versionLabel,
          lastSyncedAt: latestSynced.syncedAt,
        }
      : {}),
    ...(approvedDesign ? { currentApprovedRevision: approvedDesign.revision } : {}),
    ...(latestRecord ? { latestRecord } : {}),
    history: [...history],
  };

  if (authorizationExpired) {
    return {
      status: "authorization-required",
      eligible: false,
      reason: "Your Figma authorization expired or was revoked. Reconnect Figma to sync.",
      ...baseTarget,
    };
  }

  if (!figmaConnected) {
    return {
      status: "not-connected",
      eligible: false,
      reason: "Connect your Figma account before syncing to Figma.",
      ...baseTarget,
    };
  }

  if (!approvedDesign || !validationReport || validationReport.validationFailed || !validationReport.summary.passed) {
    return {
      status: latestSynced ? "stale" : "ready",
      eligible: false,
      reason: "Validate and approve this design before syncing to Figma.",
      ...baseTarget,
    };
  }

  if (
    approvedDesign.id !== validationReport.approvedSnapshotId ||
    approvedDesign.revision !== validationReport.approvedRevision
  ) {
    return {
      status: latestSynced ? "stale" : "ready",
      eligible: false,
      reason: "Approved design does not match the latest validated snapshot. Re-validate before syncing.",
      ...baseTarget,
    };
  }

  const approvedHash = computeFigmaDocumentHash(approvedDesign.document);
  if (updatedDesign) {
    const updatedHash = computeFigmaDocumentHash(updatedDesign.document);
    if (updatedDesign.revision !== approvedDesign.revision || updatedHash !== approvedHash) {
      return {
        status: latestSynced ? "stale" : "ready",
        eligible: false,
        reason: "Pending edits in Updated Design have not been approved and validated yet.",
        ...baseTarget,
      };
    }
  }

  if (
    latestRecord &&
    latestRecord.status === "failed" &&
    latestRecord.approvedRevision === approvedDesign.revision &&
    latestRecord.approvedDesignHash === approvedHash
  ) {
    return {
      status: "failed",
      eligible: true,
      reason: latestRecord.errorMessage ?? "Previous Figma sync failed. Retry to sync.",
      ...baseTarget,
    };
  }

  if (
    latestSynced &&
    (latestSynced.approvedRevision !== approvedDesign.revision ||
      latestSynced.approvedDesignHash !== approvedHash)
  ) {
    return {
      status: "stale",
      eligible: true,
      reason: `Figma is out of date (${latestSynced.versionLabel} synced · approved Revision ${approvedDesign.revision} needs sync).`,
      ...baseTarget,
    };
  }

  if (latestSynced) {
    return {
      status: "synced",
      eligible: true,
      ...baseTarget,
    };
  }

  return {
    status: "ready",
    eligible: true,
    ...baseTarget,
  };
}
