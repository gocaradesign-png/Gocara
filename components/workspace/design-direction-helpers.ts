import { buildDocumentFromSelectedAiChanges } from "../../lib/ai/ai-visual-redesign-planner.ts";
import type {
  AiRedesignChangeCategory,
  PlannedAiRedesignChange,
} from "../../lib/domain/ai-visual-redesign.ts";
import type { AuditIssue } from "../../lib/domain/audit.ts";
import {
  compileVisualSystemPatches,
  type RecommendationCategoryIds,
  type VisualSystemCompileResult,
  type VisualSystemPreviewCategory,
} from "../../lib/audit/visual-system-compiler.ts";
import {
  createDesignSnapshot,
  type DesignArtifactSnapshot,
  type DualPaneFixItem,
} from "../../lib/workspace/dual-pane-helpers.ts";
import type {
  AdvisorRationaleBreakdown,
  BrandLogoDirectionSpec,
  ComponentStyleDirectionSpec,
  ConfidenceTier,
  DesignGoalScore,
  DesignRecommendation,
  DesignRecommendationCategory,
  DesignRecommendationSet,
  RecommendedVisualSystem,
  SuggestedColorPalette,
  TypographyDirectionSpec,
  VisualDirectionAlternative,
  VisualProfileSnapshot,
  VisualStyleArchetype,
} from "../../lib/domain/design-recommendation.ts";
import type { EditorDocument, ScreenshotSource } from "../../lib/domain/index.ts";

export interface PaletteSwatchItem {
  role: string;
  hex: string;
}

export interface ColorDirectionViewModel {
  card: DesignRecommendation;
  currentSwatches: PaletteSwatchItem[];
  recommendedSwatches: PaletteSwatchItem[];
  recommendedRolesSummary: string;
  verifiedContrastText: string;
}

export interface TypographyDirectionViewModel {
  card: DesignRecommendation;
  spec: TypographyDirectionSpec;
  currentHeadingPx?: number;
  currentBodyPx?: number;
  currentButtonPx?: number;
  currentScaleRatio?: number;
}

export interface VisualStyleViewModel {
  card: DesignRecommendation;
  archetype: VisualStyleArchetype;
  archetypeLabel: string;
  fitSignals: string[];
}

export interface ComponentStyleViewModel {
  card: DesignRecommendation;
  items: ComponentStyleDirectionSpec[];
}

export interface BrandLogoViewModel {
  card: DesignRecommendation;
  spec: BrandLogoDirectionSpec;
}

export type DesignDirectionStatus = "loading" | "error" | "empty" | "ready";

export interface DesignDirectionViewModel {
  status: DesignDirectionStatus;
  errorMessage?: string;
  isLowConfidence: boolean;
  confidencePercent: number;
  confidenceTier: ConfidenceTier;
  archetype?: VisualStyleArchetype;
  archetypeLabel?: string;
  whyThisDirection?: string;
  advisorRationale?: AdvisorRationaleBreakdown;
  designGoals: DesignGoalScore[];
  strengths: string[];
  avoid: string[];
  alternatives: VisualDirectionAlternative[];
  keepCurrentDesignRecommended?: boolean;
  lowConfidenceNotice?: string;
  limitations: string[];
  colorDirection?: ColorDirectionViewModel;
  typographyDirection?: TypographyDirectionViewModel;
  visualStyle?: VisualStyleViewModel;
  componentStyle?: ComponentStyleViewModel;
  brandLogoDirection?: BrandLogoViewModel;
  hasAnyCard: boolean;
  recommendedVisualSystem?: RecommendedVisualSystem;
  providerLabel?: string;
}

export interface VisualSystemPreviewBundle {
  category: VisualSystemPreviewCategory;
  compileResult: VisualSystemCompileResult;
  beforeSnapshot: DesignArtifactSnapshot;
  afterSnapshot: DesignArtifactSnapshot;
}

export const PREVIEW_CATEGORY_OPTIONS: Array<{
  id: VisualSystemPreviewCategory;
  label: string;
}> = [
  { id: "full-system", label: "Full System" },
  { id: "color", label: "Color" },
  { id: "typography", label: "Typography" },
  { id: "components", label: "Components" },
];

