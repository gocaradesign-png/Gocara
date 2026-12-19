import type { AuditEvidenceSnapshot, EvidenceColorStat, EvidenceElement } from "../audit/dual-axis-engine.ts";
import { auditCategoryLabels, type AuditCategory, type AuditIssue, type IssueSeverity } from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
import type { DesignRecommendationProviderInput } from "./design-recommendation-provider.ts";

export class DesignRecommendationValidationError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "DesignRecommendationValidationError";
    this.status = status;
  }
}

export const MAX_DESIGN_RECOMMENDATION_BODY_BYTES = 512 * 1024;
const VALID_SOURCES = new Set(["figma", "website", "screenshot"] as const);
const VALID_CATEGORIES = new Set(Object.keys(auditCategoryLabels) as AuditCategory[]);
const VALID_SEVERITIES = new Set<IssueSeverity>(["critical", "high", "medium", "low"]);
const VALID_ELEMENT_KINDS = new Set<EvidenceElement["kind"]>([
  "container",
  "text",
  "button",
  "input",
  "image",
  "nav",
  "section",
]);
const VALID_EDITOR_TYPES = new Set(["text", "button", "container", "image", "input"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredBoundedString(value: unknown, label: string, maxLen: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLen) {
    throw new DesignRecommendationValidationError(`Invalid or missing ${label}.`, 400);
  }
  return value.trim();
}

function sanitizeEvidenceSnapshot(raw: unknown): AuditEvidenceSnapshot {
  if (!isRecord(raw)) {
    throw new DesignRecommendationValidationError("Invalid evidence snapshot payload.", 400);
  }
  const source = raw.source;
  if (source !== "figma" && source !== "website" && source !== "screenshot") {
    throw new DesignRecommendationValidationError("Invalid snapshot source.", 400);
  }
  if (
    typeof raw.width !== "number" ||
    !Number.isFinite(raw.width) ||
    raw.width <= 0 ||
    raw.width > 20_000 ||
    typeof raw.height !== "number" ||
    !Number.isFinite(raw.height) ||
    raw.height <= 0 ||
    raw.height > 20_000
  ) {
    throw new DesignRecommendationValidationError("Invalid snapshot dimensions.", 400);
  }
  if (typeof raw.backgroundColor !== "string" || !raw.backgroundColor.trim() || raw.backgroundColor.length > 64) {
    throw new DesignRecommendationValidationError("Invalid snapshot backgroundColor.", 400);
  }
  if (!Array.isArray(raw.elements) || raw.elements.length > 200) {
    throw new DesignRecommendationValidationError("Snapshot elements must be an array of at most 200 items.", 400);
  }
  if (raw.colorDistribution !== undefined && (!Array.isArray(raw.colorDistribution) || raw.colorDistribution.length > 24)) {
    throw new DesignRecommendationValidationError("Snapshot colorDistribution exceeds maximum size.", 400);
  }

  const elements: EvidenceElement[] = raw.elements.map((item, idx) => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim()) {
      throw new DesignRecommendationValidationError(`Snapshot element at index ${idx} is invalid.`, 400);
    }
    const kind = VALID_ELEMENT_KINDS.has(item.kind as EvidenceElement["kind"])
      ? (item.kind as EvidenceElement["kind"])
      : "container";
    return {
      id: item.id.slice(0, 120),
      name: typeof item.name === "string" ? item.name.slice(0, 120) : item.id.slice(0, 120),
      source,
      kind,
      ...(typeof item.text === "string" ? { text: item.text.slice(0, 400) } : {}),
      hasExactText: Boolean(item.hasExactText),
      x: typeof item.x === "number" && Number.isFinite(item.x) ? item.x : 0,
      y: typeof item.y === "number" && Number.isFinite(item.y) ? item.y : 0,
      width: typeof item.width === "number" && Number.isFinite(item.width) && item.width > 0 ? item.width : 1,
      height: typeof item.height === "number" && Number.isFinite(item.height) && item.height > 0 ? item.height : 1,
      ...(typeof item.fontSize === "number" && Number.isFinite(item.fontSize) ? { fontSize: item.fontSize } : {}),
      ...(typeof item.fontWeight === "number" && Number.isFinite(item.fontWeight) ? { fontWeight: item.fontWeight } : {}),
      ...(typeof item.color === "string" ? { color: item.color.slice(0, 64) } : {}),
      ...(typeof item.backgroundColor === "string" ? { backgroundColor: item.backgroundColor.slice(0, 64) } : {}),
      ...(typeof item.effectiveBackgroundColor === "string"
        ? { effectiveBackgroundColor: item.effectiveBackgroundColor.slice(0, 64) }
        : {}),
      ...(typeof item.padding === "number" && Number.isFinite(item.padding) ? { padding: item.padding } : {}),
      ...(typeof item.borderRadius === "number" && Number.isFinite(item.borderRadius)
        ? { borderRadius: item.borderRadius }
        : {}),
    };
  });

  const colorDistribution: EvidenceColorStat[] = Array.isArray(raw.colorDistribution)
    ? raw.colorDistribution.map((entry, idx) => {
        if (!isRecord(entry) || typeof entry.hex !== "string" || !entry.hex.trim()) {
          throw new DesignRecommendationValidationError(`Snapshot color stat at index ${idx} is invalid.`, 400);
        }
        return {
          hex: entry.hex.slice(0, 32),
          coveragePercent:
            typeof entry.coveragePercent === "number" && Number.isFinite(entry.coveragePercent)
              ? Math.max(0, Math.min(100, entry.coveragePercent))
              : 0,
          saturation:
            typeof entry.saturation === "number" && Number.isFinite(entry.saturation)
              ? Math.max(0, Math.min(1, entry.saturation))
              : 0,
          luminance:
            typeof entry.luminance === "number" && Number.isFinite(entry.luminance)
              ? Math.max(0, Math.min(1, entry.luminance))
              : 0,
        };
      })
    : [];

  return {
    source,
    width: Math.round(raw.width),
    height: Math.round(raw.height),
    backgroundColor: raw.backgroundColor.trim().slice(0, 64),
    elements,
    colorDistribution,
    ...(typeof raw.ocrAvailable === "boolean" ? { ocrAvailable: raw.ocrAvailable } : {}),
  };
}

