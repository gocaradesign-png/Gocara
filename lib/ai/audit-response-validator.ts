import "server-only";

import {
  auditCategoryLabels,
  type Audit,
  type AuditAxis,
  type AuditEvidence,
  type AuditIssue,
  type DualAxisScoreSummary,
  type IssueSeverity,
  type Recommendation,
  type UxScore,
} from "@/lib/domain";
import type { AiProviderSelectionState, AuditResponse } from "@/lib/ai/provider";

export class AuditResponseValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditResponseValidationError";
  }
}

const categories = Object.keys(auditCategoryLabels);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLength = 2_000): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" &&
    value.length <= 64 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

function isValidCategory(value: unknown): value is string {
  return typeof value === "string" && categories.includes(value);
}

function isValidSeverity(value: unknown): value is IssueSeverity {
  return value === "critical" || value === "high" || value === "medium" || value === "low";
}

function isUniqueStringArray(value: unknown, allowEmpty = true): value is string[] {
  return Array.isArray(value) &&
    (allowEmpty || value.length > 0) &&
    value.every((item) => isNonEmptyString(item, 200)) &&
    new Set(value).size === value.length;
}

type ValidatedScore = UxScore & { overall: number };
type ValidatedEvidence = AuditEvidence & { description: string; location: { label: string; selector?: string; coordinates?: { x: number; y: number } } };
type ValidatedIssue = AuditIssue & { evidence: ValidatedEvidence };
type ValidatedRecommendation = Recommendation & { issueId: string };
type ValidatedAudit = Audit & { score: ValidatedScore; completedAt: string };

function validateDualAxisSummary(value: unknown): value is DualAxisScoreSummary {
  if (!isRecord(value)) return false;
  if (
    typeof value.overall !== "number" ||
    !Number.isFinite(value.overall) ||
    value.overall < 0 ||
    value.overall > 100 ||
    typeof value.uiScore !== "number" ||
    !Number.isFinite(value.uiScore) ||
    value.uiScore < 0 ||
    value.uiScore > 100 ||
    typeof value.uxScore !== "number" ||
    !Number.isFinite(value.uxScore) ||
    value.uxScore < 0 ||
    value.uxScore > 100
  ) {
    return false;
  }
  return isRecord(value.uiSubcategories) && isRecord(value.uxSubcategories);
}

function validateScore(score: unknown): score is ValidatedScore {
  if (!isRecord(score) || !isRecord(score.scale) || !isRecord(score.categories)) return false;

  const { min, max } = score.scale;
  if (min !== 0 || max !== 100) return false;
  if (typeof score.overall !== "number" || !Number.isFinite(score.overall) || score.overall < min || score.overall > max) {
    return false;
  }
  if (score.dualAxis !== undefined && !validateDualAxisSummary(score.dualAxis)) {
    return false;
  }

  const categoryScores = score.categories;
  return Object.keys(categoryScores).length === categories.length &&
    categories.every((category) => {
      const value = categoryScores[category];
      return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
    });
}

function validateEvidence(value: unknown): value is ValidatedEvidence {
  if (!isRecord(value) || !isNonEmptyString(value.description, 1_000) || !isRecord(value.location)) return false;
  if (!isNonEmptyString(value.location.label, 200)) return false;

  const stringFields = [
    "affectedArea",
    "observedCondition",
    "affectedRegion",
    "uiElement",
    "elementId",
    "nodeName",
    "principle",
    "measuredValue",
    "expectedValue",
    "measuredColor",
    "backgroundColor",
  ] as const;
  if (!stringFields.every((field) => value[field] === undefined || isNonEmptyString(value[field], 1_000))) return false;

  if (value.location.selector !== undefined && !isNonEmptyString(value.location.selector, 500)) return false;
  if (value.location.coordinates !== undefined) {
    const coordinates = value.location.coordinates;
    if (!isRecord(coordinates) ||
      typeof coordinates.x !== "number" || !Number.isFinite(coordinates.x) || coordinates.x < 0 ||
      typeof coordinates.y !== "number" || !Number.isFinite(coordinates.y) || coordinates.y < 0) {
      return false;
    }
  }

  return true;
}

function validateIssue(value: unknown): value is ValidatedIssue {
  if (!isRecord(value)) return false;
  const axisOk = value.axis === undefined || value.axis === "UI" || value.axis === "UX";
  const principleOk = value.principle === undefined || isNonEmptyString(value.principle, 200);
  return axisOk &&
    principleOk &&
    isNonEmptyString(value.id, 200) &&
    isNonEmptyString(value.auditId, 200) &&
    isValidCategory(value.category) &&
    isValidSeverity(value.severity) &&
    isNonEmptyString(value.title, 300) &&
    isNonEmptyString(value.summary, 1_000) &&
    isNonEmptyString(value.problem) &&
    isNonEmptyString(value.whyItMatters) &&
    validateEvidence(value.evidence) &&
    isTimestamp(value.createdAt);
}