export function buildVisualSystemPreviewBundle(params: {
  visualSystem: RecommendedVisualSystem;
  projectName: string;
  baseDocument: EditorDocument;
  baselineDocument?: EditorDocument;
  baselineImageSrc?: string;
  currentSnapshot?: DesignArtifactSnapshot;
  existingFixes: ReadonlyArray<DualPaneFixItem>;
  category: VisualSystemPreviewCategory;
  recommendationIds?: RecommendationCategoryIds;
}): VisualSystemPreviewBundle {
  const beforeSnapshot =
    params.currentSnapshot &&
    !(params.baselineImageSrc && params.currentSnapshot.document.source === "figma")
      ? params.currentSnapshot
      : createDesignSnapshot(
          params.currentSnapshot?.document ?? params.baseDocument,
          params.projectName,
          params.currentSnapshot?.appliedChangeIds ?? [],
          params.currentSnapshot?.appliedChangesSummary ?? [],
          params.currentSnapshot?.revision ?? 0,
          params.baselineDocument ??
            params.currentSnapshot?.baselineDocument ??
            params.baseDocument,
          params.baselineImageSrc,
        );

  const compileResult = compileVisualSystemPatches(
    params.visualSystem,
    beforeSnapshot.document,
    params.existingFixes,
    {
      category: params.category,
      ...(params.recommendationIds ? { recommendationIds: params.recommendationIds } : {}),
    },
  );

  const mergedSummaries = [...beforeSnapshot.appliedChangesSummary];
  for (const ch of compileResult.structuredChanges) {
    const idx = mergedSummaries.findIndex(
      (s) => s.elementId === ch.elementId && s.propertyPath === ch.propertyPath,
    );
    if (idx >= 0) {
      mergedSummaries[idx] = { ...ch, originalValue: mergedSummaries[idx]!.originalValue };
    } else {
      mergedSummaries.push(ch);
    }
  }

  const afterSnapshot = createDesignSnapshot(
    compileResult.document,
    params.projectName,
    beforeSnapshot.appliedChangeIds,
    mergedSummaries,
    beforeSnapshot.revision + 1,
    params.baselineDocument ?? beforeSnapshot.baselineDocument ?? beforeSnapshot.document,
    params.baselineImageSrc,
  );

  return {
    category: params.category,
    compileResult,
    beforeSnapshot,
    afterSnapshot,
  };
}

export const ARCHETYPE_DISPLAY_LABELS: Record<VisualStyleArchetype, string> = {
  minimal: "Minimal",
  editorial: "Editorial",
  premium: "Premium / Luxury",
  "modern-saas": "Modern SaaS",
  "organic-natural": "Organic / Natural",
  "corporate-financial": "Corporate / Financial",
  "creative-portfolio": "Creative / Portfolio",
  ecommerce: "E-commerce",
  "healthcare-trust": "Healthcare / Trust",
  education: "Education",
  luxury: "Premium / Luxury",
  playful: "Playful",
  "bold-experimental": "Bold / Experimental",
};

export const COMPONENT_DISPLAY_LABELS: Record<
  ComponentStyleDirectionSpec["targetComponent"],
  string
> = {
  button: "Buttons",
  card: "Cards",
  input: "Inputs",
  navigation: "Navigation",
  cta: "Primary CTA",
  global: "Global Surface",
};

export function mapWorkspaceSourceToRecommendationSource(
  documentSource: EditorDocument["source"],
  inputSource?: ScreenshotSource,
): "figma" | "website" | "screenshot" {
  if (documentSource === "figma" || inputSource === "figma-capture") return "figma";
  if (
    documentSource === "website-dom" ||
    documentSource === "website-raster" ||
    inputSource === "website-capture"
  ) {
    return "website";
  }
  return "screenshot";
}

/**
 * Strips heavy raw HTML/CSS captures so POST /api/design-recommendations stays fast and bounded.
 */
export function buildDesignRecommendationApiRequest(params: {
  projectId: string;
  auditId: string;
  source: "figma" | "website" | "screenshot";
  document: EditorDocument;
  issues: AuditIssue[];
  pageTitle?: string;
}) {
  const recon = params.document.reconstruction;
  const lightweightReconstruction = recon
    ? {
        source: recon.source,
        confidence: recon.confidence,
        extractedElementCount: recon.extractedElementCount,
        method: recon.method,
        ...(recon.pageTitle ? { pageTitle: recon.pageTitle } : {}),
        ...(recon.elementRoles ? { elementRoles: recon.elementRoles } : {}),
        ...(recon.sourceTags ? { sourceTags: recon.sourceTags } : {}),
        ...(recon.elementBackdrops ? { elementBackdrops: recon.elementBackdrops } : {}),
      }
    : undefined;

  return {
    projectId: params.projectId,
    auditId: params.auditId,
    source: params.source,
    ...(params.pageTitle ? { pageTitle: params.pageTitle } : {}),
    issues: params.issues.slice(0, 50),
    document: {
      id: params.document.id,
      ...(params.document.source ? { source: params.document.source } : {}),
      width: params.document.width,
      height: params.document.height,
      backgroundColor: params.document.backgroundColor,
      elements: params.document.elements.slice(0, 200),
      ...(lightweightReconstruction ? { reconstruction: lightweightReconstruction } : {}),
    },
  };
}

