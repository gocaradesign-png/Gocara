import type { IssueSeverity } from "./audit.ts";
import type { EditorDocument, EditorDocumentSource } from "./editor.ts";

export type DesignSystemAnalysisStatus =
  | "insufficient-screens"
  | "ready"
  | "analyzing"
  | "complete"
  | "stale";

export type DesignSystemConfidence = "high" | "medium" | "low";

export type DesignSystemCategory =
  | "color"
  | "typography"
  | "spacing"
  | "radius"
  | "shadow"
  | "components"
  | "navigation"
  | "header"
  | "footer"
  | "accessibility";

export type ConsistencyScoreCategory =
  | "color"
  | "typography"
  | "spacing"
  | "components"
  | "navigation"
  | "accessibility";

export interface PageDesignSnapshot {
  pageId: string;
  title: string;
  route: string;
  url?: string;
  source: EditorDocumentSource;
  viewport: {
    width: number;
    height: number;
  };
  document: EditorDocument;
  baselineScore: number;
  effectiveScore: number;
  auditIssuesCount: number;
  hasApprovedDesign: boolean;
  isValidated: boolean;
}

export type ColorTokenRole =
  | "primary"
  | "secondary"
  | "accent"
  | "background"
  | "surface"
  | "text"
  | "muted-text"
  | "border"
  | "success"
  | "warning"
  | "error"
  | "detected";

export type ColorTokenClassification =
  | "consistent"
  | "near-duplicate"
  | "conflicting";

export interface DesignSystemColorToken {
  id: string;
  hex: string;
  role: ColorTokenRole;
  usageCount: number;
  pageIds: string[];
  pageTitles: string[];
  componentKinds: string[];
  classification: ColorTokenClassification;
  nearDuplicates?: string[];
  confidence: DesignSystemConfidence;
}

export interface DesignSystemTypographyToken {
  id: string;
  role: "H1" | "H2" | "H3" | "Body" | "Caption" | "Button";
  fontFamily: string;
  fontSizePx: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing?: string;
  usageCount: number;
  pageIds: string[];
  pageTitles: string[];
  driftDetected: boolean;
  confidence: DesignSystemConfidence;
}

export type SpacingTokenContext =
  | "section-padding"
  | "card-padding"
  | "button-padding"
  | "navigation-gap"
  | "grid-gap"
  | "margin";

export interface DesignSystemSpacingToken {
  id: string;
  valuePx: number;
  contexts: SpacingTokenContext[];
  usageCount: number;
  pageIds: string[];
  pageTitles: string[];
  isOutlier: boolean;
  confidence: DesignSystemConfidence;
}

export interface DesignSystemRadiusToken {
  id: string;
  valuePx: number;
  componentRoles: string[];
  usageCount: number;
  pageIds: string[];
  pageTitles: string[];
  inconsistentRoles: string[];
  confidence: DesignSystemConfidence;
}

export interface DesignSystemShadowToken {
  id: string;
  value: string;
  elevationLabel: string;
  componentRoles: string[];
  usageCount: number;
  pageIds: string[];
  pageTitles: string[];
  evidenceAvailable: boolean;
  confidence: DesignSystemConfidence;
}

export interface ComponentVariant {
  variantId: string;
  signature: string;
  label: string;
  semanticRole: string;
  dimensions: {
    widthPx: number;
    heightPx: number;
  };
  colors: {
    color?: string;
    backgroundColor?: string;
    borderColor?: string;
  };
  typography?: {
    fontSizePx: number;
    fontWeight: number;
  };
  paddingPx?: number;
  borderRadiusPx?: number;
  shadow?: string;
  states: string[];
  occurrenceCount: number;
  pageIds: string[];
  pageTitles: string[];
  elementRefs: Array<{
    pageId: string;
    pageTitle: string;
    elementId: string;
  }>;
}

export interface DesignSystemComponent {
  id: string;
  kind: string;
  name: string;
  semanticRole: string;
  occurrences: number;
  pageIds: string[];
  pageTitles: string[];
  variants: ComponentVariant[];
  canonicalVariantId: string;
  hasDrift: boolean;
  driftClassification:
    | "consistent"
    | "intentional-variants"
    | "accidental-inconsistency";
  confidence: DesignSystemConfidence;
  differences: string[];
}

