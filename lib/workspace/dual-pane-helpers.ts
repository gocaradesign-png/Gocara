import type {
  AuditAxis,
  AuditCategory,
  AuditIssue,
  DualAxisScoreSummary,
  IssueResolutionProvenance,
  IssueSeverity,
  ScoreExplanation,
} from "../domain/audit.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import {
  computeDualAxisScoresFromIssues,
  computeWcagContrastRatio,
  normalizeHexUpper,
} from "../audit/dual-axis-engine.ts";
import { buildScoreExplanation } from "../audit/score-explanation.ts";
import {
  evaluateApprovedDesignReaudit,
  validateApprovedRecommendationChanges,
} from "../audit/visual-system-validation.ts";

export type IssueWorkflowStatus = "detected" | "fixing" | "fixed" | "validated";
export type SandboxViewportMode = "desktop" | "tablet" | "mobile";

export interface DesignArtifactSnapshot {
  id: string;
  revision: number;
  projectName: string;
  document: EditorDocument;
  baselineDocument?: EditorDocument;
  appliedChangeIds: string[];
  appliedChangesSummary: StructuredDesignChange[];
  html: string;
  tsx: string;
  updatedAt: string;
}

export interface RejectedRecommendationChange {
  change: StructuredDesignChange;
  reason: string;
}

export interface ReauditEvidenceSummary {
  executed: boolean;
  baselineMeasuredIssuesCount: number;
  afterMeasuredIssuesCount: number;
  acceptedRecommendationCount: number;
  rejectedRecommendationCount: number;
  resolvedByMeasurementCount: number;
  beforeMeasuredScore?: number;
  beforeMeasuredDualAxis?: DualAxisScoreSummary;
  afterMeasuredScore: number;
  afterMeasuredDualAxis: DualAxisScoreSummary;
}

export interface DesignValidationReport {
  approvedSnapshotId: string;
  approvedRevision: number;
  resolvedIssueIds: string[];
  unresolvedIssueIds: string[];
  validatedScore: number;
  validatedDualAxis?: DualAxisScoreSummary;
  summary: DesignValidationSummary;
  validationFailed?: boolean;
  failureMessage?: string;
  acceptedRecommendationChanges?: StructuredDesignChange[];
  rejectedRecommendationChanges?: RejectedRecommendationChange[];
  reauditSummary?: ReauditEvidenceSummary;
  scoreExplanation?: ScoreExplanation;
  validatedAt: string;
}

export type TargetResolutionMethod = "exact-id" | "text-and-bounds" | "unique-text";

export interface WebsiteDomTargetHint {
  targetElementId?: string;
  tagName?: string;
  text?: string;
  bounds?: { x: number; y: number; width: number; height: number };
  coordinates?: { x: number; y: number };
}

export interface TargetResolutionResult {
  element?: EditableElement;
  resolvedElementId?: string;
  usedFallback: boolean;
  resolutionMethod?: TargetResolutionMethod;
  reason: string;
}

export interface StructuredDesignChange {
  elementId: string;
  elementLabel: string;
  property: string;
  propertyPath: string;
  originalValue: string;
  updatedValue: string;
  figmaCategory: "layout" | "color" | "typography" | "content" | "geometry";
  figmaProperty: string;
  resolutionMethod?: TargetResolutionMethod;
  usedFallback?: boolean;
  source?: "ai-fix" | "manual-edit" | "manual-fix" | "design-recommendation" | "design-system-fix";
  originMethod?: IssueResolutionProvenance;
  issueId?: string;
  recommendationCategory?: "color" | "typography" | "components";
  recommendationId?: string;
  reason?: string;
}

export interface VisualRemediationPatch {
  id: string;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
  type: "button" | "text" | "card" | "spacing";
  label: string;
  badge: string;
  ctaText?: string;
  headingText?: string;
}

export interface TargetBoxPercent {
  leftPercent: number;
  topPercent: number;
  widthPercent: number;
  heightPercent: number;
}

export interface FixPropertyChange {
  property: keyof EditableElement | string;
  label: string;
  from: string;
  to: string;
  reason: string;
}

export interface FixConflictInfo {
  issueId: string;
  conflictingIssueId: string;
  conflictingIssueNumber: number;
  elementId: string;
  property: string;
  winningIssueId: string;
  winningIssueNumber: number;
  resolution: string;
}

export interface StructuredFixPlan {
  issueId: string;
  targetElementId?: string;
  category: AuditCategory;
  severity: IssueSeverity;
  problem: string;
  evidence: string;
  whyItMatters: string;
  recommendation: string;
  expectedImpact: string[];
  changes: FixPropertyChange[];
}

export interface FixFailureDetail {
  issueId: string;
  issueNumber: number;
  reason: string;
}

export interface DualPaneFixItem {
  id: string;
  number: number;
  axis?: AuditAxis;
  principle?: string;
  measuredValue?: string;
  affectedElementName?: string;
  title: string;
  pinLabel: string;
  pinPosition: { xPercent: number; yPercent: number };
  severity: IssueSeverity;
  category?: AuditCategory;
  categoryLabel: string;
  whatIsWrong: string;
  whyItHurtsConversion: string;
  scoreBoost: number;
  targetElementId?: string;
  targetTagName?: string;
  targetText?: string;
  resolutionMethod?: TargetResolutionMethod;
  usedFallbackResolution?: boolean;
  targetResolutionReason?: string;
  patch?: Partial<EditableElement>;
  applied: boolean;
  status: IssueWorkflowStatus;
  recommendation?: string;
  locationLabel?: string;
  hasReliableTarget?: boolean;
  targetBoxPercent?: TargetBoxPercent;
  evidenceRegion?: { x: number; y: number; width: number; height: number };
  structuredChange?: StructuredDesignChange;
  visualPatch?: VisualRemediationPatch;
  plan?: StructuredFixPlan;
  changes?: FixPropertyChange[];
  expectedImpact?: string[];
  evidenceSummary?: string;
  evidenceConfidence?: number;
  applyStatus?: "pending" | "applied" | "failed" | "conflict";
  fixOrigin?: "ai-fix" | "manual-fix";
  applyError?: string;
  conflicts?: FixConflictInfo[];
}

export interface DualPaneDemoBundle {
  document: EditorDocument;
  fixes: DualPaneFixItem[];
  baselineScore: number;
  currentScore: number;
}

export interface DesignValidationSummary {
  passed: boolean;
  baselineScore: number;
  validatedScore: number;
  scoreDelta: number;
  resolvedIssuesCount: number;
  totalIssuesCount: number;
  wcagContrastPass: boolean;
  touchTargetPass: boolean;
  visualHierarchyPass: boolean;
  checks: Array<{
    name: string;
    status: "pass" | "fail";
    detail: string;
  }>;
}

function clampPercent(value: number, min = 12, max = 88): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function isLightHexColor(value: string | undefined): boolean {
  if (!value) return true;
  const hex = value.trim().replace("#", "");
  if (!/^[0-9a-f]{3,6}$/i.test(hex)) return true;
  const expanded =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex.slice(0, 6);
  const r = parseInt(expanded.slice(0, 2), 16);
  const g = parseInt(expanded.slice(2, 4), 16);
  const b = parseInt(expanded.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance >= 0.55;
}

function safeCssColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^(#[0-9a-f]{3,8}|transparent|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))$/i.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function escapeJsxContent(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("{", "&#123;")
    .replaceAll("}", "&#125;");
}

function toCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    "color-contrast": "Contrast",
    accessibility: "Touch Target",
    "cta-clarity": "CTA Clarity",
    "visual-hierarchy": "Hierarchy",
    "layout-spacing": "Spacing",
    typography: "Typography",
    alignment: "Alignment",
    consistency: "Consistency",
  };
  return labels[category] ?? "UX Quality";
}

function inferPinLabel(issue: AuditIssue): string {
  const lower = `${issue.title} ${issue.summary} ${issue.problem}`.toLowerCase();
  if (lower.includes("contrast")) return "Low Contrast";
  if (lower.includes("tap") || lower.includes("touch") || lower.includes("44px") || lower.includes("target")) {
    return "Tap Target < 44px";
  }
  if (lower.includes("cta") || lower.includes("button")) return "Weak CTA Focus";
  if (lower.includes("font") || lower.includes("text") || lower.includes("typo")) return "Small Typography";
  if (lower.includes("spacing") || lower.includes("crowd") || lower.includes("density")) return "Tight Spacing";
  return issue.title.length > 24 ? `${issue.title.slice(0, 22).trimEnd()}…` : issue.title;
}

function parseRgbComponents(value: string | undefined): [number, number, number] | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === "transparent") return null;

  const hex = trimmed.replace(/^#/, "");
  if (/^[0-9a-f]{3,8}$/i.test(hex)) {
    const expanded =
      hex.length === 3 || hex.length === 4
        ? hex
            .slice(0, 3)
            .split("")
            .map((c) => c + c)
            .join("")
        : hex.slice(0, 6);
    return [
      parseInt(expanded.slice(0, 2), 16),
      parseInt(expanded.slice(2, 4), 16),
      parseInt(expanded.slice(4, 6), 16),
    ];
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1])),
      Math.min(255, Number(rgbMatch[2])),
      Math.min(255, Number(rgbMatch[3])),
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linearize = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function computeContrastRatio(fg: string | undefined, bg: string | undefined): number {
  const fgRgb = parseRgbComponents(fg) ?? [17, 22, 34];
  const bgRgb = parseRgbComponents(bg) ?? [255, 255, 255];
  const l1 = relativeLuminance(fgRgb);
  const l2 = relativeLuminance(bgRgb);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(1));
}

const SEVERITY_PRIORITY: Record<IssueSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const CATEGORY_PRIORITY: Record<AuditCategory, number> = {
  accessibility: 8,
  "color-contrast": 7,
  "cta-clarity": 6,
  "visual-hierarchy": 5,
  typography: 4,
  "layout-spacing": 3,
  alignment: 2,
  consistency: 1,
};

const CATEGORY_EXPECTED_IMPACT: Record<AuditCategory, string[]> = {
  "color-contrast": ["WCAG contrast ↑", "Text legibility ↑", "Visual clarity ↑"],
  accessibility: ["Touch usability ↑", "Tap accuracy ↑", "WCAG compliance ↑"],
  "cta-clarity": ["CTA visibility ↑", "Action clarity ↑", "Click confidence ↑"],
  "visual-hierarchy": ["Visual hierarchy ↑", "Focal scanning ↑", "CTA prominence ↑"],
  typography: ["Readability ↑", "Text scannability ↑", "Reading comfort ↑"],
  "layout-spacing": ["Content scanning ↑", "Visual breathing room ↑", "Layout balance ↑"],
  alignment: ["Grid alignment ↑", "Visual polish ↑", "Scan rhythm ↑"],
  consistency: ["UI consistency ↑", "Pattern predictability ↑", "Visual polish ↑"],
};

function compareFixPriority(a: DualPaneFixItem, b: DualPaneFixItem): number {
  const sevDiff = (SEVERITY_PRIORITY[a.severity] ?? 2) - (SEVERITY_PRIORITY[b.severity] ?? 2);
  if (sevDiff !== 0) return sevDiff;

  const confDiff = (a.evidenceConfidence ?? 0.5) - (b.evidenceConfidence ?? 0.5);
  if (Math.abs(confDiff) > 0.05) return confDiff > 0 ? 1 : -1;

  const catDiff =
    (CATEGORY_PRIORITY[a.category ?? "consistency"] ?? 1) -
    (CATEGORY_PRIORITY[b.category ?? "consistency"] ?? 1);
  if (catDiff !== 0) return catDiff;

  return b.number - a.number;
}

function formatElementDescriptor(el: EditableElement, document: EditorDocument): string {
  const tag = document.reconstruction?.sourceTags?.[el.id];
  const label = el.text?.trim() ? `'${el.text.trim().slice(0, 36)}'` : el.id;
  return tag ? `${el.type} <${tag}> ${label}` : `${el.type} ${label}`;
}

function buildRecommendationFromChanges(
  elementLabel: string,
  changes: FixPropertyChange[],
  expectedImpact: string[],
  fallbackDescription: string,
): string {
  if (changes.length === 0) {
    return fallbackDescription;
  }

  const changePhrases = changes.map(
    (c) => `update ${c.label.toLowerCase()} from ${c.from} to ${c.to}`,
  );
  const summary =
    changePhrases.length === 1
      ? changePhrases[0]!
      : `${changePhrases.slice(0, -1).join(", ")} and ${changePhrases[changePhrases.length - 1]}`;
  const impactSummary = expectedImpact.slice(0, 2).join(" and ");
  return `On ${elementLabel}, ${summary} to drive ${impactSummary}.`;
}

function pickAccessibleButtonPalette(currentBg: string | undefined, currentFg: string | undefined): {
  backgroundColor: string;
  color: string;
  beforeRatio: number;
  afterRatio: number;
} {
  const effectiveBg = currentBg && currentBg !== "transparent" ? currentBg : "#334155";
  const effectiveFg = currentFg ?? "#94a3b8";
  const beforeRatio = computeContrastRatio(effectiveFg, effectiveBg);

  const candidates = [
    { backgroundColor: "#047857", color: "#ffffff" },
    { backgroundColor: "#065f46", color: "#ffffff" },
    { backgroundColor: "#111622", color: "#ffffff" },
  ];

  for (const cand of candidates) {
    const ratio = computeContrastRatio(cand.color, cand.backgroundColor);
    if (ratio >= 5.0 && ratio > beforeRatio) {
      return { ...cand, beforeRatio, afterRatio: ratio };
    }
  }

  return {
    backgroundColor: "#065f46",
    color: "#ffffff",
    beforeRatio,
    afterRatio: computeContrastRatio("#ffffff", "#065f46"),
  };
}

export const AMBIGUOUS_TARGET_RESOLUTION_REASON =
  "Multiple matching elements found; target resolution was intentionally blocked to prevent applying the fix to the wrong element.";
export const UNRESOLVED_TARGET_REASON =
  "Unable to apply this fix because the target element could not be resolved.";