function sanitizeEditorDocument(raw: unknown): EditorDocument {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id.trim()) {
    throw new DesignRecommendationValidationError("Invalid editor document.", 400);
  }
  if (
    typeof raw.width !== "number" ||
    !Number.isFinite(raw.width) ||
    raw.width <= 0 ||
    raw.width > 20_000 ||
    typeof raw.height !== "number" ||
    !Number.isFinite(raw.height) ||
    raw.height <= 0 ||
    raw.height > 20_000
  ) {
    throw new DesignRecommendationValidationError("Invalid editor document dimensions.", 400);
  }
  if (typeof raw.backgroundColor !== "string" || !raw.backgroundColor.trim() || raw.backgroundColor.length > 64) {
    throw new DesignRecommendationValidationError("Invalid editor document backgroundColor.", 400);
  }
  if (!Array.isArray(raw.elements) || raw.elements.length > 200) {
    throw new DesignRecommendationValidationError("Editor document elements exceed maximum size (200).", 400);
  }

  const elements = raw.elements.map((item, idx) => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim()) {
      throw new DesignRecommendationValidationError(`Editor element at index ${idx} is invalid.`, 400);
    }
    const type = VALID_EDITOR_TYPES.has(String(item.type))
      ? (item.type as EditorDocument["elements"][number]["type"])
      : "container";
    return {
      id: item.id.slice(0, 120),
      type,
      ...(typeof item.text === "string" ? { text: item.text.slice(0, 400) } : {}),
      x: typeof item.x === "number" && Number.isFinite(item.x) ? item.x : 0,
      y: typeof item.y === "number" && Number.isFinite(item.y) ? item.y : 0,
      width: typeof item.width === "number" && Number.isFinite(item.width) && item.width > 0 ? item.width : 1,
      height: typeof item.height === "number" && Number.isFinite(item.height) && item.height > 0 ? item.height : 1,
      ...(typeof item.fontSize === "number" && Number.isFinite(item.fontSize) ? { fontSize: item.fontSize } : {}),
      ...(typeof item.fontWeight === "number" && Number.isFinite(item.fontWeight) ? { fontWeight: item.fontWeight } : {}),
      ...(typeof item.color === "string" ? { color: item.color.slice(0, 64) } : {}),
      ...(typeof item.backgroundColor === "string" ? { backgroundColor: item.backgroundColor.slice(0, 64) } : {}),
      ...(typeof item.borderRadius === "number" && Number.isFinite(item.borderRadius)
        ? { borderRadius: item.borderRadius }
        : {}),
      ...(typeof item.padding === "number" && Number.isFinite(item.padding) ? { padding: item.padding } : {}),
    };
  });

  const reconstruction = isRecord(raw.reconstruction)
    ? {
        source: (VALID_SOURCES.has(raw.reconstruction.source as "figma" | "website" | "screenshot")
          ? raw.reconstruction.source
          : "screenshot") as NonNullable<EditorDocument["reconstruction"]>["source"],
        confidence:
          typeof raw.reconstruction.confidence === "number" ? raw.reconstruction.confidence : 0.5,
        extractedElementCount:
          typeof raw.reconstruction.extractedElementCount === "number"
            ? raw.reconstruction.extractedElementCount
            : elements.length,
        method:
          typeof raw.reconstruction.method === "string"
            ? raw.reconstruction.method.slice(0, 120)
            : "reconstructed",
        ...(typeof raw.reconstruction.pageTitle === "string"
          ? { pageTitle: raw.reconstruction.pageTitle.slice(0, 240) }
          : {}),
        ...(isRecord(raw.reconstruction.elementRoles)
          ? { elementRoles: raw.reconstruction.elementRoles as Record<string, string> }
          : {}),
        ...(isRecord(raw.reconstruction.sourceTags)
          ? { sourceTags: raw.reconstruction.sourceTags as Record<string, string> }
          : {}),
        ...(isRecord(raw.reconstruction.elementBackdrops)
          ? { elementBackdrops: raw.reconstruction.elementBackdrops as Record<string, string> }
          : {}),
      }
    : undefined;

  return {
    id: raw.id.trim().slice(0, 160),
    elements,
    width: Math.round(raw.width),
    height: Math.round(raw.height),
    backgroundColor: raw.backgroundColor.trim().slice(0, 64),
    ...(reconstruction ? { reconstruction } : {}),
  };
}