export interface StructuralPatternSummary {
  kind: "navigation" | "header" | "footer";
  status: "consistent" | "drift-detected" | "insufficient-evidence";
  confidence: DesignSystemConfidence;
  summary: string;
  differences: string[];
  perPage: Array<{
    pageId: string;
    pageTitle: string;
    signature: string;
    items?: string[];
    heightPx?: number;
    details: string;
  }>;
}

export interface PageTemplateCluster {
  id: string;
  templateName: string;
  sections: string[];
  pageIds: string[];
  pageTitles: string[];
}

export interface ConsistencyCategoryExplanation {
  category: ConsistencyScoreCategory;
  label: string;
  score: number;
  issueCount: number;
  summary: string;
  evidence: string[];
}

export interface DesignSystemConsistencyReport {
  overall: number;
  color: number;
  typography: number;
  spacing: number;
  components: number;
  navigation: number;
  accessibility: number;
  explanations: Record<ConsistencyScoreCategory, ConsistencyCategoryExplanation>;
}

export interface CrossPageIssue {
  id: string;
  category: DesignSystemCategory;
  severity: IssueSeverity;
  title: string;
  problem: string;
  whyItMatters: string;
  affectedPages: string[];
  affectedPageTitles: string[];
  affectedElementRefs?: Array<{ pageId: string; elementId: string }>;
  evidence: string[];
  recommendedFix: string;
  confidence: DesignSystemConfidence;
  recommendationId?: string;
}

export interface GlobalFixStructuredPatch {
  elementId: string;
  elementLabel: string;
  property: string;
  propertyPath: string;
  originalValue: string;
  updatedValue: string;
  figmaCategory: "layout" | "color" | "typography" | "content" | "geometry";
  figmaProperty: string;
  recommendationCategory: "color" | "typography" | "components";
  recommendationId: string;
  reason: string;
}

export interface GlobalPageFixPatch {
  pageId: string;
  pageTitle: string;
  elementId: string;
  elementLabel: string;
  property: string;
  beforeValue: string;
  afterValue: string;
  structuredChange: GlobalFixStructuredPatch;
}

export interface DesignSystemRecommendation {
  id: string;
  title: string;
  category: DesignSystemCategory;
  description: string;
  rationale: string;
  confidence: DesignSystemConfidence;
  expectedConsistencyImpact: string;
  affectedPages: string[];
  affectedPageTitles: string[];
  affectedComponentKind?: string;
  currentVariantCount?: number;
  recommendedVariantCount?: number;
  beforeSummary: string;
  afterSummary: string;
  patches: GlobalPageFixPatch[];
}

export interface PageComparisonDiff {
  pageIds: string[];
  pageTitles: string[];
  sharedTokensCount: number;
  colorDifferences: string[];
  typographyDifferences: string[];
  spacingDifferences: string[];
  componentDifferences: string[];
  navigationDifferences: string[];
  summary: string;
}

export interface DesignSystemTokensSummary {
  colors: DesignSystemColorToken[];
  typography: DesignSystemTypographyToken[];
  spacing: DesignSystemSpacingToken[];
  radii: DesignSystemRadiusToken[];
  shadows: DesignSystemShadowToken[];
  totalTokenCount: number;
}

export interface DesignSystemSnapshot {
  version: "v1";
  projectId: string;
  projectName: string;
  status: DesignSystemAnalysisStatus;
  insufficientMessage?: string;
  designVersionHash: string;
  analyzedAt: string;
  pagesAnalyzed: number;
  pages: PageDesignSnapshot[];
  tokens: DesignSystemTokensSummary;
  components: DesignSystemComponent[];
  navigationConsistency: StructuralPatternSummary;
  headerConsistency: StructuralPatternSummary;
  footerConsistency: StructuralPatternSummary;
  pageTemplates: PageTemplateCluster[];
  consistency: DesignSystemConsistencyReport;
  issues: CrossPageIssue[];
  recommendations: DesignSystemRecommendation[];
  limitations: string[];
}

export interface DesignSystemRecord {
  id: string;
  projectId: string;
  userId: string;
  designVersionHash: string;
  pagesAnalyzed: number;
  consistencyScore: number;
  issueCount: number;
  snapshot: DesignSystemSnapshot;
  analyzedAt: string;
}