function buildCurrentPaletteSwatches(profile: VisualProfileSnapshot): PaletteSwatchItem[] {
  const items: PaletteSwatchItem[] = [
    { role: "Canvas", hex: profile.canvasBackgroundHex },
  ];
  if (profile.surfaceColorHex) {
    items.push({ role: "Surface", hex: profile.surfaceColorHex });
  }
  if (profile.primaryTextColorHex) {
    items.push({ role: "Text", hex: profile.primaryTextColorHex });
  }
  if (profile.accentColorHex) {
    items.push({ role: "Accent", hex: profile.accentColorHex });
  }
  if (items.length < 3) {
    for (const c of profile.dominantColors) {
      if (items.some((item) => item.hex === c.hex)) continue;
      items.push({ role: `${c.coveragePercent}% area`, hex: c.hex });
      if (items.length >= 4) break;
    }
  }
  return items;
}

function buildRecommendedPaletteSwatches(palette: SuggestedColorPalette): PaletteSwatchItem[] {
  return [
    { role: "Background", hex: palette.background },
    { role: "Surface", hex: palette.surface },
    { role: "Primary Text", hex: palette.textPrimary },
    { role: "Accent", hex: palette.primaryAccent },
    { role: "Border", hex: palette.borderSubtle },
  ];
}

function findByCategory(
  recommendations: ReadonlyArray<DesignRecommendation>,
  category: DesignRecommendationCategory,
): DesignRecommendation | undefined {
  return recommendations.find((rec) => rec.category === category);
}

