export type AuditStatus = "not-started" | "queued" | "running" | "complete" | "failed";
export type AuditAxis = "UI" | "UX";

export type UiSubcategory =
  | "color-balance"
  | "visual-hierarchy"
  | "typography"
  | "spacing-alignment"
  | "grouping-gestalt";

export type UxSubcategory =
  | "accessibility-contrast"
  | "interaction-targets"
  | "cta-clarity"
  | "cognitive-load"
  | "usability";

export const uiSubcategoryLabels: Record<UiSubcategory, string> = {
  "color-balance": "Color Balance",
  "visual-hierarchy": "Visual Hierarchy",
  typography: "Typography",
  "spacing-alignment": "Spacing & Alignment",
  "grouping-gestalt": "Grouping / Gestalt",
};

export const uxSubcategoryLabels: Record<UxSubcategory, string> = {
  "accessibility-contrast": "Accessibility / Contrast",
  "interaction-targets": "Interaction Targets",
  "cta-clarity": "CTA Clarity",
  "cognitive-load": "Cognitive Load",
  usability: "Usability",
};

export interface DualAxisScoreSummary {
  overall: number;
  uiScore: number;
  uxScore: number;
  uiSubcategories: Record<UiSubcategory, number>;
  uxSubcategories: Record<UxSubcategory, number>;
}

export type AuditCategory =
  | "layout-spacing"
  | "alignment"
  | "typography"
  | "visual-hierarchy"
  | "color-contrast"
  | "cta-clarity"
  | "accessibility"
  | "consistency";
export type IssueSeverity = "critical" | "high" | "medium" | "low";

export const auditCategoryLabels: Record<AuditCategory, string> = {
  "layout-spacing": "Layout & Spacing",
  alignment: "Alignment",
  typography: "Typography",
  "visual-hierarchy": "Visual Hierarchy",
  "color-contrast": "Color & Contrast",
  "cta-clarity": "CTA Clarity",
  accessibility: "Accessibility",
  consistency: "Consistency",
};

export interface UxScore {
  overall?: number;
  categories: Partial<Record<AuditCategory, number>>;
  scale: { min: number; max: number };
  dualAxis?: DualAxisScoreSummary;
}

export type UXScore = UxScore;

export interface AuditEvidenceBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AuditEvidence {
  affectedArea?: string;
  observedCondition?: string;
  affectedRegion?: string;
  uiElement?: string;
  description?: string;
  elementId?: string;
  nodeName?: string;
  principle?: string;
  measuredValue?: string;
  expectedValue?: string;
  measuredColor?: string;
  backgroundColor?: string;
  surfaceCoverage?: number;
  contrastRatio?: number;
  dimensions?: { width: number; height: number };
  boundingBox?: AuditEvidenceBoundingBox;
  fixable?: boolean;
  source?: "figma" | "website" | "screenshot";
  location?: { label?: string; selector?: string; coordinates?: { x: number; y: number } };
}

export interface AuditIssue {
  id: string;
  auditId: string;
  axis?: AuditAxis;
  principle?: string;
  category: AuditCategory;
  severity: IssueSeverity;
  title: string;
  summary: string;
  problem: string;
  whyItMatters: string;
  evidence?: AuditEvidence;
  createdAt: string;
}

export interface Recommendation {
  id: string;
  issueId?: string;
  title: string;
  rationale: string;
  suggestedAction: string;
  priority: IssueSeverity;
}

export interface Audit {
  id: string;
  projectId: string;
  inputIds: string[];
  status: AuditStatus;
  score?: UxScore;
  issueIds: string[];
  recommendationIds: string[];
  provider?: string;
  createdAt: string;
  completedAt?: string;
  errorMessage?: string;
}

export interface ImprovementPlan {
  issueId: string;
  issueTitle: string;
  issueCategory: AuditCategory;
  issueSeverity: IssueSeverity;
  steps: ImprovementStep[];
}

export interface ImprovementStep {
  id: string;
  whatToChange: string;
  whyToChange: string;
  expectedBenefit: string;
}

export interface AuditComparison {
  originalScore: number;
  improvedScore: number;
  scoreDelta: number;
  originalCategoryScores: Partial<Record<AuditCategory, number>>;
  improvedCategoryScores: Partial<Record<AuditCategory, number>>;
  categoryDeltas: Partial<Record<AuditCategory, number>>;
  originalIssueCount: number;
  improvedIssueCount: number;
  resolvedIssueIds: string[];
  remainingIssueIds: string[];
  newIssueIds: string[];
  improvedIssueIds?: string[];
  uncertainIssueIds?: string[];
  unmatchedAfterIssueIds?: string[];
  originalIssues?: AuditIssue[];
  improvedIssues?: AuditIssue[];
  issueMatches?: AuditIssueComparison[];
  severityChanges?: AuditIssueSeverityChange[];
  improvementStatus?: "improved" | "decreased" | "unchanged" | "mixed";
}

export interface AuditIssueComparison {
  status: "resolved" | "remaining" | "improved" | "uncertain" | "new";
  beforeIssueId?: string;
  afterIssueId?: string;
  confidence: number;
  reason: string;
  severityBefore?: IssueSeverity;
  severityAfter?: IssueSeverity;
}

export interface AuditIssueSeverityChange {
  beforeIssueId: string;
  afterIssueId: string;
  severityBefore: IssueSeverity;
  severityAfter: IssueSeverity;
}