function validateRecommendation(value: unknown): value is ValidatedRecommendation {
  if (!isRecord(value)) return false;
  return isNonEmptyString(value.id, 200) &&
    isNonEmptyString(value.issueId, 200) &&
    isNonEmptyString(value.title, 300) &&
    isNonEmptyString(value.rationale) &&
    isNonEmptyString(value.suggestedAction) &&
    isValidSeverity(value.priority);
}

function validateAudit(value: unknown): value is ValidatedAudit {
  if (!isRecord(value)) return false;
  return isNonEmptyString(value.id, 200) &&
    isNonEmptyString(value.projectId, 200) &&
    isUniqueStringArray(value.inputIds, false) &&
    value.status === "complete" &&
    validateScore(value.score) &&
    isUniqueStringArray(value.issueIds) &&
    isUniqueStringArray(value.recommendationIds) &&
    (value.provider === undefined || isNonEmptyString(value.provider, 200)) &&
    isTimestamp(value.createdAt) &&
    isTimestamp(value.completedAt);
}

function validateProviderMetadata(value: unknown): boolean {
  if (!isRecord(value) || !isNonEmptyString(value.id, 200) || !isRecord(value.capabilities)) return false;
  return (value.capabilities.kind === "mock" || value.capabilities.kind === "vision") &&
    typeof value.capabilities.supportsVision === "boolean" &&
    isProviderState(value.state) &&
    (value.fallbackReason === undefined || isNonEmptyString(value.fallbackReason, 500));
}

function isProviderState(value: unknown): value is AiProviderSelectionState {
  return value === "mock" ||
    value === "connected" ||
    value === "configured-but-not-connected" ||
    value === "unavailable" ||
    value === "unknown-provider";
}

function copyScore(score: UxScore): UxScore {
  return {
    overall: score.overall,
    categories: { ...score.categories },
    scale: { min: score.scale.min, max: score.scale.max },
    ...(score.dualAxis
      ? {
          dualAxis: {
            overall: score.dualAxis.overall,
            uiScore: score.dualAxis.uiScore,
            uxScore: score.dualAxis.uxScore,
            uiSubcategories: { ...score.dualAxis.uiSubcategories },
            uxSubcategories: { ...score.dualAxis.uxSubcategories },
          },
        }
      : {}),
  };
}

function copyEvidence(evidence: ValidatedEvidence): AuditEvidence {
  return {
    ...(evidence.affectedArea === undefined ? {} : { affectedArea: evidence.affectedArea }),
    ...(evidence.observedCondition === undefined ? {} : { observedCondition: evidence.observedCondition }),
    ...(evidence.affectedRegion === undefined ? {} : { affectedRegion: evidence.affectedRegion }),
    ...(evidence.uiElement === undefined ? {} : { uiElement: evidence.uiElement }),
    ...(evidence.elementId === undefined ? {} : { elementId: evidence.elementId }),
    ...(evidence.nodeName === undefined ? {} : { nodeName: evidence.nodeName }),
    ...(evidence.principle === undefined ? {} : { principle: evidence.principle }),
    ...(evidence.measuredValue === undefined ? {} : { measuredValue: evidence.measuredValue }),
    ...(evidence.expectedValue === undefined ? {} : { expectedValue: evidence.expectedValue }),
    ...(evidence.measuredColor === undefined ? {} : { measuredColor: evidence.measuredColor }),
    ...(evidence.backgroundColor === undefined ? {} : { backgroundColor: evidence.backgroundColor }),
    ...(typeof evidence.surfaceCoverage === "number" ? { surfaceCoverage: evidence.surfaceCoverage } : {}),
    ...(typeof evidence.contrastRatio === "number" ? { contrastRatio: evidence.contrastRatio } : {}),
    ...(evidence.dimensions ? { dimensions: { ...evidence.dimensions } } : {}),
    ...(evidence.boundingBox ? { boundingBox: { ...evidence.boundingBox } } : {}),
    ...(typeof evidence.fixable === "boolean" ? { fixable: evidence.fixable } : {}),
    ...(evidence.source ? { source: evidence.source } : {}),
    description: evidence.description,
    location: {
      label: evidence.location.label,
      ...(evidence.location.selector === undefined ? {} : { selector: evidence.location.selector }),
      ...(evidence.location.coordinates === undefined
        ? {}
        : { coordinates: { x: evidence.location.coordinates.x, y: evidence.location.coordinates.y } }),
    },
  };
}

function scoresMatch(first: UxScore, second: UxScore): boolean {
  return first.overall === second.overall &&
    first.scale.min === second.scale.min &&
    first.scale.max === second.scale.max &&
    categories.every((category) => first.categories[category as keyof UxScore["categories"]] ===
      second.categories[category as keyof UxScore["categories"]]);
}

