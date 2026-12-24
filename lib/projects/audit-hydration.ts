import type { GocaraDatabase, AuditRecord, DesignInputRecord } from "../db/index.ts";
import type {
  AuditIssue,
  DualAxisScoreSummary,
  FigmaExtractedFrameData,
} from "../domain/index.ts";

export interface HydratedFigmaPluginAudit {
  auditId: string;
  inputId: string;
  sourceLabel: string;
  figmaFrame: FigmaExtractedFrameData;
  imageDataUrl?: string;
  issues: AuditIssue[];
  score?: { overall?: number; dualAxis?: DualAxisScoreSummary };
}

export type HydrateProjectAuditResult =
  | { status: "hydrated"; audit: HydratedFigmaPluginAudit }
  | { status: "none" }
  | { status: "error"; message: string };

async function findMatchingPluginInputForAudit(
  db: GocaraDatabase,
  audit: AuditRecord,
): Promise<DesignInputRecord | null> {
  const uniqueInputIds = Array.from(
    new Set(
      (audit.inputIds ?? [])
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  );

  for (const inputId of uniqueInputIds) {
    const candidate = await db.designInputs.findById(inputId);
    if (
      candidate &&
      candidate.projectId === audit.projectId &&
      candidate.figma?.source === "figma-plugin" &&
      candidate.figma.figmaFrame
    ) {
      return candidate;
    }
  }

  return null;
}

/**
 * Hydrate a persisted Figma plugin audit for `/projects/[projectId]`.
 *
 * When `requestedAuditId` is present, loads only the requested audit (`findById`)
 * and its linked `designInputs` (`findById`), never calling `designInputs.findByProjectId()`,
 * and surfaces a non-sensitive error instead of silently falling back on failure.
 */
export async function hydrateProjectPersistedAudit(
  db: GocaraDatabase,
  options: {
    projectId: string;
    requestedAuditId?: string;
  },
): Promise<HydrateProjectAuditResult> {
  const trimmedAuditId = options.requestedAuditId?.trim() || undefined;
  const hasExplicitAuditId = Boolean(trimmedAuditId);

  try {
    await db.init();

    let targetAudit: AuditRecord | undefined;
    if (trimmedAuditId) {
      const found = await db.audits.findById(trimmedAuditId);
      if (!found || found.projectId !== options.projectId) {
        return {
          status: "error",
          message:
            "The requested audit could not be found in this project. Return to the project workspace or send the frame again from the Figma plugin.",
        };
      }
      targetAudit = found;
    } else {
      const projectAudits = await db.audits.findByProjectId(options.projectId);
      targetAudit =
        projectAudits.length > 0
          ? projectAudits[projectAudits.length - 1]
          : undefined;
    }

    if (!targetAudit) {
      return { status: "none" };
    }

    const matchedInput = await findMatchingPluginInputForAudit(db, targetAudit);
    if (!matchedInput?.figma?.figmaFrame) {
      if (hasExplicitAuditId) {
        return {
          status: "error",
          message:
            "The design frame data for this audit could not be loaded. Open the project workspace or send the frame again from the Figma plugin.",
        };
      }
      return { status: "none" };
    }

    const persistedIssues = await db.audits.findIssuesByAuditId(targetAudit.id);

    return {
      status: "hydrated",
      audit: {
        auditId: targetAudit.id,
        inputId: matchedInput.id,
        sourceLabel: matchedInput.figma.rootNodeName
          ? `Figma · ${matchedInput.figma.rootNodeName}`
          : "Figma Plugin Frame",
        figmaFrame: matchedInput.figma.figmaFrame,
        ...(matchedInput.figma.imageDataUrl
          ? { imageDataUrl: matchedInput.figma.imageDataUrl }
          : {}),
        issues: persistedIssues,
        score: targetAudit.score,
      },
    };
  } catch {
    if (hasExplicitAuditId) {
      return {
        status: "error",
        message:
          "Unable to load the requested audit right now due to a temporary workspace error. Please refresh or open the project workspace to try again.",
      };
    }
    return { status: "none" };
  }
}
