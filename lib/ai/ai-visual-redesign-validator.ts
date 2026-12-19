import type { AuditIssue } from "../domain/audit.ts";
import type { AiVisualRedesignRequest } from "../domain/ai-visual-redesign.ts";
import type { RecommendedVisualSystem } from "../domain/design-recommendation.ts";
import type { EditorDocument } from "../domain/editor.ts";
import type { DualPaneFixItem } from "../workspace/dual-pane-helpers.ts";

export const MAX_AI_VISUAL_REDESIGN_BODY_BYTES = 512 * 1024;

export class AiVisualRedesignValidationError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "AiVisualRedesignValidationError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function reqString(value: unknown, label: string, maxLen: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLen) {
    throw new AiVisualRedesignValidationError(`Invalid or missing ${label}.`, 400);
  }
  return value.trim();
}

export function validateAiVisualRedesignRequest(payload: unknown): AiVisualRedesignRequest {
  if (!isRecord(payload)) {
    throw new AiVisualRedesignValidationError("Expected a JSON object payload.", 400);
  }

  const projectId = reqString(payload.projectId, "projectId", 160);
  const auditId = reqString(payload.auditId, "auditId", 160);
  const inputType = payload.inputType;
  if (inputType !== "figma" && inputType !== "website" && inputType !== "screenshot") {
    throw new AiVisualRedesignValidationError(
      "inputType must be 'figma', 'website', or 'screenshot'.",
      400,
    );
  }

  if (!isRecord(payload.document) || !Array.isArray(payload.document.elements)) {
    throw new AiVisualRedesignValidationError("Invalid structured editor document.", 400);
  }
  if (payload.document.elements.length > 200) {
    throw new AiVisualRedesignValidationError("Document exceeds maximum 200 elements.", 400);
  }
  if (
    !isRecord(payload.selectedVisualSystem) ||
    !isRecord(payload.selectedVisualSystem.palette) ||
    !isRecord(payload.selectedVisualSystem.typography)
  ) {
    throw new AiVisualRedesignValidationError("Missing selected Design Advisor visual system.", 400);
  }

  const rawDoc = payload.document;
  const rawElements = Array.isArray(rawDoc.elements) ? rawDoc.elements : [];
  const document: EditorDocument = {
    id: reqString(rawDoc.id, "document.id", 160),
    width: typeof rawDoc.width === "number" && Number.isFinite(rawDoc.width) ? Math.round(rawDoc.width) : 1440,
    height: typeof rawDoc.height === "number" && Number.isFinite(rawDoc.height) ? Math.round(rawDoc.height) : 900,
    backgroundColor: reqString(rawDoc.backgroundColor, "document.backgroundColor", 64),
    ...(typeof rawDoc.source === "string" ? { source: rawDoc.source as EditorDocument["source"] } : {}),
    elements: (rawElements as EditorDocument["elements"]).slice(0, 200),
    ...(isRecord(rawDoc.reconstruction)
      ? {
          reconstruction: {
            source: (typeof rawDoc.reconstruction.source === "string"
              ? rawDoc.reconstruction.source
              : "screenshot-reconstruction") as NonNullable<EditorDocument["reconstruction"]>["source"],
            confidence:
              typeof rawDoc.reconstruction.confidence === "number"
                ? rawDoc.reconstruction.confidence
                : 0.7,
            extractedElementCount:
              typeof rawDoc.reconstruction.extractedElementCount === "number"
                ? rawDoc.reconstruction.extractedElementCount
                : rawElements.length,
            method:
              typeof rawDoc.reconstruction.method === "string"
                ? rawDoc.reconstruction.method.slice(0, 120)
                : "structured-redesign",
            ...(typeof rawDoc.reconstruction.pageTitle === "string"
              ? { pageTitle: rawDoc.reconstruction.pageTitle.slice(0, 200) }
              : {}),
            ...(isRecord(rawDoc.reconstruction.elementRoles)
              ? { elementRoles: rawDoc.reconstruction.elementRoles as Record<string, string> }
              : {}),
            ...(isRecord(rawDoc.reconstruction.borderColors)
              ? { borderColors: rawDoc.reconstruction.borderColors as Record<string, string> }
              : {}),
            ...(isRecord(rawDoc.reconstruction.sourceTags)
              ? { sourceTags: rawDoc.reconstruction.sourceTags as Record<string, string> }
              : {}),
            ...(isRecord(rawDoc.reconstruction.elementBackdrops)
              ? { elementBackdrops: rawDoc.reconstruction.elementBackdrops as Record<string, string> }
              : {}),
          },
        }
      : {}),
  };

  const issues: AuditIssue[] = Array.isArray(payload.issues)
    ? (payload.issues as AuditIssue[]).slice(0, 40)
    : [];
  const existingFixes: DualPaneFixItem[] = Array.isArray(payload.existingFixes)
    ? (payload.existingFixes as DualPaneFixItem[]).slice(0, 40)
    : [];

  const selectedVisualSystem = payload.selectedVisualSystem as unknown as RecommendedVisualSystem;
  const rawDir = isRecord(payload.selectedDirection) ? payload.selectedDirection : {};
  const rawMeta = isRecord(payload.pageMetadata) ? payload.pageMetadata : {};

  return {
    projectId,
    auditId,
    inputType,
    document,
    issues,
    selectedVisualSystem,
    selectedDirection: {
      ...(typeof rawDir.alternativeId === "string" ? { alternativeId: rawDir.alternativeId.slice(0, 120) } : {}),
      label: typeof rawDir.label === "string" ? rawDir.label.slice(0, 120) : selectedVisualSystem.visualDirectionSummary,
      archetype: selectedVisualSystem.visualDirection,
      paletteRolesSummary: selectedVisualSystem.palette.rolesSummary,
      ...(typeof rawDir.whyThisDirection === "string" ? { whyThisDirection: rawDir.whyThisDirection.slice(0, 400) } : {}),
    },
    designGoals: Array.isArray(payload.designGoals)
      ? (payload.designGoals as AiVisualRedesignRequest["designGoals"]).slice(0, 5)
      : [],
    existingFixes,
    accessibilityConstraints: {
      minBodyContrastRatio: 4.5,
      minCtaContrastRatio: 4.5,
      minInteractiveHeightPx: 44,
      minReadableFontPx: 14,
    },
    pageMetadata: {
      projectName: typeof rawMeta.projectName === "string" ? rawMeta.projectName.slice(0, 160) : "Untitled Project",
      ...(typeof rawMeta.pageTitle === "string" ? { pageTitle: rawMeta.pageTitle.slice(0, 200) } : {}),
      ...(typeof rawMeta.sourceLabel === "string" ? { sourceLabel: rawMeta.sourceLabel.slice(0, 200) } : {}),
      width: document.width,
      height: document.height,
    },
  };
}