function sanitizeIssues(rawIssues: unknown, auditId: string): AuditIssue[] {
  if (rawIssues === undefined) return [];
  if (!Array.isArray(rawIssues) || rawIssues.length > 50) {
    throw new DesignRecommendationValidationError("Issues must be an array of at most 50 entries.", 400);
  }

  return rawIssues.map((item, idx) => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim()) {
      throw new DesignRecommendationValidationError(`Issue at index ${idx} is invalid.`, 400);
    }
    const category = VALID_CATEGORIES.has(item.category as AuditCategory)
      ? (item.category as AuditCategory)
      : "visual-hierarchy";
    const severity = VALID_SEVERITIES.has(item.severity as IssueSeverity)
      ? (item.severity as IssueSeverity)
      : "medium";
    return {
      id: item.id.slice(0, 160),
      auditId,
      category,
      severity,
      title: typeof item.title === "string" ? item.title.slice(0, 240) : "Audit issue",
      summary: typeof item.summary === "string" ? item.summary.slice(0, 600) : "",
      problem: typeof item.problem === "string" ? item.problem.slice(0, 800) : "",
      whyItMatters: typeof item.whyItMatters === "string" ? item.whyItMatters.slice(0, 800) : "",
      createdAt:
        typeof item.createdAt === "string" ? item.createdAt.slice(0, 64) : new Date().toISOString(),
    };
  });
}

export function validateDesignRecommendationRequest(
  payload: unknown,
): DesignRecommendationProviderInput {
  if (!isRecord(payload)) {
    throw new DesignRecommendationValidationError("Expected a JSON object payload.", 400);
  }

  const projectId = requiredBoundedString(payload.projectId, "projectId", 160);
  const auditId = requiredBoundedString(payload.auditId, "auditId", 160);
  const rawSource = payload.source;
  if (rawSource !== "figma" && rawSource !== "website" && rawSource !== "screenshot") {
    throw new DesignRecommendationValidationError(
      "source must be one of 'figma', 'website', or 'screenshot'.",
      400,
    );
  }

  if (payload.snapshot === undefined && payload.document === undefined) {
    throw new DesignRecommendationValidationError(
      "Either an evidence snapshot or an editor document is required.",
      400,
    );
  }

  const snapshot =
    payload.snapshot !== undefined ? sanitizeEvidenceSnapshot(payload.snapshot) : undefined;
  const document =
    payload.document !== undefined ? sanitizeEditorDocument(payload.document) : undefined;
  const issues = sanitizeIssues(payload.issues, auditId);
  const pageTitle =
    typeof payload.pageTitle === "string" && payload.pageTitle.trim()
      ? payload.pageTitle.trim().slice(0, 240)
      : undefined;

  return {
    auditId,
    projectId,
    source: rawSource,
    issues,
    ...(snapshot ? { snapshot } : {}),
    ...(document ? { document } : {}),
    ...(pageTitle ? { pageTitle } : {}),
  };
}