export interface ExpectedAuditRequest {
  projectId: string;
  inputIds: string[];
}

export function validateAuditResponse(response: unknown, expected?: ExpectedAuditRequest): AuditResponse {
  if (!isRecord(response)) {
    throw new AuditResponseValidationError("Response must be an object.");
  }

  const auditValue = response.audit;
  if (!validateAudit(auditValue)) {
    throw new AuditResponseValidationError("Invalid audit structure.");
  }
  const scoreValue = response.score;
  if (!validateScore(scoreValue)) {
    throw new AuditResponseValidationError("Invalid score structure.");
  }
  if (!Array.isArray(response.issues) || response.issues.length > 16) {
    throw new AuditResponseValidationError("Issues must be an array of at most 16 items.");
  }
  if (!Array.isArray(response.recommendations) || response.recommendations.length > 16) {
    throw new AuditResponseValidationError("Recommendations must be an array of at most 16 items.");
  }
  const issues: ValidatedIssue[] = [];
  for (const issue of response.issues) {
    if (!validateIssue(issue)) throw new AuditResponseValidationError("Invalid issue structure.");
    issues.push(issue);
  }
  const recommendations: ValidatedRecommendation[] = [];
  for (const recommendation of response.recommendations) {
    if (!validateRecommendation(recommendation)) {
      throw new AuditResponseValidationError("Invalid recommendation structure.");
    }
    recommendations.push(recommendation);
  }
  if (response.provider !== undefined && !validateProviderMetadata(response.provider)) {
    throw new AuditResponseValidationError("Invalid provider metadata.");
  }

  const audit = auditValue;
  const score = scoreValue;
  if (!scoresMatch(audit.score, score)) {
    throw new AuditResponseValidationError("Audit and response scores do not match.");
  }
  if (expected && (audit.projectId !== expected.projectId ||
    audit.inputIds.length !== expected.inputIds.length ||
    audit.inputIds.some((id, index) => id !== expected.inputIds[index]))) {
    throw new AuditResponseValidationError("Audit does not match the submitted request.");
  }
  const issuesById = new Map(issues.map((issue) => [issue.id, issue]));
  if (issues.length !== audit.issueIds.length ||
    audit.issueIds.some((id) => {
      const issue = issuesById.get(id);
      return !issue || issue.auditId !== audit.id;
    })) {
    throw new AuditResponseValidationError("Audit issue references do not match the issues.");
  }
  const recommendationsById = new Map(recommendations.map((recommendation) => [recommendation.id, recommendation]));
  const recommendationIssueIds = new Set<string>();
  const recommendationsMatch = recommendations.every((recommendation) => {
    const issue = issuesById.get(recommendation.issueId);
    if (!issue || recommendationIssueIds.has(recommendation.issueId) ||
      recommendation.title !== issue.title || recommendation.priority !== issue.severity) {
      return false;
    }
    recommendationIssueIds.add(recommendation.issueId);
    return true;
  });
  if (audit.recommendationIds.length !== recommendations.length ||
    audit.recommendationIds.some((id) => !recommendationsById.has(id)) ||
    recommendations.length !== issues.length ||
    recommendationIssueIds.size !== issues.length ||
    !recommendationsMatch) {
    throw new AuditResponseValidationError("Recommendations must match and link to their issues.");
  }

  const cleanScore = copyScore(score);
  const cleanIssues = issues.map((issue) => ({
    id: issue.id,
    auditId: issue.auditId,
    ...(issue.axis ? { axis: issue.axis as AuditAxis } : {}),
    ...(issue.principle ? { principle: issue.principle } : {}),
    category: issue.category,
    severity: issue.severity,
    title: issue.title,
    summary: issue.summary,
    problem: issue.problem,
    whyItMatters: issue.whyItMatters,
    evidence: copyEvidence(issue.evidence),
    createdAt: issue.createdAt,
  }));
  const cleanRecommendations = recommendations.map((recommendation) => ({
    id: recommendation.id,
    issueId: recommendation.issueId,
    title: recommendation.title,
    rationale: recommendation.rationale,
    suggestedAction: recommendation.suggestedAction,
    priority: recommendation.priority,
  }));
  const cleanAudit: Audit = {
    id: audit.id,
    projectId: audit.projectId,
    inputIds: [...audit.inputIds],
    status: "complete",
    score: cleanScore,
    issueIds: [...audit.issueIds],
    recommendationIds: [...audit.recommendationIds],
    ...(audit.provider === undefined ? {} : { provider: audit.provider }),
    createdAt: audit.createdAt,
    completedAt: audit.completedAt,
  };

  return {
    audit: cleanAudit,
    score: cleanScore,
    issues: cleanIssues,
    recommendations: cleanRecommendations,
  };
}