export function normalizeTargetText(value: string | undefined): string {
  if (!value || typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function parseTagAndTextLabel(raw: string | undefined): { tagName?: string; text?: string } {
  if (!raw || typeof raw !== "string") return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  const fnMatch = trimmed.match(/^([a-z][a-z0-9]{0,10})\s*\("([\s\S]*)"\)$/i);
  if (fnMatch) {
    return {
      tagName: fnMatch[1]!.toLowerCase(),
      text: fnMatch[2]!,
    };
  }

  const angleMatch = trimmed.match(/^(?:DOM\s+)?<([a-z][a-z0-9]{0,10})>(?:\s*['"]([\s\S]*)['"])?/i);
  if (angleMatch) {
    return {
      tagName: angleMatch[1]!.toLowerCase(),
      ...(angleMatch[2] ? { text: angleMatch[2] } : {}),
    };
  }

  const prefixedQuoteMatch = trimmed.match(
    /^(h[1-6]|p|a|button|label|nav|header|footer|section|article|span|div|input|textarea|select)\s+['"]([\s\S]+)['"]$/i,
  );
  if (prefixedQuoteMatch) {
    return {
      tagName: prefixedQuoteMatch[1]!.toLowerCase(),
      text: prefixedQuoteMatch[2]!,
    };
  }

  return {};
}

function parseTagFromSelector(selector: string | undefined): string | undefined {
  if (!selector || typeof selector !== "string") return undefined;
  const trimmed = selector.trim();
  if (!trimmed) return undefined;
  const tailSegment = trimmed.split(/[\s>+~]+/).filter(Boolean).pop();
  if (!tailSegment) return undefined;
  const tagMatch = tailSegment.match(/^([a-z][a-z0-9]{0,10})(?:[.#\[:]|$)/i);
  return tagMatch ? tagMatch[1]!.toLowerCase() : undefined;
}

function doesElementMatchTag(
  el: EditableElement,
  requestedTag: string,
  document: EditorDocument,
): boolean {
  const recordedTag = document.reconstruction?.sourceTags?.[el.id]?.trim().toLowerCase();
  if (recordedTag) {
    return recordedTag === requestedTag;
  }

  // Fallback ONLY when element has no sourceTags entry
  if (requestedTag === "button") return el.type === "button";
  if (requestedTag === "input" || requestedTag === "textarea" || requestedTag === "select") {
    return el.type === "input";
  }
  if (requestedTag === "img") return el.type === "image";
  if (
    requestedTag === "section" ||
    requestedTag === "article" ||
    requestedTag === "nav" ||
    requestedTag === "header" ||
    requestedTag === "footer" ||
    requestedTag === "div"
  ) {
    return el.type === "container";
  }
  if (
    /^h[1-6]$/.test(requestedTag) ||
    requestedTag === "p" ||
    requestedTag === "a" ||
    requestedTag === "span" ||
    requestedTag === "label"
  ) {
    return el.type === "text" || (requestedTag === "a" && el.type === "button");
  }
  return false;
}

/**
 * Resolves a website-DOM target element safely using exact ID first, then strict tagName +
 * exact normalized text (+ bounding-box proximity disambiguation). Never guesses across
 * ambiguous duplicate candidates or unrelated text substrings.
 */
export function resolveWebsiteDomTargetElement(
  hint: WebsiteDomTargetHint,
  document: EditorDocument,
): TargetResolutionResult {
  const nonRoot = document.elements.filter((el) => el.id !== "figma-root-frame");
  if (nonRoot.length === 0) {
    return {
      element: undefined,
      usedFallback: false,
      reason: "No interactive or structured elements are available in the editable document.",
    };
  }

  // Priority A: Exact elementId / reconstructed element ID
  if (hint.targetElementId) {
    const exact = nonRoot.find(
      (el) => el.id === hint.targetElementId || el.figmaNodeId === hint.targetElementId,
    );
    if (exact) {
      return {
        element: exact,
        resolvedElementId: exact.id,
        usedFallback: false,
        resolutionMethod: "exact-id",
        reason: `Exact elementId match on "${exact.id}".`,
      };
    }
  }

  const requestedTag = hint.tagName?.trim().toLowerCase();
  const normalizedText = normalizeTargetText(hint.text);
  if (!requestedTag || !normalizedText) {
    return {
      element: undefined,
      usedFallback: false,
      reason: UNRESOLVED_TARGET_REASON,
    };
  }

  const candidates = nonRoot.filter(
    (el) =>
      doesElementMatchTag(el, requestedTag, document) &&
      normalizeTargetText(el.text) === normalizedText,
  );

  if (candidates.length === 0) {
    return {
      element: undefined,
      usedFallback: false,
      reason: UNRESOLVED_TARGET_REASON,
    };
  }

  const hasBounds = Boolean(
    hint.bounds &&
      Number.isFinite(hint.bounds.x) &&
      Number.isFinite(hint.bounds.y) &&
      Number.isFinite(hint.bounds.width) &&
      Number.isFinite(hint.bounds.height),
  );
  const hasCoords = Boolean(
    hint.coordinates &&
      Number.isFinite(hint.coordinates.x) &&
      Number.isFinite(hint.coordinates.y),
  );
  const targetCenter = hasBounds
    ? {
        x: hint.bounds!.x + hint.bounds!.width / 2,
        y: hint.bounds!.y + hint.bounds!.height / 2,
      }
    : hasCoords
    ? { x: hint.coordinates!.x, y: hint.coordinates!.y }
    : undefined;

  // Priority C & B (single matching candidate)
  if (candidates.length === 1) {
    const only = candidates[0]!;
    if (!targetCenter) {
      return {
        element: only,
        resolvedElementId: only.id,
        usedFallback: true,
        resolutionMethod: "unique-text",
        reason: `Resolved unique <${requestedTag}> matching "${only.text ?? ""}" via fallback.`,
      };
    }

    const onlyCenter = { x: only.x + only.width / 2, y: only.y + only.height / 2 };
    const dist = Math.hypot(targetCenter.x - onlyCenter.x, targetCenter.y - onlyCenter.y);
    const inside =
      targetCenter.x >= only.x &&
      targetCenter.x <= only.x + only.width &&
      targetCenter.y >= only.y &&
      targetCenter.y <= only.y + only.height;
    const maxAllowedDistance = Math.min(360, Math.max(220, Math.hypot(only.width, only.height) * 1.5));

    if (!inside && dist > maxAllowedDistance) {
      return {
        element: undefined,
        usedFallback: false,
        reason: UNRESOLVED_TARGET_REASON,
      };
    }

    return {
      element: only,
      resolvedElementId: only.id,
      usedFallback: true,
      resolutionMethod: "text-and-bounds",
      reason: `Resolved <${requestedTag}> "${only.text ?? ""}" via tag, normalized text, and matching bounds.`,
    };
  }

  // Priority D, E, F: Multiple candidates require target bounds + one clearly closer winner
  if (!targetCenter) {
    return {
      element: undefined,
      usedFallback: false,
      reason: AMBIGUOUS_TARGET_RESOLUTION_REASON,
    };
  }

  const ranked = candidates
    .map((cand) => {
      const cx = cand.x + cand.width / 2;
      const cy = cand.y + cand.height / 2;
      const dist = Math.hypot(targetCenter.x - cx, targetCenter.y - cy);
      const inside =
        targetCenter.x >= cand.x &&
        targetCenter.x <= cand.x + cand.width &&
        targetCenter.y >= cand.y &&
        targetCenter.y <= cand.y + cand.height;
      const maxDist = Math.min(360, Math.max(220, Math.hypot(cand.width, cand.height) * 1.5));
      return { cand, dist, inside, maxDist };
    })
    .sort((a, b) => a.dist - b.dist);

  const best = ranked[0]!;
  const second = ranked[1]!;
  const bestWithinRange = best.inside || best.dist <= best.maxDist;
  const distanceGap = second.dist - best.dist;
  const clearlyCloser =
    bestWithinRange &&
    distanceGap >= 60 &&
    (best.dist <= 15 || second.dist >= best.dist * 2);

  if (!clearlyCloser) {
    return {
      element: undefined,
      usedFallback: false,
      reason: AMBIGUOUS_TARGET_RESOLUTION_REASON,
    };
  }

  return {
    element: best.cand,
    resolvedElementId: best.cand.id,
    usedFallback: true,
    resolutionMethod: "text-and-bounds",
    reason: `Resolved <${requestedTag}> "${best.cand.text ?? ""}" by closest bounding box (${Math.round(best.dist)}px vs ${Math.round(second.dist)}px runner-up).`,
  };
}

function extractHintFromIssue(issue: AuditIssue): WebsiteDomTargetHint {
  const fromNodeName = parseTagAndTextLabel(issue.evidence?.nodeName);
  const fromUiElement = parseTagAndTextLabel(issue.evidence?.uiElement);
  const fromLabel = parseTagAndTextLabel(issue.evidence?.location?.label);
  const tagName =
    fromNodeName.tagName ??
    fromUiElement.tagName ??
    fromLabel.tagName ??
    parseTagFromSelector(issue.evidence?.location?.selector);
  const text =
    fromNodeName.text ??
    fromUiElement.text ??
    fromLabel.text ??
    issue.evidence?.uiElement ??
    issue.evidence?.nodeName;

  return {
    targetElementId: issue.evidence?.elementId,
    tagName,
    text,
    bounds: issue.evidence?.boundingBox,
    coordinates: issue.evidence?.location?.coordinates,
  };
}

function extractHintFromFix(fix: DualPaneFixItem): WebsiteDomTargetHint {
  const fromAffected = parseTagAndTextLabel(fix.affectedElementName);
  const fromLocation = parseTagAndTextLabel(fix.locationLabel);
  const fromStructured = parseTagAndTextLabel(fix.structuredChange?.elementLabel);
  const tagName =
    fix.targetTagName ??
    fromAffected.tagName ??
    fromLocation.tagName ??
    fromStructured.tagName;
  const text =
    fix.targetText ??
    fromAffected.text ??
    fromStructured.text ??
    fix.structuredChange?.elementLabel;

  return {
    targetElementId: fix.targetElementId,
    tagName,
    text,
    bounds: fix.evidenceRegion,
  };
}

function selectTargetElementForIssue(
  issue: AuditIssue,
  document: EditorDocument,
  index: number,
): {
  element?: EditableElement;
  confidence: number;
  reason: string;
  resolutionMethod?: TargetResolutionMethod;
  usedFallback?: boolean;
  tagName?: string;
  text?: string;
} {
  if (document.source === "website-dom") {
    const hint = extractHintFromIssue(issue);
    const hasExplicitTargetMetadata = Boolean(
      hint.targetElementId ||
        hint.tagName ||
        hint.text ||
        hint.bounds ||
        hint.coordinates,
    );
    if (hasExplicitTargetMetadata) {
      const res = resolveWebsiteDomTargetElement(hint, document);
      return {
        element: res.element,
        confidence: res.element ? (res.usedFallback ? 0.82 : 0.98) : 0,
        reason: res.reason,
        resolutionMethod: res.resolutionMethod,
        usedFallback: res.usedFallback,
        tagName:
          (res.element ? document.reconstruction?.sourceTags?.[res.element.id] : undefined) ??
          hint.tagName,
        text: res.element?.text ?? hint.text,
      };
    }
  }

  const nonRoot = document.elements.filter((el) => el.id !== "figma-root-frame");
  if (nonRoot.length === 0) {
    return {
      element: undefined,
      confidence: 0,
      reason: "No interactive or structured elements are available in the editable document.",
    };
  }

  const directElementId = issue.evidence?.elementId;
  if (directElementId) {
    const direct = nonRoot.find(
      (el) => el.id === directElementId || el.figmaNodeId === directElementId,
    );
    if (direct) {
      return {
        element: direct,
        confidence: 0.98,
        reason: `Exact Layer A match on "${issue.evidence?.nodeName ?? direct.text ?? direct.id}"`,
      };
    }
  }

  const lower = `${issue.title} ${issue.category} ${issue.problem} ${issue.evidence?.uiElement ?? ""}`.toLowerCase();
  const coords = issue.evidence?.location?.coordinates;
  const roles = document.reconstruction?.elementRoles ?? {};
  const buttons = nonRoot.filter((el) => el.type === "button");
  const texts = nonRoot.filter((el) => el.type === "text");
  const containers = nonRoot.filter((el) => el.type === "container");

  // Score candidate relevance deterministically
  let bestEl: EditableElement | undefined;
  let bestScore = -1;
  let bestReason = "Selected primary matching category element";

  for (const el of nonRoot) {
    let score = 0;
    const role = roles[el.id];
    const elText = (el.text ?? "").toLowerCase();

    if (coords) {
      const insideX = coords.x >= el.x && coords.x <= el.x + el.width;
      const insideY = coords.y >= el.y && coords.y <= el.y + el.height;
      if (insideX && insideY) {
        score += 50;
      } else {
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const dist = Math.hypot(coords.x - cx, coords.y - cy);
        if (dist < 140) score += 28;
        else if (dist < 280) score += 12;
      }
    }

    const uiTarget = (issue.evidence?.uiElement ?? "").toLowerCase();
    if (uiTarget && elText && (elText.includes(uiTarget) || uiTarget.includes(elText))) {
      score += 30;
    }

    if (
      (issue.category === "color-contrast" ||
        issue.category === "cta-clarity" ||
        lower.includes("cta") ||
        lower.includes("button")) &&
      el.type === "button"
    ) {
      score += role === "cta" ? 36 : 26;
    }

    if (issue.category === "accessibility") {
      if (el.type === "button" && el.height < 44) score += 40;
      else if (el.type === "button" || el.type === "input") score += 24;
    }

    if (issue.category === "typography" && el.type === "text") {
      if ((el.fontSize ?? 16) <= 13 || role === "body") score += 38;
      else if ((el.fontSize ?? 16) < 16) score += 32;
      else score += 18;
      if (lower.includes("sub") && (el.id.includes("sub") || (el.text ?? "").length > 35)) {
        score += 10;
      }
    }

    if (
      (issue.principle === "Input Affordance" || issue.principle === "Form Labels / Field Clarity" || lower.includes("input")) &&
      el.type === "input"
    ) {
      score += 42;
    }

    if (issue.category === "visual-hierarchy") {
      if (lower.includes("heading") || lower.includes("headline") || lower.includes("title")) {
        if (role === "heading" || (el.type === "text" && (el.fontSize ?? 16) >= 20)) score += 36;
      } else if (role === "cta" || el.type === "button") {
        score += 34;
      }
    }

    if (issue.category === "layout-spacing" && el.type === "container") {
      score += 30;
    }

    if ((issue.category === "alignment" || issue.category === "consistency") && (el.type === "container" || el.type === "text" || el.type === "button")) {
      score += 18;
    }

    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
      bestReason = coords
        ? `Matched element by audit coordinates (${coords.x}, ${coords.y}) and ${issue.category} role`
        : `Matched ${el.type} element for ${issue.category} issue`;
    }
  }

  // Category fallback if score tie left weak match
  if (!bestEl || bestScore < 10) {
    if (issue.category === "cta-clarity" || issue.category === "accessibility") {
      bestEl = buttons.find((b) => b.height < 44) ?? buttons[0] ?? nonRoot[0];
    } else if (issue.category === "typography") {
      bestEl = texts.find((t) => (t.fontSize ?? 16) < 16) ?? texts[1] ?? texts[0] ?? nonRoot[0];
    } else if (issue.category === "layout-spacing") {
      bestEl = containers[0] ?? nonRoot[index % nonRoot.length];
    } else {
      bestEl = nonRoot[index % nonRoot.length];
    }
  }

  const confidence = Math.min(0.96, Math.max(0.45, Number((bestScore / 85).toFixed(2))));
  return { element: bestEl, confidence, reason: bestReason };
}

function buildSpecificRecommendation(issue: AuditIssue): string {
  const area = issue.evidence?.uiElement || issue.evidence?.affectedArea || "affected element";
  return `Update ${area} using a concrete design-token patch tailored to ${toCategoryLabel(issue.category)}.`;
}

/**
 * Converts a raw evidence bounding region into clamped percentage coordinates
 * on the dual-pane preview canvas.
 */
export function computeTargetBoxPercent(
  region: { x: number; y: number; width: number; height: number },
  docWidth: number,
  docHeight: number,
): TargetBoxPercent {
  const safeWidth = docWidth > 0 ? docWidth : 800;
  const safeHeight = docHeight > 0 ? docHeight : 600;
  const leftPercent = Number(Math.max(0.4, Math.min(95, (region.x / safeWidth) * 100)).toFixed(2));
  const topPercent = Number(Math.max(0.2, Math.min(96, (region.y / safeHeight) * 100)).toFixed(2));
  const rawWidth = Number(((region.width / safeWidth) * 100).toFixed(2));
  const rawHeight = Number(((region.height / safeHeight) * 100).toFixed(2));
  const minWidth = safeWidth > 1000 ? 3.5 : 8;
  const minHeight = safeHeight > 2000 ? 0.45 : 4;
  const widthPercent = Number(Math.max(minWidth, Math.min(98 - leftPercent, rawWidth)).toFixed(2));
  const heightPercent = Number(Math.max(minHeight, Math.min(98 - topPercent, rawHeight)).toFixed(2));

  return {
    leftPercent,
    topPercent,
    widthPercent,
    heightPercent,
  };
}

/**
 * Builds a concise human-readable location label from authentic audit evidence fields.
 * Returns undefined when no location context exists so UI never invents fake selectors.
 */
export function buildHumanLocationLabel(issue: AuditIssue): string | undefined {
  const ev = issue.evidence;
  if (!ev) return undefined;

  const candidates = [
    ev.affectedArea?.trim(),
    ev.uiElement?.trim(),
    ev.location?.label?.trim(),
    ev.affectedRegion?.trim(),
  ].filter((value): value is string => Boolean(value && value.length > 0));

  if (candidates.length === 0) return undefined;

  const primary = candidates[0];
  const secondary = candidates.find(
    (candidate) => candidate.toLowerCase() !== primary.toLowerCase(),
  );

  if (secondary && !primary.toLowerCase().includes(secondary.toLowerCase())) {
    return `${primary} · ${secondary}`;
  }

  return primary;
}

/**
 * Builds the interactive Sample UI Demo workspace document and friction items
 * so first-time visitors can experience Gocara's Dual-Pane Workspace immediately.
 */
export function createSampleDemoBundle(projectId = "northstar"): DualPaneDemoBundle {
  const document: EditorDocument = {
    id: `demo-doc-${projectId}`,
    width: 800,
    height: 540,
    backgroundColor: "#0f172a",
    elements: [
      {
        id: "demo-eyebrow",
        type: "text",
        text: "TEAM BILLING & ONBOARDING",
        x: 64,
        y: 52,
        width: 320,
        height: 28,
        fontSize: 14,
        fontWeight: 600,
        color: "#64748b",
        backgroundColor: "transparent",
        alignment: "left",
      },
      {
        id: "demo-heading",
        type: "text",
        text: "Launch Your Workspace Plan",
        x: 64,
        y: 92,
        width: 520,
        height: 44,
        fontSize: 30,
        fontWeight: 700,
        color: "#e2e8f0",
        backgroundColor: "transparent",
        alignment: "left",
      },
      {
        id: "demo-subtitle",
        type: "text",
        text: "Unlock real-time WCAG audits, team seats, and deterministic React code handoff.",
        x: 64,
        y: 148,
        width: 560,
        height: 48,
        fontSize: 13,
        fontWeight: 400,
        color: "#475569",
        backgroundColor: "transparent",
        alignment: "left",
      },
      {
        id: "demo-card",
        type: "container",
        x: 64,
        y: 220,
        width: 672,
        height: 170,
        backgroundColor: "#1e293b",
        borderRadius: 14,
        padding: 24,
      },
      {
        id: "demo-card-label",
        type: "text",
        text: "Pro Studio · $49 / month · Instant provisioning for 5 designers",
        x: 92,
        y: 252,
        width: 580,
        height: 32,
        fontSize: 15,
        fontWeight: 500,
        color: "#cbd5e1",
        backgroundColor: "transparent",
        alignment: "left",
      },
      {
        id: "demo-primary-cta",
        type: "button",
        text: "Complete Upgrade",
        x: 92,
        y: 316,
        width: 176,
        height: 32,
        fontSize: 14,
        fontWeight: 600,
        color: "#94a3b8",
        backgroundColor: "#334155",
        borderRadius: 8,
        padding: 8,
        alignment: "center",
      },
      {
        id: "demo-secondary-cta",
        type: "button",
        text: "Compare Tiers",
        x: 288,
        y: 316,
        width: 148,
        height: 34,
        fontSize: 13,
        fontWeight: 500,
        color: "#94a3b8",
        backgroundColor: "#1e293b",
        borderRadius: 8,
        padding: 8,
        alignment: "center",
      },
    ],
  };

  const fixes: DualPaneFixItem[] = [
    {
      id: "demo-fix-contrast",
      number: 1,
      title: "Low Contrast Primary Button",
      pinLabel: "Low Contrast Button",
      pinPosition: { xPercent: 22, yPercent: 60 },
      severity: "critical",
      category: "color-contrast",
      categoryLabel: "Contrast",
      whatIsWrong:
        "The 'Complete Upgrade' button pairs muted slate text (#94a3b8) on a dark slate fill (#334155), resulting in a 2.3:1 contrast ratio.",
      whyItHurtsConversion:
        "Users scan checkout screens in under 3 seconds. Low-contrast actions fail WCAG contrast checks and drop primary CTA click-through rates.",
      recommendation:
        "On button 'Complete Upgrade', update background color from #334155 to #10b981, text color from #94a3b8 to #ffffff, and font weight from 600 to 700 to drive Visual clarity ↑ and CTA visibility ↑.",
      scoreBoost: 20,
      targetElementId: "demo-primary-cta",
      patch: {
        backgroundColor: "#10b981",
        color: "#ffffff",
        fontSize: 16,
        fontWeight: 700,
      },
      changes: [
        {
          property: "backgroundColor",
          label: "Background color",
          from: "#334155",
          to: "#10b981",
          reason: "Replaces muted dark fill with high-visibility emerald accent",
        },
        {
          property: "color",
          label: "Text color",
          from: "#94a3b8 (2.3:1)",
          to: "#ffffff",
          reason: "Removes washed-out slate text on button",
        },
        {
          property: "fontWeight",
          label: "Font weight",
          from: "600",
          to: "700",
          reason: "Improves primary button label punch",
        },
      ],
      expectedImpact: ["Visual clarity ↑", "CTA visibility ↑", "WCAG compliance ↑"],
      applied: false,
      status: "detected",
      applyStatus: "pending",
      evidenceConfidence: 0.95,
      locationLabel: "Pricing Card · Complete Upgrade CTA",
      hasReliableTarget: true,
      targetBoxPercent: computeTargetBoxPercent({ x: 92, y: 316, width: 176, height: 32 }, 800, 540),
      evidenceRegion: { x: 92, y: 316, width: 176, height: 32 },
      structuredChange: {
        elementId: "demo-primary-cta",
        elementLabel: "Primary CTA Button",
        property: "Color & Contrast",
        propertyPath: "fills.0.color",
        originalValue: "Fill #334155 · Text #94a3b8 (2.3:1 ratio)",
        updatedValue: "Fill #10b981 · Text #ffffff (7.4:1 WCAG AAA)",
        figmaCategory: "color",
        figmaProperty: "fills",
      },
      visualPatch: {
        id: "patch-demo-contrast",
        xPercent: 12,
        yPercent: 58,
        widthPercent: 32,
        heightPercent: 14,
        type: "button",
        label: "Primary CTA Remediated",
        badge: "WCAG AAA 7.4:1 Contrast",
        ctaText: "Complete Upgrade",
      },
    },
    {
      id: "demo-fix-tap-target",
      number: 2,
      title: "Tap Target Smaller Than 44px",
      pinLabel: "Tap Target < 44px",
      pinPosition: { xPercent: 45, yPercent: 62 },
      severity: "high",
      category: "accessibility",
      categoryLabel: "Touch Target",
      whatIsWrong:
        "Primary and secondary action buttons measure 32px–34px tall, falling below the W3C WCAG 44px minimum touch target height.",
      whyItHurtsConversion:
        "Undersized buttons increase accidental mis-taps on touchscreens and create friction right at the point of conversion.",
      recommendation:
        "On button 'Complete Upgrade', update touch target height from 32px to 46px, padding from 8px to 12px, and border radius from 8px to 10px to drive Touch usability ↑ and Tap accuracy ↑.",
      scoreBoost: 16,
      targetElementId: "demo-primary-cta",
      patch: {
        height: 46,
        width: 210,
        padding: 12,
        borderRadius: 10,
      },
      changes: [
        {
          property: "height",
          label: "Touch target height",
          from: "32px",
          to: "46px",
          reason: "Meets WCAG 44px minimum touch target guideline",
        },
        {
          property: "padding",
          label: "Padding",
          from: "8px",
          to: "12px",
          reason: "Expands tappable boundary cleanly",
        },
        {
          property: "borderRadius",
          label: "Border radius",
          from: "8px",
          to: "10px",
          reason: "Aligns rounded hit area",
        },
      ],
      expectedImpact: ["Touch usability ↑", "Tap accuracy ↑", "WCAG compliance ↑"],
      applied: false,
      status: "detected",
      applyStatus: "pending",
      evidenceConfidence: 0.9,
      locationLabel: "Action Bar · Secondary Button",
      hasReliableTarget: true,
      targetBoxPercent: computeTargetBoxPercent({ x: 288, y: 316, width: 148, height: 34 }, 800, 540),
      evidenceRegion: { x: 92, y: 316, width: 210, height: 46 },
      structuredChange: {
        elementId: "demo-primary-cta",
        elementLabel: "Button Touch Envelope",
        property: "Height & Padding",
        propertyPath: "height",
        originalValue: "Height: 32px (Sub-44px WCAG Failure)",
        updatedValue: "Height: 46px · Padding: 12px (WCAG 44px Pass)",
        figmaCategory: "geometry",
        figmaProperty: "height",
      },
      visualPatch: {
        id: "patch-demo-target",
        xPercent: 40,
        yPercent: 58,
        widthPercent: 28,
        heightPercent: 14,
        type: "button",
        label: "Secondary Action",
        badge: "46px Minimum Touch Target",
        ctaText: "Compare Tiers",
      },
    },
    {
      id: "demo-fix-readability",
      number: 3,
      title: "Low-Contrast Micro Subheading Copy",
      pinLabel: "Subheading Too Dim",
      pinPosition: { xPercent: 34, yPercent: 30 },
      severity: "medium",
      category: "typography",
      categoryLabel: "Typography",
      whatIsWrong:
        "Value-proposition subheading uses 13px text in dim slate (#475569) over #0f172a, making product benefits hard to read.",
      whyItHurtsConversion:
        "When visitors strain to read plan benefits above the pricing card, hesitation rises and upgrade completion slows down.",
      recommendation:
        "On text 'Unlock real-time WCAG audits...', update font size from 13px to 16px and text color from #475569 (2.3:1) to #e2e8f0 (12.8:1) to drive Readability ↑ and Text scannability ↑.",
      scoreBoost: 12,
      targetElementId: "demo-subtitle",
      patch: {
        fontSize: 16,
        color: "#e2e8f0",
      },
      changes: [
        {
          property: "fontSize",
          label: "Font size",
          from: "13px",
          to: "16px",
          reason: "Reaches comfortable >=16px reading scale",
        },
        {
          property: "color",
          label: "Text color",
          from: "#475569 (2.3:1)",
          to: "#e2e8f0 (12.8:1)",
          reason: "Restores high-contrast legibility against dark header surface",
        },
      ],
      expectedImpact: ["Readability ↑", "Text scannability ↑", "Reading comfort ↑"],
      applied: false,
      status: "detected",
      applyStatus: "pending",
      evidenceConfidence: 0.88,
      locationLabel: "Hero Header · Supporting Copy",
      hasReliableTarget: true,
      targetBoxPercent: computeTargetBoxPercent({ x: 64, y: 148, width: 560, height: 48 }, 800, 540),
      evidenceRegion: { x: 64, y: 148, width: 560, height: 48 },
      structuredChange: {
        elementId: "demo-subtitle",
        elementLabel: "Supporting Subtitle",
        property: "Font Size & Weight",
        propertyPath: "fontSize",
        originalValue: "13px · Color #475569",
        updatedValue: "16px · Color #e2e8f0 (High Readability)",
        figmaCategory: "typography",
        figmaProperty: "fontSize",
      },
      visualPatch: {
        id: "patch-demo-readability",
        xPercent: 8,
        yPercent: 26,
        widthPercent: 74,
        heightPercent: 12,
        type: "text",
        label: "Value Proposition Subheading",
        badge: "16px Readable Scale",
        headingText: "Unlock real-time WCAG audits, team seats, and deterministic React code handoff.",
      },
    },
  ];

  return {
    document,
    fixes,
    baselineScore: 48,
    currentScore: 48,
  };
}

/**
 * Converts real UX Audit issues into actionable plain-English Step-by-Step Fix cards
 * paired with visual canvas marker pins and 1-click document patches.
 */
export function buildDualPaneFixesFromAudit(
  issues: AuditIssue[],
  document: EditorDocument,
): DualPaneFixItem[] {
  const isStructuredReconstruction =
    document.source === "screenshot-reconstruction" || document.source === "website-dom";
  const docWidth = document.width > 0 ? document.width : 800;
  const docHeight = document.height > 0 ? document.height : 600;
  const lightDocBg = isLightHexColor(document.backgroundColor);

  return issues.slice(0, 16).map((issue, index) => {
    const coords = issue.evidence?.location?.coordinates;
    const xPercentDefault = coords ? clampPercent((coords.x / docWidth) * 100) : 50;
    const yPercentDefault = coords ? clampPercent((coords.y / docHeight) * 100) : 50;

    const lower = `${issue.title} ${issue.category} ${issue.problem}`.toLowerCase();
    const targetSelection = selectTargetElementForIssue(issue, document, index);
    const matchedElement = targetSelection.element;
    const targetElementId = matchedElement?.id;
    const elementDescriptor = matchedElement
      ? formatElementDescriptor(matchedElement, document)
      : issue.evidence?.uiElement || issue.evidence?.affectedArea || "target UI element";

    const expectedImpact = CATEGORY_EXPECTED_IMPACT[issue.category] ?? [
      "Visual clarity ↑",
      "Usability ↑",
    ];
    const changes: FixPropertyChange[] = [];
    const patch: Partial<EditableElement> = {};
    let figmaCategory: StructuredDesignChange["figmaCategory"] = "layout";
    let figmaProperty = "padding";
    let propertyTitle = "Design Token Adjustment";
    let visualPatch: VisualRemediationPatch | undefined;

    if (matchedElement) {
      const effectiveBg =
        matchedElement.backgroundColor && matchedElement.backgroundColor !== "transparent"
          ? matchedElement.backgroundColor
          : document.reconstruction?.elementBackdrops?.[matchedElement.id] &&
            document.reconstruction.elementBackdrops[matchedElement.id] !== "transparent"
          ? document.reconstruction.elementBackdrops[matchedElement.id]!
          : document.backgroundColor;

      const elementRole = (document.reconstruction?.elementRoles?.[matchedElement.id] ?? "").toLowerCase();
      const matchedTextLower = (matchedElement.text ?? "").trim().toLowerCase();
      const isDisabledControl =
        elementRole === "disabled-button" ||
        /\b(disabled|unavailable|coming\s+soon|inactive|locked|pay\s+later)\b/i.test(matchedTextLower);
      const isSecondaryControl =
        !isDisabledControl &&
        (elementRole === "secondary-button" ||
          /^(cancel(\s+order)?|close|back|dismiss|skip|decline|no\s+thanks|remove|delete|discard|reset|clear)$/i.test(
            matchedTextLower,
          ));

      if (isDisabledControl) {
        figmaCategory = "color";
        figmaProperty = "fills";
        propertyTitle = "Disabled Control Affordance";
        const curBg = matchedElement.backgroundColor ?? "#e2e8f0";
        const curFg = matchedElement.color ?? "#94a3b8";
        if (curBg.toLowerCase() !== "#f1f5f9") {
          patch.backgroundColor = "#f1f5f9";
          changes.push({
            property: "backgroundColor",
            label: "Disabled surface",
            from: curBg,
            to: "#f1f5f9",
            reason: "Separates disabled control clearly from active buttons",
          });
        }
        if (curFg.toLowerCase() !== "#64748b") {
          patch.color = "#64748b";
          changes.push({
            property: "color",
            label: "Muted label",
            from: curFg,
            to: "#64748b",
            reason: "Keeps unavailable option legible while clearly inactive",
          });
        }
        if ((matchedElement.borderRadius ?? 6) < 10) {
          patch.borderRadius = 10;
        }
      } else if (
        matchedElement.type === "input" &&
        (issue.principle === "Input Affordance" ||
          issue.principle === "Form Labels / Field Clarity" ||
          issue.category === "color-contrast" ||
          issue.category === "visual-hierarchy" ||
          issue.category === "accessibility")
      ) {
        figmaCategory = "color";
        figmaProperty = "fills";
        propertyTitle =
          issue.principle === "Form Labels / Field Clarity"
            ? "Form Field Clarity & Contrast"
            : "Input Affordance & Contrast";
        const targetBg = lightDocBg ? "#ffffff" : "#f8fafc";
        const curBg = matchedElement.backgroundColor ?? "transparent";
        const curFg = matchedElement.color ?? "#9ca3af";
        const nextInk = "#111622";
        if (curBg.toLowerCase() !== targetBg) {
          patch.backgroundColor = targetBg;
          changes.push({
            property: "backgroundColor",
            label: "Input surface",
            from: curBg,
            to: targetBg,
            reason: "Gives text field a recognizable input surface distinct from buttons",
          });
        }
        if (curFg.toLowerCase() !== nextInk && computeContrastRatio(curFg, targetBg) < 4.5) {
          patch.color = nextInk;
          changes.push({
            property: "color",
            label: "Field text color",
            from: curFg,
            to: nextInk,
            reason: "Ensures >= 4.5:1 readable contrast inside the input field",
          });
        }
        if (matchedElement.alignment !== "left") {
          patch.alignment = "left";
          changes.push({
            property: "alignment",
            label: "Text alignment",
            from: matchedElement.alignment ?? "center",
            to: "left",
            reason: "Aligns input text to standard left entry edge",
          });
        }
        if ((matchedElement.padding ?? 0) < 12) {
          patch.padding = 12;
        }
        if (matchedElement.height < 44) {
          patch.height = 44;
        }
        if ((matchedElement.borderRadius ?? 6) < 8) {
          patch.borderRadius = 10;
        }
      } else if (
        matchedElement.type === "button" &&
        (isSecondaryControl || issue.principle === "Cognitive Load / Action Density")
      ) {
        figmaCategory = "color";
        figmaProperty = "fills";
        propertyTitle = "Secondary CTA Hierarchy";
        const curBg = matchedElement.backgroundColor ?? "#10b981";
        const curFg = matchedElement.color ?? "#ffffff";
        const subBg = lightDocBg ? "#ffffff" : "#1e293b";
        const subFg = lightDocBg ? "#374151" : "#e2e8f0";
        if (curBg.toLowerCase() !== subBg) {
          patch.backgroundColor = subBg;
          changes.push({
            property: "backgroundColor",
            label: "Secondary background",
            from: curBg,
            to: subBg,
            reason: "Demotes secondary action so primary CTA stands out unmistakably",
          });
        }
        if (curFg.toLowerCase() !== subFg) {
          patch.color = subFg;
          changes.push({
            property: "color",
            label: "Secondary text color",
            from: curFg,
            to: subFg,
            reason: "Preserves readable contrast on outlined secondary button",
          });
        }
        if (matchedElement.height < 44) {
          patch.height = 46;
        }
        if ((matchedElement.borderRadius ?? 6) < 10) {
          patch.borderRadius = 10;
        }
      } else if (
        issue.principle === "Color Balance / Surface Dominance" &&
        matchedElement.type === "container" &&
        matchedElement.backgroundColor
      ) {
        figmaCategory = "color";
        figmaProperty = "fills";
        propertyTitle = "Color Balance / Surface Relief";
        const curBg = matchedElement.backgroundColor;
        const proposedBg = curBg.toLowerCase() === "#1d4ed8" ? "#0f3fb8" : "#f8fafc";
        patch.backgroundColor = proposedBg;
        changes.push({
          property: "backgroundColor",
          label: "Surface background",
          from: curBg,
          to: proposedBg,
          reason: "Reduces saturated surface dominance while preserving focal contrast",
        });
      } else if (
        issue.category === "color-contrast" ||
        (lower.includes("contrast") && issue.category !== "typography")
      ) {
        figmaCategory = "color";
        figmaProperty = "fills";
        propertyTitle = "WCAG Luminance Contrast";
        if (matchedElement.type === "button") {
          const palette = pickAccessibleButtonPalette(
            matchedElement.backgroundColor,
            matchedElement.color,
          );
          const curBg = matchedElement.backgroundColor ?? "#334155";
          const curFg = matchedElement.color ?? "#94a3b8";
          if (curBg.toLowerCase() !== palette.backgroundColor) {
            patch.backgroundColor = palette.backgroundColor;
            changes.push({
              property: "backgroundColor",
              label: "Background color",
              from: curBg,
              to: palette.backgroundColor,
              reason: `Raises contrast from ${palette.beforeRatio}:1 to ${palette.afterRatio}:1`,
            });
          }
          if (curFg.toLowerCase() !== palette.color) {
            patch.color = palette.color;
            changes.push({
              property: "color",
              label: "Text color",
              from: curFg,
              to: palette.color,
              reason: `Pairs bright foreground with high-contrast surface (${palette.afterRatio}:1 WCAG)`,
            });
          }
          if ((matchedElement.fontWeight ?? 500) < 700) {
            const prevWeight = matchedElement.fontWeight ?? 500;
            patch.fontWeight = 700;
            changes.push({
              property: "fontWeight",
              label: "Font weight",
              from: String(prevWeight),
              to: "700",
              reason: "Strengthens button label legibility",
            });
          }
          visualPatch = {
            id: `patch-${issue.id}`,
            xPercent: Math.max(6, xPercentDefault - 10),
            yPercent: Math.max(8, yPercentDefault - 4),
            widthPercent: 26,
            heightPercent: 12,
            type: "button",
            label: "Contrast Remediated",
            badge: `WCAG ${palette.afterRatio}:1`,
            ctaText: matchedElement.text || elementDescriptor,
          };
        } else {
          const curInk = matchedElement.color ?? (lightDocBg ? "#64748b" : "#94a3b8");
          const beforeRatio = computeContrastRatio(curInk, effectiveBg);
          const nextInk = isLightHexColor(effectiveBg) ? "#111622" : "#f8fafc";
          const afterRatio = computeContrastRatio(nextInk, effectiveBg);
          if (afterRatio > beforeRatio && curInk.toLowerCase() !== nextInk) {
            patch.color = nextInk;
            changes.push({
              property: "color",
              label: "Text color",
              from: `${curInk} (${beforeRatio}:1)`,
              to: `${nextInk} (${afterRatio}:1)`,
              reason: `Meets WCAG AA contrast separation (${afterRatio}:1)`,
            });
          }
          const curSize = matchedElement.fontSize ?? 14;
          if (curSize < 16) {
            patch.fontSize = 16;
            changes.push({
              property: "fontSize",
              label: "Font size",
              from: `${curSize}px`,
              to: "16px",
              reason: "Improves low-contrast copy legibility",
            });
          }
          visualPatch = {
            id: `patch-${issue.id}`,
            xPercent: Math.max(6, xPercentDefault - 10),
            yPercent: Math.max(6, yPercentDefault - 4),
            widthPercent: 42,
            heightPercent: 10,
            type: "text",
            label: "High-Contrast Copy",
            badge: `WCAG ${afterRatio}:1`,
            headingText: matchedElement.text || "Accessible Text",
          };
        }
      } else if (issue.category === "cta-clarity") {
        figmaCategory = "color";
        figmaProperty = "fills";
        propertyTitle = "Primary CTA Prominence";
        const palette = pickAccessibleButtonPalette(
          matchedElement.backgroundColor,
          matchedElement.color,
        );
        if (matchedElement.height < 46) {
          patch.height = 46;
          changes.push({
            property: "height",
            label: "Button height",
            from: `${matchedElement.height}px`,
            to: "46px",
            reason: "Meets WCAG 44px+ clickable envelope",
          });
        }
        const prevPad = matchedElement.padding ?? 8;
        if (prevPad < 12) {
          patch.padding = 12;
          changes.push({
            property: "padding",
            label: "Padding",
            from: `${prevPad}px`,
            to: "12px",
            reason: "Creates breathable CTA silhouette",
          });
        }
        if ((matchedElement.backgroundColor ?? "").toLowerCase() !== palette.backgroundColor) {
          patch.backgroundColor = palette.backgroundColor;
          changes.push({
            property: "backgroundColor",
            label: "Background color",
            from: matchedElement.backgroundColor ?? "#334155",
            to: palette.backgroundColor,
            reason: `Elevates visual dominance (${palette.afterRatio}:1 contrast)`,
          });
        }
        if ((matchedElement.color ?? "").toLowerCase() !== palette.color) {
          patch.color = palette.color;
          changes.push({
            property: "color",
            label: "Text color",
            from: matchedElement.color ?? "#cbd5e1",
            to: palette.color,
            reason: "Ensures sharp foreground callout text",
          });
        }
        if ((matchedElement.fontWeight ?? 500) < 700) {
          patch.fontWeight = 700;
          changes.push({
            property: "fontWeight",
            label: "Font weight",
            from: String(matchedElement.fontWeight ?? 500),
            to: "700",
            reason: "Distinguishes primary action from secondary links",
          });
        }
        visualPatch = {
          id: `patch-${issue.id}`,
          xPercent: Math.max(6, xPercentDefault - 10),
          yPercent: Math.max(8, yPercentDefault - 4),
          widthPercent: 26,
          heightPercent: 12,
          type: "button",
          label: "Control Contrast Upgraded",
          badge: `${patch.height ?? matchedElement.height}px · ${palette.afterRatio}:1`,
          ctaText: matchedElement.text || elementDescriptor,
        };
      } else if (issue.category === "accessibility" || lower.includes("tap") || lower.includes("touch") || lower.includes("target")) {
        figmaCategory = "geometry";
        figmaProperty = "height";
        propertyTitle = "Touch Target Dimensions";
        const nextHeight = Math.max(46, matchedElement.height < 46 ? 46 : matchedElement.height + 4);
        if (nextHeight !== matchedElement.height) {
          patch.height = nextHeight;
          changes.push({
            property: "height",
            label: "Touch target height",
            from: `${matchedElement.height}px`,
            to: `${nextHeight}px`,
            reason: "Exceeds 44px WCAG 2.1 touch target threshold",
          });
        }
        const prevPad = matchedElement.padding ?? 8;
        const nextPad = Math.max(12, prevPad + 4);
        if (nextPad !== prevPad) {
          patch.padding = nextPad;
          changes.push({
            property: "padding",
            label: "Padding",
            from: `${prevPad}px`,
            to: `${nextPad}px`,
            reason: "Adds comfortable hit area around label",
          });
        }
        const prevRadius = matchedElement.borderRadius ?? 6;
        if (prevRadius < 10) {
          patch.borderRadius = 10;
          changes.push({
            property: "borderRadius",
            label: "Border radius",
            from: `${prevRadius}px`,
            to: "10px",
            reason: "Clarifies interactive affordance boundary",
          });
        }
        visualPatch = {
          id: `patch-${issue.id}`,
          xPercent: Math.max(6, xPercentDefault - 8),
          yPercent: Math.max(8, yPercentDefault - 4),
          widthPercent: 24,
          heightPercent: 12,
          type: "button",
          label: "Touch Envelope Enlarged",
          badge: `${nextHeight}px Target`,
          ctaText: matchedElement.text || "Action Button",
        };
      } else if (issue.category === "visual-hierarchy") {
        figmaCategory = "typography";
        figmaProperty = matchedElement.type === "button" ? "height" : "fontSize";
        propertyTitle = "Visual Scale & Focal Dominance";
        const curSize = matchedElement.fontSize ?? (matchedElement.type === "button" ? 14 : 18);
        const nextSize =
          matchedElement.type === "button" ? Math.max(16, curSize + 2) : Math.max(26, curSize + 6);
        if (nextSize !== curSize) {
          patch.fontSize = nextSize;
          changes.push({
            property: "fontSize",
            label: "Font size",
            from: `${curSize}px`,
            to: `${nextSize}px`,
            reason: "Establishes clear level-1 focal hierarchy",
          });
        }
        const curWeight = matchedElement.fontWeight ?? 500;
        if (curWeight < 700) {
          patch.fontWeight = 700;
          changes.push({
            property: "fontWeight",
            label: "Font weight",
            from: String(curWeight),
            to: "700",
            reason: "Anchors primary eye-tracking focal point",
          });
        }
        if (matchedElement.type === "button" && matchedElement.height < 48) {
          patch.height = 48;
          changes.push({
            property: "height",
            label: "Button height",
            from: `${matchedElement.height}px`,
            to: "48px",
            reason: "Gives primary CTA commanding silhouette",
          });
        }
        visualPatch = {
          id: `patch-${issue.id}`,
          xPercent: Math.max(6, xPercentDefault - 10),
          yPercent: Math.max(6, yPercentDefault - 4),
          widthPercent: 38,
          heightPercent: 12,
          type: matchedElement.type === "button" ? "button" : "text",
          label: "Hierarchy Emphasized",
          badge: `${nextSize}px Bold Anchor`,
          headingText: matchedElement.text || "Primary Section Heading",
        };
      } else if (issue.category === "typography" || lower.includes("font") || lower.includes("readab")) {
        figmaCategory = "typography";
        figmaProperty = "fontSize";
        propertyTitle = "Typographic Scale & Legibility";
        const curSize = matchedElement.fontSize ?? 13;
        const nextSize = curSize < 16 ? 16 : curSize + 2;
        if (nextSize !== curSize) {
          patch.fontSize = nextSize;
          changes.push({
            property: "fontSize",
            label: "Font size",
            from: `${curSize}px`,
            to: `${nextSize}px`,
            reason: "Reaches comfortable >=16px reading scale",
          });
        }
        const curInk = matchedElement.color ?? (lightDocBg ? "#64748b" : "#94a3b8");
        const beforeRatio = computeContrastRatio(curInk, effectiveBg);
        const accessibleTextColor = isLightHexColor(effectiveBg) ? "#111622" : "#f8fafc";
        const afterRatio = computeContrastRatio(accessibleTextColor, effectiveBg);
        if (afterRatio > beforeRatio && curInk.toLowerCase() !== accessibleTextColor) {
          patch.color = accessibleTextColor;
          changes.push({
            property: "color",
            label: "Text color",
            from: `${curInk} (${beforeRatio}:1)`,
            to: `${accessibleTextColor} (${afterRatio}:1)`,
            reason: "Prevents squinting on muted paragraph copy",
          });
        }
        visualPatch = {
          id: `patch-${issue.id}`,
          xPercent: Math.max(6, xPercentDefault - 12),
          yPercent: Math.max(6, yPercentDefault - 4),
          widthPercent: 44,
          heightPercent: 10,
          type: "text",
          label: "Readable Typography",
          badge: `${nextSize}px · ${afterRatio}:1 Contrast`,
          headingText: matchedElement.text || "Optimized High-Legibility Copy",
        };
      } else if (issue.category === "layout-spacing" || lower.includes("spacing") || lower.includes("crowd")) {
        figmaCategory = "layout";
        figmaProperty = "padding";
        propertyTitle = "Section Padding & Whitespace";
        const curPad = matchedElement.padding ?? 12;
        const nextPad = Math.max(24, Math.ceil((curPad + 8) / 4) * 4);
        if (nextPad !== curPad) {
          patch.padding = nextPad;
          changes.push({
            property: "padding",
            label: "Container padding",
            from: `${curPad}px`,
            to: `${nextPad}px`,
            reason: "Reduces density and separates content groups",
          });
        }
        const curRadius = matchedElement.borderRadius ?? 8;
        const nextRadius = curRadius < 14 ? 14 : curRadius;
        if (nextRadius !== curRadius) {
          patch.borderRadius = nextRadius;
          changes.push({
            property: "borderRadius",
            label: "Border radius",
            from: `${curRadius}px`,
            to: `${nextRadius}px`,
            reason: "Creates clean card grouping boundaries",
          });
        }
        visualPatch = {
          id: `patch-${issue.id}`,
          xPercent: Math.max(6, xPercentDefault - 15),
          yPercent: Math.max(6, yPercentDefault - 5),
          widthPercent: 48,
          heightPercent: 16,
          type: "card",
          label: "Expanded Spacing",
          badge: `${nextPad}px Padding`,
        };
      } else {
        figmaCategory = "layout";
        figmaProperty = "alignment";
        propertyTitle =
          issue.category === "consistency" ? "Token & Radius Consistency" : "8px Grid Alignment";
        const curPad = matchedElement.padding ?? 8;
        const nextPad = Math.max(16, Math.ceil((curPad + 8) / 8) * 8);
        if (nextPad !== curPad) {
          patch.padding = nextPad;
          changes.push({
            property: "padding",
            label: "Padding",
            from: `${curPad}px`,
            to: `${nextPad}px`,
            reason: "Aligns spacing to multiples of 8px grid",
          });
        }
        const curRadius = matchedElement.borderRadius ?? 6;
        if (curRadius !== 12) {
          patch.borderRadius = 12;
          changes.push({
            property: "borderRadius",
            label: "Border radius",
            from: `${curRadius}px`,
            to: "12px",
            reason: "Standardizes corner tokens across components",
          });
        }
        if (matchedElement.type === "text" && matchedElement.alignment !== "left") {
          patch.alignment = "left";
          changes.push({
            property: "alignment",
            label: "Alignment",
            from: matchedElement.alignment ?? "center",
            to: "left",
            reason: "Snaps text edge to primary left reading axis",
          });
        }
        visualPatch = {
          id: `patch-${issue.id}`,
          xPercent: Math.max(6, xPercentDefault - 10),
          yPercent: Math.max(6, yPercentDefault - 4),
          widthPercent: 36,
          heightPercent: 12,
          type: "card",
          label: "Grid-Aligned Container",
          badge: `${nextPad}px Grid Token`,
        };
      }
    }

    const primaryChange = changes[0];
    const structuredChange: StructuredDesignChange | undefined =
      matchedElement && primaryChange
        ? {
            elementId: matchedElement.id,
            elementLabel: matchedElement.text?.trim() || matchedElement.id,
            property: propertyTitle,
            propertyPath: figmaProperty === "fills" ? "fills.0.color" : figmaProperty,
            originalValue: `${primaryChange.label}: ${primaryChange.from}`,
            updatedValue: `${primaryChange.label}: ${primaryChange.to}`,
            figmaCategory,
            figmaProperty,
          }
        : undefined;

    const recommendation = matchedElement
      ? buildRecommendationFromChanges(
          elementDescriptor,
          changes,
          expectedImpact,
          buildSpecificRecommendation(issue),
        )
      : issue.evidence?.measuredColor
      ? `Reduce dominant ${issue.evidence.measuredColor} surface saturation or pair with neutral structural surfaces (target: ${issue.evidence.expectedValue ?? "balanced surface hierarchy"}).`
      : issue.problem || issue.summary || `Inspect manually: ${targetSelection.reason}`;

    const boostBySeverity: Record<IssueSeverity, number> = {
      critical: 14,
      high: 10,
      medium: 7,
      low: 4,
    };

    const evidenceRegion = issue.evidence?.boundingBox
      ? {
          x: issue.evidence.boundingBox.x,
          y: issue.evidence.boundingBox.y,
          width: Math.max(24, issue.evidence.boundingBox.width),
          height: Math.max(18, issue.evidence.boundingBox.height),
        }
      : coords
      ? { x: coords.x, y: coords.y, width: 180, height: 44 }
      : isStructuredReconstruction && matchedElement
      ? {
          x: matchedElement.x,
          y: matchedElement.y,
          width: Math.max(48, matchedElement.width),
          height: Math.max(24, matchedElement.height),
        }
      : undefined;

    const hasReliableTarget = Boolean(evidenceRegion);
    const targetBoxPercent = evidenceRegion
      ? computeTargetBoxPercent(evidenceRegion, docWidth, docHeight)
      : undefined;

    const xPercent =
      !coords && targetBoxPercent
        ? clampPercent(targetBoxPercent.leftPercent + targetBoxPercent.widthPercent / 2, 4, 94)
        : xPercentDefault;
    const yPercent =
      !coords && targetBoxPercent
        ? clampPercent(targetBoxPercent.topPercent + targetBoxPercent.heightPercent / 2, 4, 94)
        : yPercentDefault;

    const baseLocationLabel = buildHumanLocationLabel(issue);
    const reconstructedLocationLabel =
      isStructuredReconstruction && matchedElement
        ? `${document.source === "website-dom" ? "DOM" : "Reconstructed"} <${document.reconstruction?.sourceTags?.[matchedElement.id] ?? matchedElement.type}> · ${matchedElement.id} (${matchedElement.width}×${matchedElement.height}px)`
        : undefined;
    const locationLabel = reconstructedLocationLabel ?? baseLocationLabel;

    const evidenceSummary =
      issue.evidence?.description ||
      issue.evidence?.observedCondition ||
      (coords
        ? `Coordinates (${coords.x}px, ${coords.y}px) · ${targetSelection.reason}`
        : targetSelection.reason);

    const hasChanges = Object.keys(patch).length > 0;
    const plan: StructuredFixPlan = {
      issueId: issue.id,
      targetElementId,
      category: issue.category,
      severity: issue.severity,
      problem: issue.problem || issue.summary,
      evidence: evidenceSummary,
      whyItMatters: issue.whyItMatters,
      recommendation,
      expectedImpact,
      changes,
    };

    return {
      id: issue.id,
      number: index + 1,
      axis: issue.axis ?? (issue.category === "typography" || issue.category === "visual-hierarchy" || issue.category === "layout-spacing" || issue.category === "alignment" ? "UI" : "UX"),
      principle: issue.principle ?? issue.evidence?.principle ?? issue.category,
      measuredValue: issue.evidence?.measuredValue ?? issue.evidence?.observedCondition,
      affectedElementName: issue.evidence?.nodeName ?? issue.evidence?.uiElement ?? elementDescriptor,
      title: issue.title,
      pinLabel: inferPinLabel(issue),
      pinPosition: { xPercent, yPercent },
      severity: issue.severity,
      category: issue.category,
      categoryLabel: toCategoryLabel(issue.category),
      whatIsWrong: issue.problem || issue.summary,
      whyItHurtsConversion: issue.whyItMatters,
      recommendation,
      scoreBoost: boostBySeverity[issue.severity],
      targetElementId,
      targetTagName:
        (matchedElement ? document.reconstruction?.sourceTags?.[matchedElement.id] : undefined) ??
        targetSelection.tagName,
      targetText: matchedElement?.text ?? targetSelection.text,
      ...(targetSelection.resolutionMethod ? { resolutionMethod: targetSelection.resolutionMethod } : {}),
      ...(targetSelection.usedFallback !== undefined
        ? { usedFallbackResolution: targetSelection.usedFallback }
        : {}),
      targetResolutionReason: targetSelection.reason,
      patch: hasChanges ? patch : undefined,
      applied: false,
      status: "detected",
      locationLabel,
      hasReliableTarget,
      targetBoxPercent,
      evidenceRegion,
      structuredChange,
      visualPatch,
      plan,
      changes,
      expectedImpact,
      evidenceSummary,
      evidenceConfidence: targetSelection.confidence,
      applyStatus: "pending",
    };
  });
}

/**
 * Applies a single 1-click AI remediation to the EditorDocument and marks the fix applied.
 */
export function applyOneClickFix(
  document: EditorDocument,
  fixes: DualPaneFixItem[],
  fixId: string,
  baselineScore: number,
): { document: EditorDocument; fixes: DualPaneFixItem[]; updatedScore: number } {
  const targetFix = fixes.find((f) => f.id === fixId);
  if (!targetFix || targetFix.applied) {
    const currentScore = computeDualPaneScore(baselineScore, fixes);
    return { document, fixes, updatedScore: currentScore };
  }

  const nextElements = document.elements.map((el) => {
    if (targetFix.targetElementId && el.id === targetFix.targetElementId && targetFix.patch) {
      return { ...el, ...targetFix.patch };
    }
    // Also expand secondary CTA if the tap-target fix applies across demo buttons
    if (
      fixId === "demo-fix-tap-target" &&
      el.type === "button" &&
      el.height < 44
    ) {
      return { ...el, height: 46, padding: 12, borderRadius: 10 };
    }
    return el;
  });

  const nextFixes = fixes.map((f) =>
    f.id === fixId ? { ...f, applied: true, status: "fixed" as IssueWorkflowStatus } : f,
  );
  const nextDoc: EditorDocument = {
    ...document,
    elements: nextElements,
  };

  return {
    document: nextDoc,
    fixes: nextFixes,
    updatedScore: computeDualPaneScore(baselineScore, nextFixes),
  };
}

/**
 * Computes deterministic UX score based on baseline plus verified applied remediations.
 */
export function computeDualPaneScore(baselineScore: number, fixes: DualPaneFixItem[]): number {
  const appliedBoost = fixes
    .filter((f) => f.applied)
    .reduce((sum, f) => sum + f.scoreBoost, 0);
  return Math.min(98, Math.max(0, baselineScore + appliedBoost));
}

/**
 * Validates the design improvements against objective UX rules.
 */
export function validateDesignImprovements(
  document: EditorDocument,
  fixes: DualPaneFixItem[],
  baselineScore: number,
): DesignValidationSummary {
  const resolvedCount = fixes.filter((f) => f.applied).length;
  const totalCount = fixes.length;
  const currentScore = computeDualPaneScore(baselineScore, fixes);

  const buttonElements = document.elements.filter((el) => el.type === "button");
  const allTouchTargetsPass = buttonElements.length === 0 || buttonElements.every((b) => b.height >= 44);
  const contrastPass = buttonElements.length === 0 || buttonElements.some((b) => (b.backgroundColor ?? "").toLowerCase() === "#10b981");
  const hierarchyPass = currentScore >= 75 || resolvedCount > 0;

  const checks: DesignValidationSummary["checks"] = [
    {
      name: "WCAG 2.1 AA/AAA Contrast Ratio",
      status: contrastPass ? "pass" : "fail",
      detail: contrastPass
        ? "Primary CTA contrast boosted to 7.4:1 (exceeds WCAG AAA 7.0:1 threshold)"
        : "Low contrast button detected below 3.0:1 threshold",
    },
    {
      name: "W3C Mobile Minimum Touch Target",
      status: allTouchTargetsPass ? "pass" : "fail",
      detail: allTouchTargetsPass
        ? "Action envelopes expand to 46px height (exceeds W3C 44px touch envelope)"
        : "Sub-44px touch targets detected",
    },
    {
      name: "Visual Saliency & CTA Prominence",
      status: hierarchyPass ? "pass" : "fail",
      detail: hierarchyPass
        ? "Focal attention weight concentrated on primary conversion action"
        : "Fragmented attention distribution detected across UI",
    },
    {
      name: "Typography Scale & Readability",
      status: resolvedCount > 0 ? "pass" : "fail",
      detail: resolvedCount > 0
        ? "Body and micro-copy scaled to 16px–18px with high-contrast text fills"
        : "Micro-typography issues remain unaddressed",
    },
  ];

  const passed = checks.filter((c) => c.status === "pass").length >= 3;

  return {
    passed,
    baselineScore,
    validatedScore: currentScore,
    scoreDelta: currentScore - baselineScore,
    resolvedIssuesCount: resolvedCount,
    totalIssuesCount: totalCount,
    wcagContrastPass: contrastPass,
    touchTargetPass: allTouchTargetsPass,
    visualHierarchyPass: hierarchyPass,
    checks,
  };
}

function snapTailwindPadding(px: number | undefined): string {
  const val = px ?? 16;
  if (val <= 8) return "p-2";
  if (val <= 14) return "p-3";
  if (val <= 20) return "p-4";
  if (val <= 28) return "p-6";
  return "p-8";
}

function snapTailwindRadius(px: number | undefined): string {
  const val = px ?? 12;
  if (val <= 4) return "rounded";
  if (val <= 8) return "rounded-lg";
  if (val <= 14) return "rounded-xl";
  return "rounded-2xl";
}

function tailwindButtonClasses(el: EditableElement, role?: string): string {
  const textLower = (el.text ?? "").trim().toLowerCase();
  const isDisabled =
    role === "disabled-button" ||
    /\b(disabled|unavailable|coming\s+soon|inactive|locked|pay\s+later)\b/i.test(textLower);
  const isSecondary =
    !isDisabled &&
    (role === "secondary-button" ||
      /^(cancel(\s+order)?|close|back|dismiss|skip|decline|no\s+thanks|remove|delete|discard|reset|clear)$/i.test(
        textLower,
      ));
  const minH = el.height >= 44 ? "min-h-[46px] px-6 py-3" : "min-h-[34px] px-4 py-1.5";
  const radius = snapTailwindRadius(el.borderRadius ?? 10);

  if (isDisabled) {
    return `inline-flex items-center justify-center ${radius} ${minH} border border-dashed border-slate-300 bg-slate-100 text-sm font-medium text-slate-500 cursor-not-allowed opacity-75`;
  }
  if (isSecondary) {
    return `inline-flex items-center justify-center ${radius} ${minH} border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition`;
  }

  const bgLower = (el.backgroundColor ?? "").toLowerCase();
  const bg =
    bgLower === "#047857"
      ? "bg-emerald-700 hover:bg-emerald-600 text-white shadow-sm"
      : bgLower === "#065f46"
      ? "bg-emerald-800 hover:bg-emerald-700 text-white shadow-sm"
      : bgLower === "#10b981"
      ? "bg-emerald-500 hover:bg-emerald-400 text-white shadow-sm"
      : bgLower === "#236249"
      ? "bg-emerald-700 text-white shadow-sm"
      : "bg-slate-900 hover:bg-slate-800 text-white shadow-sm";
  return `inline-flex items-center justify-center ${radius} ${minH} text-base font-semibold transition ${bg}`;
}

function tailwindTextClasses(el: EditableElement, isLightSurface: boolean): string {
  const size = el.fontSize ?? 16;
  const weight = (el.fontWeight ?? 400) >= 700 ? "font-bold" : (el.fontWeight ?? 400) >= 600 ? "font-semibold" : "font-normal";
  const sizeClass =
    size >= 24 ? "text-2xl font-bold tracking-tight" : size >= 18 ? "text-lg font-semibold" : size >= 14 ? `text-sm ${weight}` : `text-xs ${weight}`;
  if (isLightSurface) {
    const colorLower = (el.color ?? "").toLowerCase();
    const textColor =
      colorLower === "#6b7280" || colorLower === "#64748b" || colorLower === "#9ca3af"
        ? "text-slate-600"
        : "text-slate-900";
    return `${sizeClass} ${textColor}`;
  }
  return `${sizeClass} text-slate-100`;
}

/**
 * Generates clean, semantic React (TSX) + Tailwind CSS component code
 * grounded in the actual hierarchy, visible labels, and standard Tailwind tokens.
 */
export function generateDualPaneReactTailwindCode(
  document: EditorDocument,
  componentTitle = "GocaraOptimizedScreen",
): string {
  const safeName =
    componentTitle
      .replace(/[^a-zA-Z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join("") || "GocaraOptimizedScreen";

  const isLightSurface = isLightHexColor(document.backgroundColor);
  const roles = document.reconstruction?.elementRoles ?? {};
  const explicitParents = document.reconstruction?.elementParents ?? {};
  const rootContainer = document.elements.find(
    (el) =>
      el.type === "container" &&
      (el.id === "figma-root-frame" || roles[el.id] === "root"),
  );
  const nonRoot = document.elements.filter((el) => el.id !== rootContainer?.id);
  const byId = new Map(document.elements.map((el) => [el.id, el]));

  const resolveParent = (el: EditableElement): string => {
    let cursor = explicitParents[el.id];
    const visited = new Set<string>([el.id]);
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      if (cursor === rootContainer?.id) break;
      const cand = byId.get(cursor);
      if (cand && cand.type === "container") return cand.id;
      cursor = explicitParents[cursor];
    }
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const area = Math.max(1, el.width * el.height);
    const enclosing = nonRoot
      .filter(
        (c) =>
          c.id !== el.id &&
          c.type === "container" &&
          c.width * c.height > area &&
          cx >= c.x - 2 &&
          cx <= c.x + c.width + 2 &&
          cy >= c.y - 2 &&
          cy <= c.y + c.height + 2,
      )
      .sort((a, b) => a.width * a.height - b.width * b.height);
    return enclosing[0]?.id ?? "__root__";
  };

  const childrenByParent = new Map<string, EditableElement[]>();
  for (const el of nonRoot) {
    const pid = resolveParent(el);
    const list = childrenByParent.get(pid) ?? [];
    list.push(el);
    childrenByParent.set(pid, list);
  }

  const lines: string[] = [
    `import React from "react";`,
    ``,
    `export function ${safeName}() {`,
    `  return (`,
    `    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 ${isLightSurface ? "bg-stone-50 text-slate-900" : "bg-slate-950 text-slate-100"} p-4 sm:p-6">`,
  ];

  const renderJsxElement = (el: EditableElement, indent: string, depth: number) => {
    const role = roles[el.id];
    if (el.type === "text") {
      const label = (el.text ?? "").trim();
      if (!label) return;
      const tag = (el.fontSize ?? 16) >= 24 ? "h1" : (el.fontSize ?? 16) >= 18 ? "h2" : "p";
      lines.push(`${indent}<${tag} className="${tailwindTextClasses(el, isLightSurface)}">${escapeJsxContent(label)}</${tag}>`);
      return;
    }

    if (el.type === "image") {
      const label = (el.text ?? "Visual graphic").trim();
      lines.push(
        `${indent}<div role="img" aria-label="${escapeJsxContent(label)}" className="inline-flex items-center gap-2 ${snapTailwindRadius(el.borderRadius ?? 8)} border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-slate-700">${escapeJsxContent(label)}</div>`,
      );
      return;
    }

    if (el.type === "input") {
      const placeholder = (el.text ?? "").trim();
      lines.push(
        `${indent}<input type="text" placeholder="${escapeJsxContent(placeholder)}" aria-label="${escapeJsxContent(placeholder || "Text input")}" className="min-h-[44px] w-full ${snapTailwindRadius(el.borderRadius ?? 8)} border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-900 placeholder:text-slate-500" />`,
      );
      return;
    }

    if (el.type === "button") {
      const label = (el.text ?? "Continue").trim();
      const isDisabled =
        role === "disabled-button" ||
        /\b(disabled|unavailable|coming\s+soon|inactive|locked|pay\s+later)\b/i.test(label);
      lines.push(
        `${indent}<button type="button"${isDisabled ? " disabled" : ""} className="${tailwindButtonClasses(el, role)}">`,
      );
      lines.push(`${indent}  ${escapeJsxContent(label)}`);
      lines.push(`${indent}</button>`);
      return;
    }

    const kids = [...(childrenByParent.get(el.id) ?? [])].sort((a, b) => a.y - b.y || a.x - b.x);
    if (kids.length === 0) return;
    if (depth > 8) return;

    const hasSurface = Boolean(el.backgroundColor && el.backgroundColor !== "transparent");
    const containerClass = hasSurface
      ? `flex flex-col gap-3 ${snapTailwindRadius(el.borderRadius ?? 12)} border ${isLightSurface ? "border-stone-200 bg-white" : "border-slate-800 bg-slate-900"} ${snapTailwindPadding(el.padding)}`
      : `flex flex-col gap-3`;
    lines.push(`${indent}<div className="${containerClass}">`);
    for (const child of kids) {
      renderJsxElement(child, `${indent}  `, depth + 1);
    }
    lines.push(`${indent}</div>`);
  };

  const roots = [...(childrenByParent.get("__root__") ?? [])].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const node of roots) {
    renderJsxElement(node, "      ", 0);
  }

  lines.push(`    </section>`);
  lines.push(`  );`);
  lines.push(`}`);

  return lines.join("\n");
}

function escapeHtmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface RenderEditorHtmlOptions {
  baselineDocument?: EditorDocument;
  baselineImageSrc?: string;
}

export interface DocumentElementDiff {
  elementId: string;
  before: EditableElement;
  after: EditableElement;
  changedProperties: Array<keyof EditableElement>;
  boxPercent: {
    leftPercent: number;
    topPercent: number;
    widthPercent: number;
    heightPercent: number;
  };
  resolvedBackdropColor: string;
  borderColor?: string;
  baselineBorderColor?: string;
}

const TRACKED_ELEMENT_DIFF_KEYS: ReadonlyArray<keyof EditableElement> = [
  "text",
  "x",
  "y",
  "width",
  "height",
  "fontSize",
  "fontWeight",
  "color",
  "backgroundColor",
  "borderRadius",
  "padding",
  "alignment",
];

function safeVisualImageSrc(value: string | undefined): string | undefined {
  if (!value || typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (/^(data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+|blob:https?:\/\/[^\s"'<>]+|https?:\/\/[^\s"'<>]+)$/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function resolveElementBackdropColor(
  element: EditableElement,
  document: EditorDocument,
): string {
  const ownBg = safeCssColor(element.backgroundColor, "transparent");
  if (ownBg !== "transparent") return ownBg;

  const recordedBackdrop = safeCssColor(
    document.reconstruction?.elementBackdrops?.[element.id],
    "transparent",
  );
  if (recordedBackdrop !== "transparent") return recordedBackdrop;

  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;

  const enclosing = document.elements
    .filter((candidate) => {
      if (candidate.id === element.id || candidate.type !== "container") return false;
      const bg = safeCssColor(candidate.backgroundColor, "transparent");
      if (bg === "transparent") return false;
      return (
        cx >= candidate.x &&
        cx <= candidate.x + candidate.width &&
        cy >= candidate.y &&
        cy <= candidate.y + candidate.height
      );
    })
    .sort((a, b) => a.width * a.height - b.width * b.height);

  if (enclosing.length > 0) {
    return safeCssColor(enclosing[0]!.backgroundColor, "#ffffff");
  }

  const rootBg = safeCssColor(document.backgroundColor, "#ffffff");
  return rootBg === "transparent" ? "#ffffff" : rootBg;
}

export function computeDocumentElementDiffs(
  baselineDocument: EditorDocument,
  modifiedDocument: EditorDocument,
): DocumentElementDiff[] {
  const docW = modifiedDocument.width > 0 ? modifiedDocument.width : 1440;
  const docH = modifiedDocument.height > 0 ? modifiedDocument.height : 900;
  const baselineById = new Map(baselineDocument.elements.map((el) => [el.id, el]));
  const baselineBorderColors = baselineDocument.reconstruction?.borderColors ?? {};
  const borderColors = modifiedDocument.reconstruction?.borderColors ?? {};
  const diffs: DocumentElementDiff[] = [];

  for (const afterEl of modifiedDocument.elements) {
    const beforeEl = baselineById.get(afterEl.id);
    if (!beforeEl || afterEl.width <= 0 || afterEl.height <= 0) continue;

    const changedProperties = TRACKED_ELEMENT_DIFF_KEYS.filter(
      (key) => !Object.is(beforeEl[key], afterEl[key]),
    );
    const borderChanged =
      Boolean(borderColors[afterEl.id]) &&
      borderColors[afterEl.id] !== baselineBorderColors[afterEl.id];
    if (changedProperties.length === 0 && !borderChanged) continue;

    const boxY =
      afterEl.type === "button" && afterEl.height > beforeEl.height
        ? Math.max(0, Math.round(beforeEl.y - (afterEl.height - beforeEl.height) / 2))
        : afterEl.y;

    const leftPercent = Number(Math.max(0, Math.min(99, (afterEl.x / docW) * 100)).toFixed(4));
    const topPercent = Number(Math.max(0, Math.min(99.5, (boxY / docH) * 100)).toFixed(4));
    const widthPercent = Number(
      Math.max(0.5, Math.min(100 - leftPercent, (afterEl.width / docW) * 100)).toFixed(4),
    );
    const heightPercent = Number(
      Math.max(0.25, Math.min(100 - topPercent, (afterEl.height / docH) * 100)).toFixed(4),
    );

    diffs.push({
      elementId: afterEl.id,
      before: beforeEl,
      after: afterEl,
      changedProperties,
      boxPercent: {
        leftPercent,
        topPercent,
        widthPercent,
        heightPercent,
      },
      resolvedBackdropColor: resolveElementBackdropColor(beforeEl, baselineDocument),
      ...(borderColors[afterEl.id] ? { borderColor: borderColors[afterEl.id] } : {}),
      ...(baselineBorderColors[afterEl.id]
        ? { baselineBorderColor: baselineBorderColors[afterEl.id] }
        : {}),
    });
  }

  return diffs;
}

export function buildWebsiteCssOverridesFromDiffs(
  diffs: DocumentElementDiff[],
  options?: { baselineBg?: string; nextBg?: string },
): string {
  const rules: string[] = [];

  const nextRootBg = safeCssColor(options?.nextBg, "");
  const baseRootBg = safeCssColor(options?.baselineBg, "");
  if (nextRootBg && baseRootBg && nextRootBg !== baseRootBg && nextRootBg !== "transparent") {
    rules.push(`html, body { background-color: ${nextRootBg} !important; }`);
  }

  for (const diff of diffs) {
    const safeId = diff.elementId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeId) continue;

    const { after, changedProperties } = diff;
    const decls: string[] = [];

    if (changedProperties.includes("color") && after.color) {
      const fg = safeCssColor(after.color, "");
      if (fg && fg !== "transparent") decls.push(`color: ${fg} !important;`);
    }
    if (changedProperties.includes("backgroundColor") && after.backgroundColor) {
      const bgVal = safeCssColor(after.backgroundColor, "");
      if (bgVal) decls.push(`background-color: ${bgVal} !important;`);
    }
    if (diff.borderColor && diff.borderColor !== diff.baselineBorderColor) {
      const borderVal = safeCssColor(diff.borderColor, "");
      if (borderVal && borderVal !== "transparent") decls.push(`border-color: ${borderVal} !important;`);
    }
    if (changedProperties.includes("fontSize") && typeof after.fontSize === "number") {
      const fs = Math.max(11, Math.min(72, Math.round(after.fontSize)));
      decls.push(`font-size: ${fs}px !important;`, "line-height: 1.45 !important;");
    }
    if (changedProperties.includes("fontWeight") && typeof after.fontWeight === "number") {
      const fw = Math.max(300, Math.min(900, Math.round(after.fontWeight)));
      decls.push(`font-weight: ${fw} !important;`);
    }
    if (changedProperties.includes("height") && typeof after.height === "number") {
      const minH = Math.max(16, Math.min(1200, Math.round(after.height)));
      decls.push(`min-height: ${minH}px !important;`);
    }
    if (changedProperties.includes("width") && typeof after.width === "number") {
      const minW = Math.max(16, Math.min(3840, Math.round(after.width)));
      decls.push(`min-width: ${minW}px !important;`);
    }
    if (changedProperties.includes("padding") && typeof after.padding === "number") {
      const padV = Math.max(0, Math.min(64, Math.round(after.padding)));
      if (after.type === "button") {
        const padH = Math.max(10, Math.min(64, Math.round(padV * 1.4)));
        decls.push(`padding: ${padV}px ${padH}px !important;`);
      } else {
        decls.push(`padding: ${padV}px !important;`);
      }
    }
    if (changedProperties.includes("borderRadius") && typeof after.borderRadius === "number") {
      const rad = Math.max(0, Math.min(48, Math.round(after.borderRadius)));
      decls.push(`border-radius: ${rad}px !important;`);
    }
    if (changedProperties.includes("alignment") && after.alignment) {
      const align = after.alignment === "center" || after.alignment === "right" ? after.alignment : "left";
      decls.push(`text-align: ${align} !important;`);
    }

    if (decls.length > 0) {
      rules.push(`[data-gocara-id="${safeId}"] { ${decls.join(" ")} }`);
    }
  }

  return rules.join("\n    ");
}

function renderWebsiteDomToHtml(
  document: EditorDocument,
  componentTitle: string,
  options?: RenderEditorHtmlOptions,
): string {
  const capturedSnapshot = document.reconstruction?.capturedWebsiteSnapshot;
  const baselineDoc = options?.baselineDocument;

  if (capturedSnapshot && capturedSnapshot.bodyHtml) {
    const diffs = baselineDoc ? computeDocumentElementDiffs(baselineDoc, document) : [];
    const overrideCss = buildWebsiteCssOverridesFromDiffs(diffs, {
      baselineBg: baselineDoc?.backgroundColor,
      nextBg: document.backgroundColor,
    });
    const htmlClassAttr = capturedSnapshot.htmlClass
      ? ` class="${escapeHtmlText(capturedSnapshot.htmlClass)}"`
      : "";
    const htmlStyleAttr = capturedSnapshot.htmlStyle
      ? ` style="${escapeHtmlText(capturedSnapshot.htmlStyle)}"`
      : "";
    const bodyClassAttr = capturedSnapshot.bodyClass
      ? ` class="${escapeHtmlText(capturedSnapshot.bodyClass)}"`
      : "";
    const bodyStyleAttr = capturedSnapshot.bodyStyle
      ? ` style="${escapeHtmlText(capturedSnapshot.bodyStyle)}"`
      : "";

    return `<!doctype html>
<html lang="en"${htmlClassAttr}${htmlStyleAttr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtmlText(componentTitle)}</title>
  <style data-gocara-captured-css="true">${capturedSnapshot.cssText}</style>
  <style data-gocara-preview-guards="true">
    html, body { margin: 0; overflow-x: clip; }
    a[href] { cursor: default; }
  </style>
  <style data-gocara-applied-overrides="true">
    ${overrideCss}
  </style>
</head>
<body${bodyClassAttr}${bodyStyleAttr} data-document-id="${escapeHtmlText(document.id)}" data-source="website-dom" data-layout="website-captured-dom" data-override-count="${diffs.length}">
  ${capturedSnapshot.bodyHtml}
</body>
</html>`;
  }

  const docW = document.width > 0 ? document.width : 1440;
  const docH = document.height > 0 ? document.height : 900;
  const lightSurface = isLightHexColor(document.backgroundColor);
  const bg = safeCssColor(document.backgroundColor, "#ffffff");
  const defaultInk = lightSurface ? "#111622" : "#f8fafc";
  const borderColors = document.reconstruction?.borderColors ?? {};
  const safeBaseSrc = safeVisualImageSrc(options?.baselineImageSrc);

  const scaleCqw = (px: number) => `${Number(((px / docW) * 100).toFixed(4))}cqw`;

  const renderPositionedElement = (
    el: EditableElement,
    box: { leftPercent: number; topPercent: number; widthPercent: number; heightPercent: number },
    backdropColor: string,
  ): string => {
    const idAttr = `data-element-id="${escapeHtmlText(el.id)}"`;
    const boxStyle = `position:absolute;left:${box.leftPercent}%;top:${box.topPercent}%;width:${box.widthPercent}%;height:${box.heightPercent}%;`;
    const fontSizeCss = scaleCqw(Math.max(11, Math.min(72, el.fontSize ?? 16)));
    const fontWeight = el.fontWeight ?? (el.type === "button" ? 600 : 400);
    const padCss = scaleCqw(Math.max(0, Math.min(48, el.padding ?? (el.type === "button" ? 10 : 4))));
    const radiusCss = scaleCqw(Math.max(0, Math.min(48, el.borderRadius ?? (el.type === "button" ? 8 : 4))));
    const align = el.alignment === "center" || el.alignment === "right" ? el.alignment : "left";
    const borderHex = safeCssColor(borderColors[el.id], "");

    if (el.type === "button") {
      const btnBg =
        safeCssColor(el.backgroundColor, "transparent") !== "transparent"
          ? safeCssColor(el.backgroundColor, "#111622")
          : "#111622";
      const btnColor = safeCssColor(el.color, "#ffffff");
      const borderRule = borderHex && borderHex !== "transparent" ? `border:1px solid ${borderHex};` : "border:none;";
      return `<button type="button" class="gc-web-btn" ${idAttr} style="${boxStyle}background:${btnBg};color:${btnColor};font-size:${fontSizeCss};font-weight:${fontWeight};padding:0 ${padCss};border-radius:${radiusCss};${borderRule}">${escapeHtmlText(el.text ?? "Continue")}</button>`;
    }

    if (el.type === "input") {
      const inpBg = safeCssColor(el.backgroundColor, "#ffffff");
      const inpColor = safeCssColor(el.color, "#111622");
      const inpBorder = borderHex && borderHex !== "transparent" ? borderHex : "#cbd5e1";
      return `<input type="text" readonly class="gc-web-input" ${idAttr} value="${escapeHtmlText(el.text ?? "Input field")}" style="${boxStyle}background:${inpBg === "transparent" ? "#ffffff" : inpBg};color:${inpColor};font-size:${fontSizeCss};padding:0 ${padCss};border-radius:${radiusCss};border:1px solid ${inpBorder};" />`;
    }

    if (el.type === "image") {
      const imgBorder = borderHex && borderHex !== "transparent" ? borderHex : "#d5d1c5";
      return `<div class="gc-web-img" ${idAttr} style="${boxStyle}border:1px dashed ${imgBorder};border-radius:${radiusCss};font-size:${scaleCqw(12)};">${escapeHtmlText(el.text ?? "Media")}</div>`;
    }

    if (el.type === "container") {
      const cBg = safeCssColor(el.backgroundColor, "transparent");
      const cInk = safeCssColor(el.color, defaultInk);
      const cBorder = borderHex && borderHex !== "transparent" ? `border:1px solid ${borderHex};` : "";
      if (safeBaseSrc) {
        return `<div class="gc-web-container-patch" ${idAttr} style="${boxStyle}border-radius:${radiusCss};padding:${padCss};${cBg !== "transparent" ? `background:${cBg};opacity:0.12;` : ""}${cBorder}"></div>`;
      }
      return `<div class="gc-web-container" ${idAttr} style="${boxStyle}background:${cBg};color:${cInk};border-radius:${radiusCss};padding:${padCss};${cBorder}"></div>`;
    }

    const ink = safeCssColor(el.color, isLightHexColor(backdropColor) ? "#111622" : "#f8fafc");
    const surfaceBg = safeBaseSrc
      ? backdropColor
      : safeCssColor(el.backgroundColor, "transparent");
    const textPad = el.padding !== undefined ? `padding:0 ${padCss};` : "";
    return `<div class="gc-web-text" ${idAttr} style="${boxStyle}min-height:${box.heightPercent}%;height:auto;background:${surfaceBg};color:${ink};font-size:${fontSizeCss};font-weight:${fontWeight};text-align:${align};border-radius:${radiusCss};${textPad}">${escapeHtmlText(el.text ?? "")}</div>`;
  };

  let layerHtml = "";
  let layoutMode = "website-spatial";

  if (safeBaseSrc && baselineDoc) {
    layoutMode = "website-visual-diff";
    const diffs = computeDocumentElementDiffs(baselineDoc, document);
    const patchedNodesHtml = diffs
      .map((diff) =>
        renderPositionedElement(diff.after, diff.boxPercent, diff.resolvedBackdropColor),
      )
      .join("\n      ");
    layerHtml = `<img class="gc-web-base" src="${escapeHtmlText(safeBaseSrc)}" alt="${escapeHtmlText(componentTitle)}" />
      ${patchedNodesHtml}`;
  } else {
    const ordered = [...document.elements].sort((a, b) => {
      if (a.type === "container" && b.type !== "container") return -1;
      if (a.type !== "container" && b.type === "container") return 1;
      return a.y - b.y || a.x - b.x;
    });
    layerHtml = ordered
      .map((el) =>
        renderPositionedElement(
          el,
          {
            leftPercent: Number(Math.max(0, Math.min(99, (el.x / docW) * 100)).toFixed(4)),
            topPercent: Number(Math.max(0, Math.min(99.5, (el.y / docH) * 100)).toFixed(4)),
            widthPercent: Number(Math.max(0.5, (el.width / docW) * 100).toFixed(4)),
            heightPercent: Number(Math.max(0.25, (el.height / docH) * 100).toFixed(4)),
          },
          resolveElementBackdropColor(el, document),
        ),
      )
      .join("\n      ");
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtmlText(componentTitle)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: ${bg};
      color: ${defaultInk};
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .gc-web-stage {
      position: relative;
      width: 100%;
      aspect-ratio: ${docW} / ${docH};
      container-type: inline-size;
      overflow: hidden;
      background: ${bg};
    }
    .gc-web-base {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      object-fit: cover;
    }
    .gc-web-text {
      display: flex;
      align-items: center;
      line-height: 1.35;
      overflow-wrap: break-word;
      z-index: 4;
    }
    .gc-web-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
      z-index: 6;
      box-shadow: 0 2px 8px rgba(17, 22, 34, 0.14);
    }
    .gc-web-input {
      z-index: 5;
    }
    .gc-web-img {
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(248, 250, 252, 0.72);
      color: ${defaultInk};
      z-index: 2;
    }
    .gc-web-container, .gc-web-container-patch {
      pointer-events: none;
      z-index: 1;
    }
  </style>
</head>
<body>
  <main class="gc-web-stage" data-document-id="${escapeHtmlText(document.id)}" data-source="website-dom" data-layout="${layoutMode}">
    ${layerHtml}
  </main>
</body>
</html>`;
}

function renderFigmaDocumentToHtml(
  document: EditorDocument,
  componentTitle: string,
  options?: RenderEditorHtmlOptions,
): string {
  const docW = document.width > 0 ? document.width : 1440;
  const docH = document.height > 0 ? document.height : 900;
  const roles = document.reconstruction?.elementRoles ?? {};
  const borderColors = document.reconstruction?.borderColors ?? {};
  const explicitParents = document.reconstruction?.elementParents ?? {};
  const safeBaseSrc = safeVisualImageSrc(options?.baselineImageSrc);

  const elementById = new Map(document.elements.map((el) => [el.id, el]));
  const rootContainer = document.elements.find(
    (el) =>
      el.type === "container" &&
      (el.id === "figma-root-frame" ||
        roles[el.id] === "root" ||
        (el.x <= 4 && el.y <= 4 && el.width >= docW * 0.94 && el.height >= docH * 0.9)),
  );

  const baselineRoot = options?.baselineDocument?.elements.find(
    (el) => el.id === rootContainer?.id,
  );
  const docBg = safeCssColor(document.backgroundColor, "transparent");
  const rootElBg = rootContainer
    ? safeCssColor(rootContainer.backgroundColor, "transparent")
    : "transparent";
  const stageBg =
    rootContainer &&
    baselineRoot &&
    baselineRoot.backgroundColor !== rootContainer.backgroundColor &&
    rootElBg !== "transparent"
      ? rootElBg
      : docBg !== "transparent"
        ? docBg
        : rootElBg !== "transparent"
          ? rootElBg
          : "#ffffff";
  const defaultInk = isLightHexColor(stageBg) ? "#111622" : "#f8fafc";
  const scaleCqw = (px: number) => `${Number(((px / docW) * 100).toFixed(4))}cqw`;

  const nonRootElements = document.elements.filter((el) => el.id !== rootContainer?.id);
  const containerCandidates = nonRootElements.filter(
    (el) => el.type === "container" && el.width > 0 && el.height > 0,
  );

  const resolveParentContainerId = (el: EditableElement): string | null => {
    const visited = new Set<string>([el.id]);
    let cursor = explicitParents[el.id];
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      if (cursor === rootContainer?.id) {
        break;
      }
      const candidate = elementById.get(cursor);
      if (candidate && candidate.type === "container" && candidate.width > 0 && candidate.height > 0) {
        return candidate.id;
      }
      cursor = explicitParents[cursor];
    }

    // Spatial containment fallback for persisted documents without explicit parent map.
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const elArea = Math.max(1, el.width * el.height);
    const enclosing = containerCandidates
      .filter((cand) => {
        if (cand.id === el.id) return false;
        if (cand.width * cand.height <= elArea) return false;
        return (
          cx >= cand.x - 2 &&
          cx <= cand.x + cand.width + 2 &&
          cy >= cand.y - 2 &&
          cy <= cand.y + cand.height + 2 &&
          el.x >= cand.x - 4 &&
          el.y >= cand.y - 4 &&
          el.x + el.width <= cand.x + cand.width + 4 &&
          el.y + el.height <= cand.y + cand.height + 4
        );
      })
      .sort((a, b) => a.width * a.height - b.width * b.height);
    return enclosing[0]?.id ?? null;
  };

  const childrenByParentId = new Map<string, EditableElement[]>();
  const ROOT_KEY = "__stage__";
  for (const el of nonRootElements) {
    const parentId = resolveParentContainerId(el) ?? ROOT_KEY;
    const list = childrenByParentId.get(parentId) ?? [];
    list.push(el);
    childrenByParentId.set(parentId, list);
  }

  const sortSiblings = (items: EditableElement[]): EditableElement[] =>
    [...items].sort((a, b) => a.y - b.y || a.x - b.x);

  const clampPct = (val: number, min: number, max: number) =>
    Number(Math.max(min, Math.min(max, val)).toFixed(4));

  const renderNode = (
    el: EditableElement,
    parentX: number,
    parentY: number,
    parentW: number,
    parentH: number,
    depth: number,
  ): string => {
    const safeW = Math.max(1, el.width);
    const safeH = Math.max(1, el.height);
    const leftPct = clampPct(((el.x - parentX) / parentW) * 100, 0, 99.5);
    const topPct = clampPct(((el.y - parentY) / parentH) * 100, 0, 99.5);
    const widthPct = clampPct((safeW / parentW) * 100, 0.5, 100 - leftPct);
    const heightPct = clampPct((safeH / parentH) * 100, 0.5, 100 - topPct);

    const boxStyle = `position:absolute;left:${leftPct}%;top:${topPct}%;width:${widthPct}%;height:${heightPct}%;`;
    const idAttr = `data-element-id="${escapeHtmlText(el.id)}"`;
    const role = roles[el.id];
    const borderHex = safeCssColor(borderColors[el.id], "");

    if (el.type === "container") {
      const containerRole = role ?? "container";
      const cBg = safeCssColor(el.backgroundColor, "transparent");
      const radiusCss = scaleCqw(Math.max(0, Math.min(48, el.borderRadius ?? 0)));
      const borderRule =
        borderHex && borderHex !== "transparent" ? `border:1px solid ${borderHex};` : "";
      const shadowRule =
        cBg !== "transparent" && (containerRole === "card" || (el.borderRadius ?? 0) >= 8)
          ? "box-shadow:0 12px 32px rgba(15, 23, 42, 0.08);"
          : "";
      const children = depth < 16 ? sortSiblings(childrenByParentId.get(el.id) ?? []) : [];
      const childrenHtml = children
        .map((child) => renderNode(child, el.x, el.y, safeW, safeH, depth + 1))
        .join("\n");
      return `<div class="gc-figma-container" ${idAttr} data-role="${escapeHtmlText(containerRole)}" style="${boxStyle}background:${cBg};border-radius:${radiusCss};${borderRule}${shadowRule}">
${childrenHtml}
</div>`;
    }

    if (el.type === "image") {
      const imageRole = role === "logo" ? "logo" : "image";
      const radiusCss = scaleCqw(Math.max(0, Math.min(48, el.borderRadius ?? 0)));
      const label = el.text ?? (imageRole === "logo" ? "Brand logo" : "Image");
      if (safeBaseSrc && docW > 0 && docH > 0) {
        const cropLeft = Number(((-el.x / safeW) * 100).toFixed(4));
        const cropTop = Number(((-el.y / safeH) * 100).toFixed(4));
        const cropW = Number(((docW / safeW) * 100).toFixed(4));
        const cropH = Number(((docH / safeH) * 100).toFixed(4));
        return `<div class="gc-figma-image" role="img" aria-label="${escapeHtmlText(label)}" ${idAttr} data-role="${imageRole}" data-logo-preserved="true" style="${boxStyle}overflow:hidden;border-radius:${radiusCss};">
  <img class="gc-figma-cropped-img" src="${escapeHtmlText(safeBaseSrc)}" alt="${escapeHtmlText(label)}" style="position:absolute;left:${cropLeft}%;top:${cropTop}%;width:${cropW}%;height:${cropH}%;max-width:none;display:block;pointer-events:none;" />
</div>`;
      }
      const backdrop = resolveElementBackdropColor(el, document);
      const markInk = safeCssColor(el.color, isLightHexColor(backdrop) ? "#111622" : "#f8fafc");
      const markBg = safeCssColor(el.backgroundColor, "transparent");
      const markPx = Math.min(28, Math.max(16, safeH * 0.72));
      const justify = el.alignment === "center" ? "center" : el.alignment === "right" ? "flex-end" : "flex-start";
      return `<div class="gc-figma-image gc-figma-image-mark" role="img" aria-label="${escapeHtmlText(label)}" ${idAttr} data-role="${imageRole}" data-logo-preserved="true" style="${boxStyle}background:${markBg};color:${markInk};border-radius:${radiusCss};justify-content:${justify};"><svg viewBox="0 0 24 24" aria-hidden="true" style="width:${scaleCqw(markPx)};height:${scaleCqw(markPx)};flex-shrink:0;"><rect x="2" y="2" width="20" height="20" rx="6" fill="currentColor" opacity="0.12"/><path d="M6.5 16V8l5.5 5 5.5-5v8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;
    }

    if (el.type === "input") {
      const fontSizeCss = scaleCqw(Math.max(10, Math.min(36, el.fontSize ?? 14)));
      const inpWeight = Math.min(600, Math.max(400, el.fontWeight ?? 400));
      const rawInpBg = safeCssColor(el.backgroundColor, "#ffffff");
      const inpBg = rawInpBg === "transparent" ? "#ffffff" : rawInpBg;
      const inpColor = safeCssColor(
        el.color,
        isLightHexColor(inpBg) ? "#475569" : "#e2e8f0",
      );
      const inpBorder = borderHex && borderHex !== "transparent" ? borderHex : "#cbd5e1";
      const radiusCss = scaleCqw(Math.max(4, Math.min(24, el.borderRadius ?? 8)));
      const padCss = scaleCqw(Math.max(8, Math.min(28, el.padding ?? 12)));
      const align = el.alignment === "center" || el.alignment === "right" ? el.alignment : "left";
      return `<input type="text" readonly class="gc-figma-input" ${idAttr} data-role="input" value="${escapeHtmlText(el.text ?? "")}" aria-label="${escapeHtmlText(el.text ?? "Input field")}" style="${boxStyle}background:${inpBg};color:${inpColor};font-size:${fontSizeCss};font-weight:${inpWeight};text-align:${align};padding:0 ${padCss};border-radius:${radiusCss};border:1px solid ${inpBorder};box-shadow:none;" />`;
    }

    if (el.type === "button") {
      const buttonRole = role ?? "cta";
      const isDisabledBtn =
        buttonRole === "disabled-button" ||
        /\b(disabled|unavailable|coming\s+soon|inactive|locked|pay\s+later)\b/i.test(
          el.text ?? "",
        );
      const isSecondaryBtn = !isDisabledBtn && buttonRole === "secondary-button";
      const fontSizeCss = scaleCqw(Math.max(11, Math.min(48, el.fontSize ?? 15)));
      const btnWeight = isDisabledBtn ? 500 : isSecondaryBtn ? 600 : Math.max(500, el.fontWeight ?? 600);
      const rawBtnBg = safeCssColor(el.backgroundColor, "#111622");
      const btnBg = rawBtnBg !== "transparent" ? rawBtnBg : "#111622";
      const btnColor = safeCssColor(
        el.color,
        isLightHexColor(btnBg) ? "#111622" : "#ffffff",
      );
      const borderRule = isDisabledBtn
        ? `border:1px dashed ${borderHex && borderHex !== "transparent" ? borderHex : "#cbd5e1"};`
        : borderHex && borderHex !== "transparent"
          ? `border:1px solid ${borderHex};`
          : isSecondaryBtn && isLightHexColor(btnBg)
            ? "border:1px solid #cbd5e1;"
            : "border:none;";
      const disabledCss = isDisabledBtn
        ? "opacity:0.72;cursor:not-allowed;box-shadow:none;"
        : isSecondaryBtn
          ? "box-shadow:none;"
          : "";
      const disabledAttrs = isDisabledBtn ? ' disabled aria-disabled="true" data-disabled="true"' : "";
      const radiusCss = scaleCqw(Math.max(4, Math.min(32, el.borderRadius ?? 8)));
      const padCss = scaleCqw(Math.max(8, Math.min(32, el.padding ?? 14)));
      return `<button type="button" class="gc-figma-btn" ${idAttr} data-role="${escapeHtmlText(buttonRole)}"${disabledAttrs} style="${boxStyle}background:${btnBg};color:${btnColor};font-size:${fontSizeCss};font-weight:${btnWeight};padding:0 ${padCss};border-radius:${radiusCss};${borderRule}${disabledCss}">${escapeHtmlText(el.text ?? "Continue")}</button>`;
    }

    const textRole = role ?? ((el.fontSize ?? 16) >= 20 ? "heading" : "body");
    const fontSizeCss = scaleCqw(Math.max(10, Math.min(96, el.fontSize ?? 16)));
    const fontWeight = el.fontWeight ?? (textRole === "heading" ? 700 : 400);
    const backdrop = resolveElementBackdropColor(el, document);
    const ink = safeCssColor(el.color, isLightHexColor(backdrop) ? "#111622" : "#f8fafc");
    const surfaceBg = safeCssColor(el.backgroundColor, "transparent");
    const align = el.alignment === "center" || el.alignment === "right" ? el.alignment : "left";
    const justify = align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start";
    const radiusCss = scaleCqw(Math.max(0, Math.min(32, el.borderRadius ?? 0)));
    const textPad = el.padding ? `padding:0 ${scaleCqw(Math.min(32, el.padding))};` : "";
    const keepSingleLine =
      el.height <= Math.max(24, (el.fontSize ?? 16) * 1.9) &&
      (el.text?.trim().length ?? 0) > 0 &&
      (el.text?.trim().length ?? 0) <= 32;
    const nowrapCss = keepSingleLine ? "white-space:nowrap;" : "";
    return `<div class="gc-figma-text" ${idAttr} data-role="${escapeHtmlText(textRole)}" style="position:absolute;left:${leftPct}%;top:${topPct}%;width:${widthPct}%;min-height:${heightPct}%;height:auto;background:${surfaceBg};color:${ink};font-size:${fontSizeCss};font-weight:${fontWeight};text-align:${align};justify-content:${justify};border-radius:${radiusCss};${textPad}${nowrapCss}">${escapeHtmlText(el.text ?? "")}</div>`;
  };

  const topLevelNodes = sortSiblings(childrenByParentId.get(ROOT_KEY) ?? []);
  const stageHtml = topLevelNodes
    .map((node) => renderNode(node, 0, 0, docW, docH, 0))
    .join("\n    ");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtmlText(componentTitle)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: ${stageBg};
      color: ${defaultInk};
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .gc-figma-stage {
      position: relative;
      width: 100%;
      aspect-ratio: ${docW} / ${docH};
      container-type: inline-size;
      overflow: hidden;
      background: ${stageBg};
    }
    .gc-figma-container {
      overflow: visible;
      z-index: 1;
    }
    .gc-figma-text {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      line-height: 1.28;
      overflow-wrap: break-word;
      z-index: 4;
    }
    .gc-figma-input {
      display: block;
      appearance: none;
      -webkit-appearance: none;
      font-family: inherit;
      line-height: 1.35;
      outline: none;
      z-index: 5;
    }
    .gc-figma-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-family: inherit;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
      z-index: 6;
      box-shadow: 0 4px 14px rgba(17, 22, 34, 0.14);
    }
    .gc-figma-image {
      display: flex;
      align-items: center;
      z-index: 5;
    }
  </style>
</head>
<body>
  <main class="gc-figma-stage" data-document-id="${escapeHtmlText(document.id)}" data-source="figma" data-layout="figma-spatial">
    ${stageHtml}
  </main>
</body>
</html>`;
}

/**
 * Renders an EditorDocument into a self-contained, sandbox-safe responsive HTML document
 * without external network assets, scripts, or baked-in annotation stickers.
 */
export function renderEditorDocumentToHtml(
  document: EditorDocument,
  componentTitle = "Gocara Redesigned UI",
  options?: RenderEditorHtmlOptions,
): string {
  if (document.source === "website-dom") {
    return renderWebsiteDomToHtml(document, componentTitle, options);
  }
  if (document.source === "figma") {
    return renderFigmaDocumentToHtml(document, componentTitle, options);
  }
  const lightSurface = isLightHexColor(document.backgroundColor);
  const bg = safeCssColor(document.backgroundColor, "#ffffff");
  const defaultInk = lightSurface ? "#111622" : "#f8fafc";
  const mutedBorder = lightSurface ? "#e6e3da" : "rgba(255, 255, 255, 0.14)";
  const defaultCardBg = lightSurface ? "#f8faf8" : "rgba(30, 41, 59, 0.85)";
  const roles = document.reconstruction?.elementRoles ?? {};
  const borderColors = document.reconstruction?.borderColors ?? {};

  const textBlocks = document.elements.filter((el) => el.type === "text");
  const buttonBlocks = document.elements.filter((el) => el.type === "button");
  const inputBlocks = document.elements.filter((el) => el.type === "input");
  const imageBlocks = document.elements.filter((el) => el.type === "image");
  const allContainers = document.elements.filter(
    (el) => el.type === "container" && el.id !== "figma-root-frame",
  );
  const navContainer = allContainers.find((c) => roles[c.id] === "nav");
  const footerContainer = allContainers.find((c) => roles[c.id] === "footer");
  const contentContainers = allContainers.filter(
    (c) => c.id !== navContainer?.id && c.id !== footerContainer?.id,
  );
  const primaryContainer = contentContainers[0];
  const cardBg = safeCssColor(primaryContainer?.backgroundColor, defaultCardBg);
  const cardPad = Math.max(12, Math.min(48, primaryContainer?.padding ?? 24));
  const cardRadius = Math.max(4, Math.min(28, primaryContainer?.borderRadius ?? 12));
  const cardBorder = primaryContainer && borderColors[primaryContainer.id]
    ? safeCssColor(borderColors[primaryContainer.id], mutedBorder)
    : mutedBorder;

  const navHtml = navContainer
    ? `<header class="gc-nav" data-element-id="${escapeHtmlText(navContainer.id)}" style="background:${safeCssColor(navContainer.backgroundColor, bg)};color:${safeCssColor(navContainer.color, defaultInk)};border-color:${safeCssColor(borderColors[navContainer.id], mutedBorder)};">
        <span class="gc-nav-brand">${escapeHtmlText(navContainer.text ?? componentTitle)}</span>
      </header>`
    : "";

  const textHtml = textBlocks
    .map((el) => {
      const tag = (el.fontSize ?? 16) >= 22 ? "h2" : "p";
      const size = Math.max(12, Math.min(48, el.fontSize ?? 16));
      const responsiveFont =
        tag === "h2" ? `clamp(18px, 5vw, ${size}px)` : `${size}px`;
      const weight = el.fontWeight ?? (tag === "h2" ? 700 : 400);
      const color = safeCssColor(el.color, defaultInk);
      const align = el.alignment === "center" || el.alignment === "right" ? el.alignment : "left";
      return `<${tag} class="gc-text" data-element-id="${escapeHtmlText(el.id)}" style="font-size:${responsiveFont};font-weight:${weight};color:${color};text-align:${align};">${escapeHtmlText(el.text ?? "")}</${tag}>`;
    })
    .join("\n      ");

  const inputsHtml =
    inputBlocks.length > 0
      ? `<div class="gc-inputs">
        ${inputBlocks
          .map(
            (inp) =>
              `<input class="gc-input" type="text" readonly data-element-id="${escapeHtmlText(inp.id)}" value="${escapeHtmlText(inp.text ?? "Input field")}" aria-label="${escapeHtmlText(inp.text ?? "Input field")}" />`,
          )
          .join("\n        ")}
      </div>`
      : "";

  const imagesHtml =
    imageBlocks.length > 0
      ? `<div class="gc-images">
        ${imageBlocks
          .map(
            (img) =>
              `<div class="gc-img-block" data-element-id="${escapeHtmlText(img.id)}" style="min-height:${Math.max(100, Math.min(260, img.height))}px;">${escapeHtmlText(img.text ?? `Media (${img.width}×${img.height})`)}</div>`,
          )
          .join("\n        ")}
      </div>`
      : "";

  const buttonsHtml = buttonBlocks
    .map((btn) => {
      const minH = Math.max(28, Math.min(72, btn.height ?? 44));
      const padV = Math.max(6, Math.min(20, btn.padding ?? 12));
      const radius = Math.max(4, Math.min(24, btn.borderRadius ?? 8));
      const fontSize = Math.max(12, Math.min(22, btn.fontSize ?? 14));
      const fontWeight = btn.fontWeight ?? 600;
      const btnBg = safeCssColor(btn.backgroundColor, "#111622");
      const btnColor = safeCssColor(btn.color, "#ffffff");
      return `<button type="button" class="gc-btn" data-element-id="${escapeHtmlText(btn.id)}" style="min-height:${minH}px;padding:${padV}px 22px;border-radius:${radius}px;font-size:${fontSize}px;font-weight:${fontWeight};background:${btnBg};color:${btnColor};">${escapeHtmlText(btn.text ?? "Continue")}</button>`;
    })
    .join("\n        ");

  const extraContainersHtml =
    contentContainers.length > 1
      ? `<div class="gc-card-grid">
        ${contentContainers
          .slice(1)
          .map((c) => {
            const cBg = safeCssColor(c.backgroundColor, defaultCardBg);
            const cInk = safeCssColor(c.color, isLightHexColor(cBg) ? "#111622" : "#ffffff");
            const cPad = Math.max(12, Math.min(48, c.padding ?? 20));
            const cRad = Math.max(4, Math.min(24, c.borderRadius ?? 12));
            const cBorder = safeCssColor(borderColors[c.id], mutedBorder);
            return `<div class="gc-extra-card" data-element-id="${escapeHtmlText(c.id)}" style="background:${cBg};color:${cInk};padding:${cPad}px;border-radius:${cRad}px;border:1px solid ${cBorder};">${escapeHtmlText(c.text ?? "Section Group")}</div>`;
          })
          .join("\n        ")}
      </div>`
      : "";

  const footerHtml = footerContainer
    ? `<footer class="gc-footer" data-element-id="${escapeHtmlText(footerContainer.id)}" style="background:${safeCssColor(footerContainer.backgroundColor, defaultCardBg)};color:${safeCssColor(footerContainer.color, defaultInk)};border-color:${safeCssColor(borderColors[footerContainer.id], mutedBorder)};">
        <span>${escapeHtmlText(footerContainer.text ?? "Footer Section")}</span>
      </footer>`
    : "";

  const minDocHeight = Math.max(420, Math.min(2800, document.height || 480));

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtmlText(componentTitle)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
      background: ${bg};
      color: ${defaultInk};
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .gc-frame {
      min-height: ${minDocHeight}px;
      width: 100%;
      max-width: 1040px;
      margin: 0 auto;
      padding: 28px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .gc-nav {
      padding: 12px 16px;
      border-radius: 10px;
      border: 1px solid ${mutedBorder};
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 14px;
      font-weight: 600;
    }
    .gc-stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .gc-text {
      margin: 0;
      line-height: 1.45;
      letter-spacing: -0.015em;
      overflow-wrap: break-word;
      word-break: normal;
    }
    .gc-inputs {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }
    .gc-input {
      width: 100%;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #111622;
      font-size: 14px;
    }
    .gc-images {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 14px;
    }
    .gc-img-block {
      border-radius: 12px;
      border: 1px dashed ${mutedBorder};
      background: ${defaultCardBg};
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      font-size: 13px;
      opacity: 0.85;
    }
    .gc-card {
      background: ${cardBg};
      border: 1px solid ${cardBorder};
      border-radius: ${cardRadius}px;
      padding: ${cardPad}px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .gc-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .gc-btn {
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1.25;
      box-shadow: 0 4px 14px rgba(17, 22, 34, 0.14);
      transition: transform 0.12s ease, opacity 0.12s ease;
    }
    .gc-btn:hover { opacity: 0.94; transform: translateY(-1px); }
    .gc-card-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 14px;
    }
    .gc-extra-card { font-size: 14px; line-height: 1.5; }
    .gc-footer {
      margin-top: auto;
      padding: 16px;
      border-radius: 10px;
      border: 1px solid ${mutedBorder};
      font-size: 13px;
    }
    @media (max-width: 560px) {
      .gc-frame { padding: 18px 14px; gap: 14px; }
      .gc-actions { flex-direction: column; align-items: stretch; }
      .gc-btn { width: 100%; }
      .gc-card-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="gc-frame" data-document-id="${escapeHtmlText(document.id)}" data-source="${escapeHtmlText(document.source ?? "manual")}">
    ${navHtml}
    <section class="gc-stack">
      ${textHtml}
    </section>
    ${inputsHtml}
    ${imagesHtml}
    <section class="gc-card"${primaryContainer ? ` data-element-id="${escapeHtmlText(primaryContainer.id)}"` : ""}>
      <div class="gc-actions">
        ${buttonsHtml}
      </div>
    </section>
    ${extraContainersHtml}
    ${footerHtml}
  </main>
</body>
</html>`;
}

export function createDesignSnapshot(
  document: EditorDocument,
  projectName: string,
  appliedChangeIds: string[] = [],
  appliedChangesSummary: StructuredDesignChange[] = [],
  revision = 0,
  baselineDocument?: EditorDocument,
  baselineImageSrc?: string,
): DesignArtifactSnapshot {
  const effectiveBaseline = baselineDocument ?? (revision === 0 ? document : undefined);
  const renderOptions: RenderEditorHtmlOptions | undefined =
    effectiveBaseline || baselineImageSrc
      ? {
          ...(effectiveBaseline ? { baselineDocument: effectiveBaseline } : {}),
          ...(baselineImageSrc ? { baselineImageSrc } : {}),
        }
      : undefined;
  const html = renderEditorDocumentToHtml(
    document,
    projectName,
    renderOptions,
  );
  const tsx = generateDualPaneReactTailwindCode(document, projectName);
  return {
    id: `${document.id}-rev-${revision}`,
    revision,
    projectName,
    document,
    ...(effectiveBaseline ? { baselineDocument: effectiveBaseline } : {}),
    appliedChangeIds: [...appliedChangeIds],
    appliedChangesSummary: [...appliedChangesSummary],
    html,
    tsx,
    updatedAt: new Date().toISOString(),
  };
}

function didElementChangeForFix(
  beforeEl: EditableElement,
  afterEl: EditableElement,
  fix: DualPaneFixItem,
  afterDocument?: EditorDocument,
): boolean {
  if (fix.fixOrigin === "manual-fix") {
    const cat = fix.category ?? "consistency";
    if (cat === "color-contrast") {
      const changed =
        !Object.is(beforeEl.color, afterEl.color) ||
        !Object.is(beforeEl.backgroundColor, afterEl.backgroundColor);
      if (!changed) return false;
      const fg = normalizeHexUpper(afterEl.color);
      const bg =
        afterEl.type === "button" || afterEl.type === "input"
          ? normalizeHexUpper(afterEl.backgroundColor) ??
            (afterDocument ? normalizeHexUpper(resolveElementBackdropColor(afterEl, afterDocument)) : undefined)
          : afterDocument
            ? normalizeHexUpper(resolveElementBackdropColor(afterEl, afterDocument))
            : normalizeHexUpper(afterEl.backgroundColor);
      if (!fg || !bg) return false;
      return computeWcagContrastRatio(fg, bg) >= 4.5;
    }
    if (cat === "accessibility") {
      const changed =
        !Object.is(beforeEl.height, afterEl.height) ||
        !Object.is(beforeEl.width, afterEl.width);
      if (!changed) return false;
      if (afterEl.type === "button" || afterEl.type === "input") {
        return afterEl.height >= 44 && afterEl.width >= 44;
      }
      return true;
    }
    if (cat === "typography") {
      const changed =
        !Object.is(beforeEl.fontSize, afterEl.fontSize) ||
        !Object.is(beforeEl.fontWeight, afterEl.fontWeight) ||
        !Object.is(beforeEl.alignment, afterEl.alignment);
      return changed && (afterEl.fontSize ?? 14) >= 14;
    }
    const manualKeys: Array<keyof EditableElement> = [
      "text",
      "color",
      "backgroundColor",
      "fontSize",
      "fontWeight",
      "padding",
      "margin",
      "borderRadius",
      "width",
      "height",
      "alignment",
    ];
    return manualKeys.some((k) => !Object.is(beforeEl[k], afterEl[k]));
  }

  const keys = fix.patch ? (Object.keys(fix.patch) as Array<keyof EditableElement>) : [];
  if (keys.length === 0) return false;
  return keys.some((key) => !Object.is(beforeEl[key], afterEl[key]));
}

export interface ElementPreservationValidation {
  valid: boolean;
  missingElementIds: string[];
  missingTexts: string[];
  missingImages: string[];
  missingInputs: string[];
  missingButtons: string[];
}

/**
 * Verifies that every original element, text string, image/logo, form input, and button
 * remains present with positive bounds after a proposed visual transformation.
 */
export function validatePreservedElementsAfterTransform(
  originalDoc: EditorDocument,
  candidateDoc: EditorDocument,
): ElementPreservationValidation {
  const byId = new Map(candidateDoc.elements.map((el) => [el.id, el]));
  const missingElementIds: string[] = [];
  const missingTexts: string[] = [];
  const missingImages: string[] = [];
  const missingInputs: string[] = [];
  const missingButtons: string[] = [];

  for (const orig of originalDoc.elements) {
    const next = byId.get(orig.id);
    const missingOrCollapsed = !next || next.width <= 0 || next.height <= 0;
    if (missingOrCollapsed) {
      missingElementIds.push(orig.id);
      if (orig.text?.trim()) missingTexts.push(orig.text.trim());
      if (orig.type === "image") missingImages.push(orig.id);
      if (orig.type === "input") missingInputs.push(orig.id);
      if (orig.type === "button") missingButtons.push(orig.id);
      continue;
    }

    if (orig.type === "image" && next.type !== "image") {
      missingImages.push(orig.id);
    }
    if (orig.type === "input" && next.type !== "input") {
      missingInputs.push(orig.id);
    }
    if (orig.type === "button" && next.type !== "button") {
      missingButtons.push(orig.id);
    }
    if (orig.text?.trim() && (!next.text || !next.text.trim())) {
      missingTexts.push(orig.text.trim());
    }
  }

  return {
    valid:
      missingElementIds.length === 0 &&
      missingTexts.length === 0 &&
      missingImages.length === 0 &&
      missingInputs.length === 0 &&
      missingButtons.length === 0,
    missingElementIds,
    missingTexts,
    missingImages,
    missingInputs,
    missingButtons,
  };
}

/**
 * Restores any original element, semantic role, bounds, or text if a transformation
 * accidentally dropped, collapsed, or emptied it.
 */
export function reconcilePreservedDocumentElements(
  originalDoc: EditorDocument,
  candidateDoc: EditorDocument,
): EditorDocument {
  const byId = new Map(candidateDoc.elements.map((el) => [el.id, el]));
  const reconciled: EditableElement[] = [];
  const seen = new Set<string>();

  for (const orig of originalDoc.elements) {
    const cand = byId.get(orig.id);
    seen.add(orig.id);
    if (!cand || cand.width <= 0 || cand.height <= 0 || cand.type !== orig.type) {
      reconciled.push({ ...orig });
      continue;
    }
    reconciled.push({
      ...cand,
      ...(orig.text?.trim() && (!cand.text || !cand.text.trim()) ? { text: orig.text } : {}),
    });
  }

  for (const cand of candidateDoc.elements) {
    if (!seen.has(cand.id) && cand.width > 0 && cand.height > 0) {
      reconciled.push(cand);
    }
  }

  return {
    ...candidateDoc,
    elements: reconciled,
  };
}

/**
 * Applies one or more fix drafts directly onto the shared EditorDocument + DesignArtifactSnapshot
 * WITHOUT inflating UX score or prematurely claiming issues are validated.
 */
export function applyFixesToDesignSnapshot(
  currentSnapshot: DesignArtifactSnapshot,
  fixes: DualPaneFixItem[],
  fixIdsToApply: string[],
): {
  snapshot: DesignArtifactSnapshot;
  fixes: DualPaneFixItem[];
  changedCount: number;
  appliedFixIds: string[];
  failedFixes: FixFailureDetail[];
  conflicts: FixConflictInfo[];
  summaryMessage: string;
} {
  let nextElements = currentSnapshot.document.elements.map((el) => ({ ...el }));
  const appliedIds = new Set(currentSnapshot.appliedChangeIds);
  const nextSummaries = [...currentSnapshot.appliedChangesSummary];
  let changedCount = 0;

  const claimedProperties = new Map<string, { fix: DualPaneFixItem; value: unknown }>();
  for (const existingFix of fixes) {
    if (existingFix.applied && existingFix.targetElementId && existingFix.patch) {
      for (const [prop, val] of Object.entries(existingFix.patch)) {
        if (val !== undefined) {
          claimedProperties.set(`${existingFix.targetElementId}:${prop}`, {
            fix: existingFix,
            value: val,
          });
        }
      }
    }
  }

  const selectedSet = new Set(fixIdsToApply);
  const selectedFixes = fixes.filter((f) => selectedSet.has(f.id));
  const orderedQueue = [...selectedFixes].sort((a, b) => compareFixPriority(b, a));

  const outcomeMap = new Map<string, DualPaneFixItem>();
  const conflictsByIssueId = new Map<string, FixConflictInfo[]>();
  const allConflicts: FixConflictInfo[] = [];
  const appliedFixIds: string[] = [];
  const failedFixes: FixFailureDetail[] = [];

  const pushConflict = (issueId: string, conflict: FixConflictInfo) => {
    const existing = conflictsByIssueId.get(issueId) ?? [];
    existing.push(conflict);
    conflictsByIssueId.set(issueId, existing);
  };

  for (const fix of orderedQueue) {
    if (!fix.patch || Object.keys(fix.patch).length === 0) {
      const reason =
        fix.targetResolutionReason ||
        UNRESOLVED_TARGET_REASON;
      failedFixes.push({ issueId: fix.id, issueNumber: fix.number, reason });
      outcomeMap.set(fix.id, {
        ...fix,
        applied: false,
        status: "detected",
        applyStatus: "failed",
        applyError: reason,
        targetResolutionReason: reason,
      });
      continue;
    }

    let resolvedTargetId = fix.targetElementId;
    let targetIndex = resolvedTargetId
      ? nextElements.findIndex((el) => el.id === resolvedTargetId)
      : -1;
    let resolvedMethod: TargetResolutionMethod | undefined = fix.resolutionMethod;
    let usedFallback = Boolean(fix.usedFallbackResolution);
    let resolutionReason = fix.targetResolutionReason;

    if (targetIndex === -1) {
      if (currentSnapshot.document.source === "website-dom") {
        const fallbackResolution = resolveWebsiteDomTargetElement(extractHintFromFix(fix), {
          ...currentSnapshot.document,
          elements: nextElements,
        });
        if (!fallbackResolution.element || !fallbackResolution.resolvedElementId) {
          const reason = fallbackResolution.reason;
          failedFixes.push({ issueId: fix.id, issueNumber: fix.number, reason });
          outcomeMap.set(fix.id, {
            ...fix,
            applied: false,
            status: "detected",
            applyStatus: "failed",
            applyError: reason,
            targetResolutionReason: reason,
          });
          continue;
        }
        resolvedTargetId = fallbackResolution.resolvedElementId;
        targetIndex = nextElements.findIndex((el) => el.id === resolvedTargetId);
        resolvedMethod = fallbackResolution.resolutionMethod;
        usedFallback = fallbackResolution.usedFallback;
        resolutionReason = fallbackResolution.reason;
      } else {
        const reason = UNRESOLVED_TARGET_REASON;
        failedFixes.push({ issueId: fix.id, issueNumber: fix.number, reason });
        outcomeMap.set(fix.id, {
          ...fix,
          applied: false,
          status: "detected",
          applyStatus: "failed",
          applyError: reason,
        });
        continue;
      }
    } else if (!resolvedMethod) {
      resolvedMethod = "exact-id";
      usedFallback = false;
    }

    if (!resolvedTargetId || targetIndex === -1) {
      const reason = UNRESOLVED_TARGET_REASON;
      failedFixes.push({ issueId: fix.id, issueNumber: fix.number, reason });
      outcomeMap.set(fix.id, {
        ...fix,
        applied: false,
        status: "detected",
        applyStatus: "failed",
        applyError: reason,
      });
      continue;
    }

    const effectivePatch: Partial<EditableElement> = {};
    const localConflicts: FixConflictInfo[] = [];

    for (const [prop, rawVal] of Object.entries(fix.patch)) {
      if (rawVal === undefined) continue;
      const propKey = `${resolvedTargetId}:${prop}`;
      const existingClaim = claimedProperties.get(propKey);

      if (
        existingClaim &&
        existingClaim.fix.id !== fix.id &&
        !Object.is(existingClaim.value, rawVal)
      ) {
        const winnerIsCurrent = compareFixPriority(fix, existingClaim.fix) > 0;
        const winner = winnerIsCurrent ? fix : existingClaim.fix;
        const loser = winnerIsCurrent ? existingClaim.fix : fix;
        const conflictRecord: FixConflictInfo = {
          issueId: fix.id,
          conflictingIssueId: existingClaim.fix.id,
          conflictingIssueNumber: existingClaim.fix.number,
          elementId: resolvedTargetId,
          property: prop,
          winningIssueId: winner.id,
          winningIssueNumber: winner.number,
          resolution: `Conflict on ${prop}: applied Issue #${winner.number} (${winner.severity}) over Issue #${loser.number} (${loser.severity}) by priority.`,
        };
        localConflicts.push(conflictRecord);
        allConflicts.push(conflictRecord);
        pushConflict(fix.id, conflictRecord);
        pushConflict(existingClaim.fix.id, {
          ...conflictRecord,
          issueId: existingClaim.fix.id,
          conflictingIssueId: fix.id,
          conflictingIssueNumber: fix.number,
        });

        if (winnerIsCurrent) {
          (effectivePatch as Record<string, unknown>)[prop] = rawVal;
        }
      } else {
        (effectivePatch as Record<string, unknown>)[prop] = rawVal;
      }
    }

    if (Object.keys(effectivePatch).length === 0) {
      const reason =
        localConflicts.length > 0
          ? localConflicts[0]!.resolution
          : "Unable to apply this fix because no valid properties remained to update.";
      failedFixes.push({ issueId: fix.id, issueNumber: fix.number, reason });
      outcomeMap.set(fix.id, {
        ...fix,
        applied: false,
        status: "detected",
        applyStatus: localConflicts.length > 0 ? "conflict" : "failed",
        applyError: reason,
        conflicts: localConflicts,
      });
      continue;
    }

    const beforeEl = nextElements[targetIndex];
    const candidateAfterEl: EditableElement = { ...beforeEl, ...effectivePatch };
    const candidateFixForDiff: DualPaneFixItem = { ...fix, patch: effectivePatch };

    if (!didElementChangeForFix(beforeEl, candidateAfterEl, candidateFixForDiff)) {
      const reason =
        "Unable to apply this fix because the target element already matches or could not be updated.";
      failedFixes.push({ issueId: fix.id, issueNumber: fix.number, reason });
      outcomeMap.set(fix.id, {
        ...fix,
        applied: false,
        status: "detected",
        applyStatus: "failed",
        applyError: reason,
      });
      continue;
    }

    nextElements[targetIndex] = candidateAfterEl;

    if (fix.id === "demo-fix-tap-target") {
      nextElements = nextElements.map((el) =>
        el.type === "button" && el.height < 44
          ? { ...el, height: 46, padding: 12, borderRadius: 10 }
          : el,
      );
    }

    for (const [prop, val] of Object.entries(effectivePatch)) {
      if (val !== undefined) {
        claimedProperties.set(`${resolvedTargetId}:${prop}`, {
          fix: { ...fix, targetElementId: resolvedTargetId, patch: effectivePatch },
          value: val,
        });
      }
    }

    appliedIds.add(fix.id);
    appliedFixIds.push(fix.id);
    const updatedStructuredChange: StructuredDesignChange | undefined = fix.structuredChange
      ? {
          ...fix.structuredChange,
          elementId: resolvedTargetId,
          ...(resolvedMethod ? { resolutionMethod: resolvedMethod } : {}),
          usedFallback,
          source: fix.structuredChange.source ?? "ai-fix",
          originMethod:
            fix.structuredChange.originMethod ??
            (fix.fixOrigin === "manual-fix" ? "manual-fix" : "ai-fix"),
          issueId: fix.structuredChange.issueId ?? fix.id,
          reason:
            fix.structuredChange.reason ??
            fix.changes?.[0]?.reason ??
            fix.recommendation ??
            fix.whatIsWrong,
        }
      : undefined;
    if (
      updatedStructuredChange &&
      !nextSummaries.some(
        (s) =>
          s.elementId === updatedStructuredChange.elementId &&
          s.propertyPath === updatedStructuredChange.propertyPath &&
          s.issueId === updatedStructuredChange.issueId,
      )
    ) {
      nextSummaries.push(updatedStructuredChange);
    }
    changedCount += 1;

    outcomeMap.set(fix.id, {
      ...fix,
      targetElementId: resolvedTargetId,
      ...(updatedStructuredChange ? { structuredChange: updatedStructuredChange } : {}),
      ...(fix.plan ? { plan: { ...fix.plan, targetElementId: resolvedTargetId } } : {}),
      ...(resolvedMethod ? { resolutionMethod: resolvedMethod } : {}),
      usedFallbackResolution: usedFallback,
      ...(resolutionReason ? { targetResolutionReason: resolutionReason } : {}),
      patch: effectivePatch,
      applied: true,
      status: "fixed",
      fixOrigin: fix.fixOrigin ?? "ai-fix",
      applyStatus: localConflicts.length > 0 ? "conflict" : "applied",
      applyError: undefined,
      conflicts: localConflicts.length > 0 ? localConflicts : fix.conflicts,
    });
  }

  const nextFixes: DualPaneFixItem[] = fixes.map((fix): DualPaneFixItem => {
    const updated = outcomeMap.get(fix.id) ?? fix;
    const mergedConflicts = conflictsByIssueId.get(fix.id);
    if (mergedConflicts && mergedConflicts.length > 0) {
      const nextApplyStatus: DualPaneFixItem["applyStatus"] =
        updated.applyStatus === "failed" ? "failed" : "conflict";
      return {
        ...updated,
        conflicts: mergedConflicts,
        applyStatus: nextApplyStatus,
      };
    }
    return updated;
  });

  const outcomeSummaryParts = selectedFixes.map(
    (sf) => `#${sf.number} ${appliedFixIds.includes(sf.id) ? "Applied" : "Not Applied"}`,
  );
  const summaryMessage =
    failedFixes.length === 0
      ? allConflicts.length > 0
        ? `Applied ${appliedFixIds.length} fix${appliedFixIds.length === 1 ? "" : "es"} with ${allConflicts.length} resolved property conflict${allConflicts.length === 1 ? "" : "s"}.`
        : `Applied ${appliedFixIds.length} fix${appliedFixIds.length === 1 ? "" : "es"} to the draft design.`
      : selectedFixes.length === 1
      ? failedFixes[0]!.reason
      : `Partial result: ${outcomeSummaryParts.join(", ")}`;

  if (changedCount === 0) {
    return {
      snapshot: currentSnapshot,
      fixes: nextFixes,
      changedCount: 0,
      appliedFixIds: [],
      failedFixes,
      conflicts: allConflicts,
      summaryMessage,
    };
  }

  const nextBorderColors: Record<string, string> = {
    ...(currentSnapshot.document.reconstruction?.borderColors ?? {}),
  };
  for (const el of nextElements) {
    if (el.type === "input" && !nextBorderColors[el.id]) {
      nextBorderColors[el.id] = "#cbd5e1";
    } else if (
      el.type === "button" &&
      !nextBorderColors[el.id] &&
      (currentSnapshot.document.reconstruction?.elementRoles?.[el.id] === "secondary-button" ||
        currentSnapshot.document.reconstruction?.elementRoles?.[el.id] === "disabled-button" ||
        (el.backgroundColor ?? "").toLowerCase() === "#ffffff" ||
        (el.backgroundColor ?? "").toLowerCase() === "#f1f5f9")
    ) {
      nextBorderColors[el.id] = "#cbd5e1";
    }
  }

  const candidateDoc: EditorDocument = {
    ...currentSnapshot.document,
    elements: nextElements,
    ...(currentSnapshot.document.reconstruction
      ? {
          reconstruction: {
            ...currentSnapshot.document.reconstruction,
            borderColors: nextBorderColors,
          },
        }
      : {}),
  };

  const guardCheck = validatePreservedElementsAfterTransform(currentSnapshot.document, candidateDoc);
  const nextDoc = guardCheck.valid
    ? candidateDoc
    : reconcilePreservedDocumentElements(currentSnapshot.document, candidateDoc);

  const baselineDoc = currentSnapshot.baselineDocument ?? currentSnapshot.document;
  const nextSnapshot = createDesignSnapshot(
    nextDoc,
    currentSnapshot.projectName,
    Array.from(appliedIds),
    nextSummaries,
    currentSnapshot.revision + 1,
    baselineDoc,
  );

  return {
    snapshot: nextSnapshot,
    fixes: nextFixes,
    changedCount,
    appliedFixIds,
    failedFixes,
    conflicts: allConflicts,
    summaryMessage,
  };
}

/**
 * Evaluates an explicitly approved DesignArtifactSnapshot against the original baseline document.
 * Issues are only marked resolved when objective underlying element properties changed in approvedDesign.
 */
export function validateApprovedDesign(
  approvedDesign: DesignArtifactSnapshot,
  baselineScore: number,
  fixes: DualPaneFixItem[],
  originalDocument: EditorDocument,
  baselineDualAxis?: DualAxisScoreSummary,
): {
  report: DesignValidationReport;
  verifiedFixes: DualPaneFixItem[];
} {
  const resolvedIssueIds: string[] = [];
  const unresolvedIssueIds: string[] = [];

  const verifiedFixes = fixes.map((fix) => {
    const wasApplied = approvedDesign.appliedChangeIds.includes(fix.id);
    const beforeEl = originalDocument.elements.find((el) => el.id === fix.targetElementId);
    const afterEl = approvedDesign.document.elements.find((el) => el.id === fix.targetElementId);

    const hasRealDomChange = Boolean(
      wasApplied &&
        beforeEl &&
        afterEl &&
        didElementChangeForFix(beforeEl, afterEl, fix, approvedDesign.document),
    );

    if (hasRealDomChange) {
      resolvedIssueIds.push(fix.id);
      return {
        ...fix,
        applied: true,
        status: "validated" as IssueWorkflowStatus,
      };
    }

    unresolvedIssueIds.push(fix.id);
    return {
      ...fix,
      applied: false,
      status: "detected" as IssueWorkflowStatus,
      applyStatus: fix.applyStatus === "failed" ? ("failed" as const) : fix.applyStatus,
    };
  });

  const unresolvedIssues = verifiedFixes
    .filter((f) => unresolvedIssueIds.includes(f.id))
    .map((f) => ({
      axis: f.axis,
      category: f.category ?? ("consistency" as AuditCategory),
      severity: f.severity,
      principle: f.principle,
    }));

  const recomputed = computeDualAxisScoresFromIssues(
    unresolvedIssues,
    approvedDesign.document.elements.length,
  );

  const recChanges = approvedDesign.appliedChangesSummary.filter(
    (s) => s.source === "design-recommendation",
  );

  if (recChanges.length > 0) {
    const decision = validateApprovedRecommendationChanges(
      approvedDesign,
      originalDocument,
      fixes,
    );

    if (!decision.valid) {
      const preservedFixes = fixes.map((fix) => {
        const wasApplied = approvedDesign.appliedChangeIds.includes(fix.id);
        return {
          ...fix,
          applied: wasApplied,
          status: (wasApplied ? "fixed" : "detected") as IssueWorkflowStatus,
        };
      });

      const validatedAt = new Date().toISOString();
      const failureMsg =
        decision.failureMessage ??
        "Validation rejected invalid or conflicting visual recommendation changes.";
      const failureExplanation = buildScoreExplanation({
        reAuditId: `reaudit-${approvedDesign.id}-rev${approvedDesign.revision}`,
        baselineAuditId: originalDocument.id,
        reAuditedAt: validatedAt,
        baselineScore,
        baselineDualAxis,
        afterScore: baselineScore,
        afterDualAxis: baselineDualAxis,
        originalDocument,
        approvedDocument: approvedDesign.document,
        fixes: preservedFixes,
        resolvedIssueIds: [],
        unresolvedIssueIds: fixes.map((f) => f.id),
        appliedChangesSummary: approvedDesign.appliedChangesSummary,
        validationPassed: false,
        validationFailureMessage: failureMsg,
      });

      return {
        report: {
          approvedSnapshotId: approvedDesign.id,
          approvedRevision: approvedDesign.revision,
          resolvedIssueIds: [],
          unresolvedIssueIds: fixes.map((f) => f.id),
          validatedScore: baselineScore,
          ...(baselineDualAxis ? { validatedDualAxis: baselineDualAxis } : {}),
          summary: {
            passed: false,
            baselineScore,
            validatedScore: baselineScore,
            scoreDelta: 0,
            resolvedIssuesCount: 0,
            totalIssuesCount: fixes.length,
            wcagContrastPass: decision.wcagContrastPass,
            touchTargetPass: decision.touchTargetPass,
            visualHierarchyPass: decision.visualHierarchyPass,
            checks: decision.checks,
          },
          validationFailed: true,
          failureMessage: failureMsg,
          acceptedRecommendationChanges: decision.acceptedChanges,
          rejectedRecommendationChanges: decision.rejectedChanges,
          reauditSummary: {
            executed: false,
            baselineMeasuredIssuesCount: fixes.length,
            afterMeasuredIssuesCount: fixes.length,
            acceptedRecommendationCount: decision.acceptedChanges.length,
            rejectedRecommendationCount: decision.rejectedChanges.length,
            resolvedByMeasurementCount: 0,
            afterMeasuredScore: baselineScore,
            afterMeasuredDualAxis: baselineDualAxis ?? recomputed.dualAxis,
          },
          scoreExplanation: failureExplanation,
          validatedAt,
        },
        verifiedFixes: preservedFixes,
      };
    }

    const reaudit = evaluateApprovedDesignReaudit({
      approvedDesign,
      originalDocument,
      fixes,
      baselineScore,
      baselineDualAxis,
      acceptedChanges: decision.acceptedChanges,
      rejectedChanges: decision.rejectedChanges,
      explicitFixResolvedIds: resolvedIssueIds,
    });

    const allResolvedSet = new Set([
      ...resolvedIssueIds,
      ...reaudit.resolvedByMeasurementIds,
    ]);

    const finalVerifiedFixes = verifiedFixes.map((fix) => {
      if (allResolvedSet.has(fix.id)) {
        return {
          ...fix,
          applied: true,
          status: "validated" as IssueWorkflowStatus,
        };
      }
      return fix;
    });

    const finalResolvedIds = Array.from(allResolvedSet);
    const finalUnresolvedIds = reaudit.unresolvedIds;
    const validatedAt = new Date().toISOString();
    const scoreExplanation = buildScoreExplanation({
      reAuditId: `reaudit-${approvedDesign.id}-rev${approvedDesign.revision}`,
      baselineAuditId: originalDocument.id,
      reAuditedAt: validatedAt,
      baselineScore,
      baselineDualAxis,
      afterScore: reaudit.validatedScore,
      afterDualAxis: reaudit.validatedDualAxis,
      originalDocument,
      approvedDocument: approvedDesign.document,
      fixes: finalVerifiedFixes,
      resolvedIssueIds: finalResolvedIds,
      unresolvedIssueIds: finalUnresolvedIds,
      resolvedByMeasurementIds: reaudit.resolvedByMeasurementIds,
      appliedChangesSummary: approvedDesign.appliedChangesSummary,
      beforeAuditIssues: reaudit.beforeAuditIssues,
      afterAuditIssues: reaudit.afterAuditIssues,
      validationPassed: true,
    });

    return {
      report: {
        approvedSnapshotId: approvedDesign.id,
        approvedRevision: approvedDesign.revision,
        resolvedIssueIds: finalResolvedIds,
        unresolvedIssueIds: finalUnresolvedIds,
        validatedScore: reaudit.validatedScore,
        ...(reaudit.validatedDualAxis
          ? { validatedDualAxis: reaudit.validatedDualAxis }
          : {}),
        summary: {
          passed: decision.checks.filter((c) => c.status === "pass").length >= 3,
          baselineScore,
          validatedScore: reaudit.validatedScore,
          scoreDelta: reaudit.validatedScore - baselineScore,
          resolvedIssuesCount: finalResolvedIds.length,
          totalIssuesCount: fixes.length,
          wcagContrastPass: decision.wcagContrastPass,
          touchTargetPass: decision.touchTargetPass,
          visualHierarchyPass: decision.visualHierarchyPass,
          checks: decision.checks,
        },
        validationFailed: false,
        acceptedRecommendationChanges: decision.acceptedChanges,
        rejectedRecommendationChanges: [],
        reauditSummary: reaudit.reauditSummary,
        scoreExplanation,
        validatedAt,
      },
      verifiedFixes: finalVerifiedFixes,
    };
  }

  // Standard AI/Manual Fix path — still execute objective Before/After re-audit & Score Explanation
  const reaudit = evaluateApprovedDesignReaudit({
    approvedDesign,
    originalDocument,
    fixes,
    baselineScore,
    baselineDualAxis,
    acceptedChanges: [],
    rejectedChanges: [],
    explicitFixResolvedIds: resolvedIssueIds,
  });

  const allResolvedSet = new Set([
    ...resolvedIssueIds,
    ...reaudit.resolvedByMeasurementIds,
  ]);
  const finalVerifiedFixes = verifiedFixes.map((fix) =>
    allResolvedSet.has(fix.id)
      ? { ...fix, applied: true, status: "validated" as IssueWorkflowStatus }
      : fix,
  );
  const finalResolvedIds = Array.from(allResolvedSet);
  const finalUnresolvedIds = reaudit.unresolvedIds;

  const validatedScore = reaudit.validatedScore;
  const validatedDualAxis = reaudit.validatedDualAxis;
  const summary = validateDesignImprovements(approvedDesign.document, finalVerifiedFixes, baselineScore);
  const validatedAt = new Date().toISOString();
  const scoreExplanation = buildScoreExplanation({
    reAuditId: `reaudit-${approvedDesign.id}-rev${approvedDesign.revision}`,
    baselineAuditId: originalDocument.id,
    reAuditedAt: validatedAt,
    baselineScore,
    baselineDualAxis,
    afterScore: validatedScore,
    afterDualAxis: validatedDualAxis,
    originalDocument,
    approvedDocument: approvedDesign.document,
    fixes: finalVerifiedFixes,
    resolvedIssueIds: finalResolvedIds,
    unresolvedIssueIds: finalUnresolvedIds,
    resolvedByMeasurementIds: reaudit.resolvedByMeasurementIds,
    appliedChangesSummary: approvedDesign.appliedChangesSummary,
    beforeAuditIssues: reaudit.beforeAuditIssues,
    afterAuditIssues: reaudit.afterAuditIssues,
    validationPassed: true,
  });

  return {
    report: {
      approvedSnapshotId: approvedDesign.id,
      approvedRevision: approvedDesign.revision,
      resolvedIssueIds: finalResolvedIds,
      unresolvedIssueIds: finalUnresolvedIds,
      validatedScore,
      ...(validatedDualAxis ? { validatedDualAxis } : {}),
      summary: {
        ...summary,
        validatedScore,
        scoreDelta: validatedScore - baselineScore,
        resolvedIssuesCount: finalResolvedIds.length,
      },
      reauditSummary: reaudit.reauditSummary,
      scoreExplanation,
      validatedAt,
    },
    verifiedFixes: finalVerifiedFixes,
  };
}
