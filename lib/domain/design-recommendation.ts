import type { AuditIssue } from "./audit.ts";
import type { EditorDocument } from "./editor.ts";

export type DesignRecommendationCategory =
  | "color-direction"
  | "typography-direction"
  | "visual-style"
  | "component-style"
  | "brand-logo-direction";

export type VisualStyleArchetype =
  | "minimal"
  | "editorial"
  | "premium"
  | "modern-saas"
  | "organic-natural"
  | "corporate-financial"
  | "creative-portfolio"
  | "ecommerce"
  | "healthcare-trust"
  | "education"
  | "luxury"
  | "playful"
  | "bold-experimental";

export type ConfidenceTier = "high" | "medium" | "low";

export type DesignGoal =
  | "trust"
  | "conversion"
  | "clarity"
  | "premium-perception"
  | "calm"
  | "energy"
  | "natural-sustainable"
  | "technical-credibility"
  | "creativity"
  | "accessibility"
  | "content-readability";

export interface DesignGoalScore {
  goal: DesignGoal;
  label: string;
  confidence: number;
  confidenceTier: ConfidenceTier;
  evidence: string;
}

export type ColorFamily =
  | "neutral-dark"
  | "neutral-light"
  | "neutral-mid"
  | "blue"
  | "green"
  | "warm-earth"
  | "amber"
  | "purple"
  | "red";

export interface VisualProfileColorRole {
  hex: string;
  coveragePercent: number;
  saturation: number;
  luminance: number;
  lightness: number;
  hue: number;
  family: ColorFamily;
}

export interface VisualProfileColorSummary {
  temperature: "warm" | "cool" | "neutral" | "mixed";
  saturationLevel: "muted" | "balanced" | "high";
  contrastProfile: "strong" | "moderate" | "needs-work";
  backgroundStyle: "light" | "dark" | "mixed";
  surfaceStyle: "flat" | "elevated-cards" | "bordered-surfaces" | "minimal";
  brandColors: string[];
}

export interface VisualProfileTypographySummary {
  textElementCount: number;
  measuredFontSizeCount: number;
  headingSizes: number[];
  bodySizes: number[];
  buttonSizes: number[];
  headingWeights: number[];
  bodyWeights: number[];
  largestHeadingPx?: number;
  medianBodyPx?: number;
  medianButtonPx?: number;
  headingToBodyRatio?: number;
  fontCharacteristics?: string;
  hierarchyAssessment?: "strong" | "moderate" | "weak" | "unmeasured";
}

export interface VisualProfileComponentTokens {
  buttonCount: number;
  cardCount: number;
  inputCount: number;
  navCount: number;
  imageCount?: number;
  illustrationCount?: number;
  buttonHeights: number[];
  buttonRadii: number[];
  buttonPaddings: number[];
  cardRadii: number[];
  cardPaddings: number[];
  inputHeights: number[];
  inputRadii: number[];
  ctaLabels: string[];
  borderUsage?: "none" | "subtle" | "heavy";
  spacingDensity?: "spacious" | "balanced" | "compact";
  layoutDensity?: "open" | "balanced" | "dense";
  ctaProminence?: "distinct" | "competing" | "subdued" | "none";
  navigationStyle?: "clean-topbar" | "dense-bar" | "minimal" | "absent";
}

export interface VisualProfileBrandCandidate {
  elementId: string;
  name: string;
  region: string;
  x: number;
  y: number;
  width: number;
  height: number;
  widthPercentOfCanvas: number;
  effectiveBackgroundHex?: string;
  foregroundHex?: string;
  measuredContrastRatio?: number;
  detectionBasis: "explicit-logo-role" | "header-image-mark" | "header-nav-brand";
}

export type PageContentTone =
  | "calm"
  | "technical"
  | "editorial"
  | "aspirational"
  | "clinical"
  | "playful"
  | "commercial"
  | "neutral";

export type DetectedPageType =
  | "saas-dashboard"
  | "landing-page"
  | "article-editorial"
  | "storefront"
  | "portfolio"
  | "form-app"
  | "unknown";

export interface VisualProfileContextSignals {
  pageTitle?: string;
  headings: string[];
  ctaLabels: string[];
  recognizedTextCount: number;
  keywordMatches: Partial<Record<VisualStyleArchetype, string[]>>;
  contentTone?: PageContentTone;
  pageType?: DetectedPageType;
  industrySignals?: string[];
  visualComplexity?: "low" | "moderate" | "high";
}

export interface VisualProfileSnapshot {
  source: "figma" | "website" | "screenshot";
  width: number;
  height: number;
  elementCount: number;
  canvasBackgroundHex: string;
  surfaceColorHex?: string;
  primaryTextColorHex?: string;
  accentColorHex?: string;
  dominantColors: VisualProfileColorRole[];
  colorProfile?: VisualProfileColorSummary;
  typography: VisualProfileTypographySummary;
  components: VisualProfileComponentTokens;
  regions: string[];
  brandLogoCandidate?: VisualProfileBrandCandidate;
  contextSignals: VisualProfileContextSignals;
  ocrAvailable: boolean;
  confidence: number;
  evidenceLimitations: string[];
}