export function buildDesignDirectionViewModel(params: {
  isLoading: boolean;
  errorMessage?: string | null;
  data?: DesignRecommendationSet | null;
}): DesignDirectionViewModel {
  if (params.isLoading) {
    return {
      status: "loading",
      isLowConfidence: false,
      confidencePercent: 0,
      confidenceTier: "low",
      designGoals: [],
      strengths: [],
      avoid: [],
      alternatives: [],
      limitations: [],
      hasAnyCard: false,
    };
  }

  if (params.errorMessage) {
    return {
      status: "error",
      errorMessage: params.errorMessage,
      isLowConfidence: false,
      confidencePercent: 0,
      confidenceTier: "low",
      designGoals: [],
      strengths: [],
      avoid: [],
      alternatives: [],
      limitations: [],
      hasAnyCard: false,
    };
  }

  const data = params.data;
  if (!data || !Array.isArray(data.recommendations) || data.recommendations.length === 0) {
    return {
      status: "empty",
      isLowConfidence: false,
      confidencePercent: 0,
      confidenceTier: "low",
      designGoals: [],
      strengths: [],
      avoid: [],
      alternatives: [],
      limitations: data?.limitations ?? [],
      hasAnyCard: false,
    };
  }

  const rawConfidence = data.archetypeConfidence ?? data.currentProfile?.confidence ?? 0;
  const confidencePercent = Math.round(rawConfidence * 100);
  const confidenceTier: ConfidenceTier =
    data.archetypeConfidenceTier ??
    (rawConfidence >= 0.72 ? "high" : rawConfidence >= 0.45 ? "medium" : "low");
  const isLowConfidence = rawConfidence < 0.45;
  const lowConfidenceNotice = isLowConfidence
    ? "Conservative direction: limited structural or text signals were extractable from this input, so recommendations avoid aggressive style assumptions."
    : undefined;

  const colorCard = findByCategory(data.recommendations, "color-direction");
  const typoCard = findByCategory(data.recommendations, "typography-direction");
  const styleCard = findByCategory(data.recommendations, "visual-style");
  const componentCard = findByCategory(data.recommendations, "component-style");
  const brandCard = findByCategory(data.recommendations, "brand-logo-direction");

  const colorDirection =
    colorCard && colorCard.suggestedPalette
      ? {
          card: colorCard,
          currentSwatches: buildCurrentPaletteSwatches(data.currentProfile),
          recommendedSwatches: buildRecommendedPaletteSwatches(colorCard.suggestedPalette),
          recommendedRolesSummary: colorCard.suggestedPalette.rolesSummary,
          verifiedContrastText: `${data.recommendedVisualSystem.constraintsVerified.minBodyContrastRatio}:1 body · ${data.recommendedVisualSystem.constraintsVerified.minCtaContrastRatio}:1 CTA`,
        }
      : undefined;

  const typographyDirection =
    typoCard && typoCard.typographyDirection
      ? {
          card: typoCard,
          spec: typoCard.typographyDirection,
          currentHeadingPx: data.currentProfile.typography.largestHeadingPx,
          currentBodyPx: data.currentProfile.typography.medianBodyPx,
          currentButtonPx: data.currentProfile.typography.medianButtonPx,
          currentScaleRatio: data.currentProfile.typography.headingToBodyRatio,
        }
      : undefined;

  const visualStyle =
    styleCard && styleCard.visualDirection
      ? {
          card: styleCard,
          archetype: styleCard.visualDirection.archetype,
          archetypeLabel:
            ARCHETYPE_DISPLAY_LABELS[styleCard.visualDirection.archetype] ??
            styleCard.visualDirection.archetype,
          fitSignals: styleCard.visualDirection.fitSignals,
        }
      : undefined;

  const componentItems = (componentCard?.componentDirection ?? []).filter(
    (item) => item && item.targetComponent,
  );
  const componentStyle =
    componentCard && componentItems.length > 0
      ? {
          card: componentCard,
          items: componentItems,
        }
      : undefined;

  const brandLogoDirection =
    brandCard && brandCard.brandLogoDirection
      ? {
          card: brandCard,
          spec: brandCard.brandLogoDirection,
        }
      : undefined;

  const hasAnyCard = Boolean(
    colorDirection || typographyDirection || visualStyle || componentStyle || brandLogoDirection,
  );

  return {
    status: hasAnyCard ? "ready" : "empty",
    isLowConfidence,
    confidencePercent,
    confidenceTier,
    archetype: data.archetype ?? visualStyle?.archetype,
    archetypeLabel: data.archetypeLabel ?? visualStyle?.archetypeLabel,
    ...(data.whyThisDirection ? { whyThisDirection: data.whyThisDirection } : {}),
    ...(data.advisorRationale ? { advisorRationale: data.advisorRationale } : {}),
    designGoals: data.designGoals ?? [],
    strengths: data.strengths ?? [],
    avoid: data.avoid ?? [],
    alternatives: data.alternatives ?? [],
    ...(data.keepCurrentDesignRecommended !== undefined
      ? { keepCurrentDesignRecommended: data.keepCurrentDesignRecommended }
      : {}),
    ...(lowConfidenceNotice ? { lowConfidenceNotice } : {}),
    limitations: data.limitations ?? [],
    ...(colorDirection ? { colorDirection } : {}),
    ...(typographyDirection ? { typographyDirection } : {}),
    ...(visualStyle ? { visualStyle } : {}),
    ...(componentStyle ? { componentStyle } : {}),
    ...(brandLogoDirection ? { brandLogoDirection } : {}),
    hasAnyCard,
    recommendedVisualSystem: data.recommendedVisualSystem,
    providerLabel:
      data.provider?.mode === "hybrid-ai-enriched"
        ? "Hybrid Deterministic + AI Advisor"
        : data.provider?.mode === "deterministic"
          ? "Deterministic Design Advisor"
          : data.provider?.id,
  };
}

export type AiRedesignUiGroupId =
  | "color"
  | "typography"
  | "components"
  | "layout"
  | "accessibility";

export const AI_REDESIGN_UI_GROUPS: Array<{
  id: AiRedesignUiGroupId;
  label: string;
}> = [
  { id: "color", label: "Color" },
  { id: "typography", label: "Typography" },
  { id: "components", label: "Components" },
  { id: "layout", label: "Layout" },
  { id: "accessibility", label: "Accessibility" },
];

export function mapAiChangeCategoryToUiGroup(category: AiRedesignChangeCategory): AiRedesignUiGroupId {
  if (category === "accessibility") return "accessibility";
  if (category === "color") return "color";
  if (category === "typography" || category === "hierarchy") return "typography";
  if (category === "layout" || category === "spacing") return "layout";
  return "components";
}

export function buildAiVisualRedesignApiRequest(params: {
  projectId: string;
  projectName: string;
  auditId: string;
  inputType: "figma" | "website" | "screenshot";
  document: EditorDocument;
  issues: AuditIssue[];
  existingFixes: DualPaneFixItem[];
  selectedVisualSystem: RecommendedVisualSystem;
  selectedDirectionLabel: string;
  whyThisDirection?: string;
  alternativeId?: string;
  designGoals: DesignGoalScore[];
  pageTitle?: string;
  sourceLabel?: string;
}) {
  const recon = params.document.reconstruction;
  const lightweightRecon = recon
    ? {
        source: recon.source,
        confidence: recon.confidence,
        extractedElementCount: recon.extractedElementCount,
        method: recon.method,
        ...(recon.pageTitle ? { pageTitle: recon.pageTitle } : {}),
        ...(recon.elementRoles ? { elementRoles: recon.elementRoles } : {}),
        ...(recon.borderColors ? { borderColors: recon.borderColors } : {}),
        ...(recon.sourceTags ? { sourceTags: recon.sourceTags } : {}),
        ...(recon.elementBackdrops ? { elementBackdrops: recon.elementBackdrops } : {}),
      }
    : undefined;

  return {
    projectId: params.projectId,
    auditId: params.auditId,
    inputType: params.inputType,
    document: {
      id: params.document.id,
      ...(params.document.source ? { source: params.document.source } : {}),
      width: params.document.width,
      height: params.document.height,
      backgroundColor: params.document.backgroundColor,
      elements: params.document.elements.slice(0, 200),
      ...(lightweightRecon ? { reconstruction: lightweightRecon } : {}),
    },
    issues: params.issues.slice(0, 30),
    existingFixes: params.existingFixes.slice(0, 30),
    selectedVisualSystem: params.selectedVisualSystem,
    selectedDirection: {
      ...(params.alternativeId ? { alternativeId: params.alternativeId } : {}),
      label: params.selectedDirectionLabel,
      archetype: params.selectedVisualSystem.visualDirection,
      paletteRolesSummary: params.selectedVisualSystem.palette.rolesSummary,
      ...(params.whyThisDirection ? { whyThisDirection: params.whyThisDirection } : {}),
    },
    designGoals: params.designGoals.slice(0, 4),
    pageMetadata: {
      projectName: params.projectName,
      ...(params.pageTitle ? { pageTitle: params.pageTitle } : {}),
      ...(params.sourceLabel ? { sourceLabel: params.sourceLabel } : {}),
      width: params.document.width,
      height: params.document.height,
    },
  };
}

export function buildAiRedesignPreviewSnapshots(params: {
  projectName: string;
  baseDocument: EditorDocument;
  baselineDocument?: EditorDocument;
  baselineImageSrc?: string;
  currentSnapshot?: DesignArtifactSnapshot;
  acceptedChanges: ReadonlyArray<PlannedAiRedesignChange>;
  keptChangeIds: ReadonlySet<string>;
}): {
  beforeSnapshot: DesignArtifactSnapshot;
  afterSnapshot: DesignArtifactSnapshot;
  keptChanges: PlannedAiRedesignChange[];
} {
  const beforeSnapshot =
    params.currentSnapshot &&
    !(params.baselineImageSrc && params.currentSnapshot.document.source === "figma")
      ? params.currentSnapshot
      : createDesignSnapshot(
          params.currentSnapshot?.document ?? params.baseDocument,
          params.projectName,
          params.currentSnapshot?.appliedChangeIds ?? [],
          params.currentSnapshot?.appliedChangesSummary ?? [],
          params.currentSnapshot?.revision ?? 0,
          params.baselineDocument ??
            params.currentSnapshot?.baselineDocument ??
            params.baseDocument,
          params.baselineImageSrc,
        );

  const keptChanges = params.acceptedChanges.filter(
    (c) => c.status === "accepted" && params.keptChangeIds.has(c.id),
  );
  const redesignedDoc = buildDocumentFromSelectedAiChanges(beforeSnapshot.document, keptChanges);
  const mergedSummaries = [...beforeSnapshot.appliedChangesSummary];
  for (const ch of keptChanges) {
    if (!ch.structuredChange) continue;
    const idx = mergedSummaries.findIndex(
      (s) =>
        s.elementId === ch.structuredChange!.elementId &&
        s.propertyPath === ch.structuredChange!.propertyPath,
    );
    if (idx >= 0) {
      mergedSummaries[idx] = {
        ...ch.structuredChange,
        originalValue: mergedSummaries[idx]!.originalValue,
      };
    } else {
      mergedSummaries.push(ch.structuredChange);
    }
  }

  const afterSnapshot = createDesignSnapshot(
    redesignedDoc,
    params.projectName,
    beforeSnapshot.appliedChangeIds,
    mergedSummaries,
    beforeSnapshot.revision + 1,
    params.baselineDocument ?? beforeSnapshot.baselineDocument ?? beforeSnapshot.document,
    params.baselineImageSrc,
  );

  return {
    beforeSnapshot,
    afterSnapshot,
    keptChanges,
  };
}