export interface ColorTokenSpec {
  role: "Primary" | "Secondary" | "Surface" | "Background" | "Text" | "Muted Text" | "Accent" | "CTA";
  hex: string;
  semanticRole: string;
  reason: string;
  contrastAgainstBg?: string;
  contrastRatio?: number;
}

export interface SuggestedColorPalette {
  name: string;
  background: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  primaryAccent: string;
  primaryAccentText: string;
  secondaryAccent?: string;
  ctaBackground?: string;
  ctaText?: string;
  borderSubtle: string;
  rolesSummary: string;
  keepCurrentPalette?: boolean;
  tokens?: ColorTokenSpec[];
}

export interface TypographyDirectionSpec {
  recommendedHeadingSize: number;
  recommendedBodySize: number;
  recommendedButtonSize: number;
  headingScaleRatio: number;
  headingWeight: number;
  bodyWeight: number;
  hierarchyRule: string;
  headingStyle?: string;
  bodyStyle?: string;
  uiTextStyle?: string;
  weightStrategy?: string;
  lineHeightStrategy?: string;
  scaleStrategy?: string;
  fontPairingSuggestion?: string;
  keepCurrentTypography?: boolean;
}

export interface ComponentStyleDirectionSpec {
  targetComponent: "button" | "card" | "input" | "navigation" | "cta" | "global";
  borderRadius?: number;
  padding?: number;
  minHeightPx?: number;
  borderTreatment?: string;
  shadowTreatment?: string;
  spacingNote?: string;
  strategyNote?: string;
  focusTreatment?: string;
  densityNote?: string;
  activeStateNote?: string;
}

export interface BrandLogoDirectionSpec {
  detectedElementId: string;
  detectedPlacement: string;
  measuredScaleNote: string;
  contrastStatus: string;
  surfaceCompatibility: "light-and-dark" | "light-only" | "dark-only" | "unknown";
  guidance: string[];
  complexityAssessment?: string;
  colorRelationship?: string;
  wordmarkIconRelationship?: string;
  whitespaceNote?: string;
  alignmentNote?: string;
  visualWeightNote?: string;
  advisoryActions?: string[];
}

export interface VisualStyleDirectionSpec {
  archetype: VisualStyleArchetype;
  fitSignals: string[];
}

export interface AdvisorRationaleBreakdown {
  observation: string;
  whyItMatters: string;
  recommendedDirection: string;
  expectedEffect: string;
}

export interface RecommendedVisualSystem {
  id: string;
  visualDirection: VisualStyleArchetype;
  visualDirectionSummary: string;
  palette: SuggestedColorPalette;
  typography: TypographyDirectionSpec;
  components: ComponentStyleDirectionSpec[];
  brandLogo?: BrandLogoDirectionSpec;
  constraintsVerified: {
    minBodyContrastRatio: number;
    minCtaContrastRatio: number;
    minInteractiveHeightPx: number;
  };
}

export interface VisualDirectionAlternative {
  id: string;
  label: string;
  isPrimaryRecommended: boolean;
  archetype: VisualStyleArchetype;
  archetypeLabel: string;
  palette: SuggestedColorPalette;
  summary: string;
  whenToChoose: string;
  visualSystem: RecommendedVisualSystem;
}

export interface DesignRecommendation {
  id: string;
  category: DesignRecommendationCategory;
  measuredEvidence: string;
  currentState: string;
  problem: string;
  recommendation: string;
  rationale: string;
  advisorBreakdown?: AdvisorRationaleBreakdown;
  suggestedPalette?: SuggestedColorPalette;
  typographyDirection?: TypographyDirectionSpec;
  visualDirection?: VisualStyleDirectionSpec;
  componentDirection?: ComponentStyleDirectionSpec[];
  brandLogoDirection?: BrandLogoDirectionSpec;
  affectedRegions: string[];
  affectedElementIds: string[];
  sourceIssueIds: string[];
  confidence: number;
  confidenceTier?: ConfidenceTier;
}

export interface DesignRecommendationRequest {
  auditId: string;
  projectId: string;
  source: "figma" | "website" | "screenshot";
  issues: AuditIssue[];
  document?: EditorDocument;
  pageTitle?: string;
}

export interface DesignRecommendationSet {
  auditId: string;
  projectId: string;
  source: "figma" | "website" | "screenshot";
  archetype?: VisualStyleArchetype;
  archetypeLabel?: string;
  archetypeConfidence?: number;
  archetypeConfidenceTier?: ConfidenceTier;
  whyThisDirection?: string;
  advisorRationale?: AdvisorRationaleBreakdown;
  designGoals?: DesignGoalScore[];
  strengths?: string[];
  avoid?: string[];
  alternatives?: VisualDirectionAlternative[];
  keepCurrentDesignRecommended?: boolean;
  currentProfile: VisualProfileSnapshot;
  recommendations: DesignRecommendation[];
  recommendedVisualSystem: RecommendedVisualSystem;
  provider: {
    id: string;
    mode: "deterministic" | "hybrid-ai-enriched";
  };
  limitations: string[];
  generatedAt: string;
}
