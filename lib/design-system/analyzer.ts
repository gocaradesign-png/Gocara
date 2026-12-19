import { computeFigmaDocumentHash } from "../figma/sync-status.ts";
import type {
  DesignSystemSnapshot,
  PageDesignSnapshot,
} from "../domain/design-system.ts";
import type { DesignArtifactSnapshot, DesignValidationReport } from "../workspace/dual-pane-helpers.ts";
import { getPageEffectiveScore, type WebsitePageAuditEntry } from "../workspace/website-multi-page.ts";
import { analyzeStructuralPatterns, extractDesignSystemComponents } from "./components.ts";
import { evaluateConsistencyAndRecommendations } from "./consistency.ts";
import { extractDesignSystemTokens } from "./tokens.ts";

const INSUFFICIENT_SCREENS_MESSAGE =
  "Add more screens to unlock Design System Intelligence.";

const ANALYSIS_CACHE = new Map<string, DesignSystemSnapshot>();
const MAX_CACHE_ENTRIES = 24;

export function buildPageSnapshotsFromWorkspace(params: {
  websitePages: ReadonlyArray<WebsitePageAuditEntry>;
  activePageId?: string | null;
  activeUpdatedDesign?: DesignArtifactSnapshot | null;
  activeApprovedDesign?: DesignArtifactSnapshot | null;
  activeValidationReport?: DesignValidationReport | null;
  activeBaselineScore?: number;
  activeAuditIssuesCount?: number;
  activeSourceLabel?: string;
}): PageDesignSnapshot[] {
  const audited = params.websitePages.filter((p) => p.status === "audited");

  if (audited.length === 0) {
    const activeDoc = (params.activeApprovedDesign ?? params.activeUpdatedDesign)?.document;
    if (!activeDoc) return [];
    const effective =
      params.activeValidationReport?.validatedScore ?? params.activeBaselineScore ?? 0;
    return [
      {
        pageId: params.activePageId ?? activeDoc.id,
        title: params.activeSourceLabel || "Current Screen",
        route: "/",
        source: activeDoc.source ?? "manual",
        viewport: { width: activeDoc.width, height: activeDoc.height },
        document: activeDoc,
        baselineScore: params.activeBaselineScore ?? effective,
        effectiveScore: effective,
        auditIssuesCount: params.activeAuditIssuesCount ?? 0,
        hasApprovedDesign: Boolean(params.activeApprovedDesign),
        isValidated: Boolean(params.activeValidationReport),
      },
    ];
  }

  return audited.map((page) => {
    const isActive = page.id === params.activePageId;
    const chosenSnapshot = isActive
      ? (params.activeApprovedDesign ?? params.activeUpdatedDesign ?? page.approvedDesign ?? page.updatedDesign)
      : (page.approvedDesign ?? page.updatedDesign);
    const chosenValidation = isActive ? params.activeValidationReport ?? page.validationReport : page.validationReport;
    const effectiveScore =
      chosenValidation?.validatedScore ?? getPageEffectiveScore(page) ?? page.baselineScore;

    return {
      pageId: page.id,
      title: page.title,
      route: page.route,
      url: page.url,
      source: chosenSnapshot.document.source ?? "website-dom",
      viewport: {
        width: chosenSnapshot.document.width,
        height: chosenSnapshot.document.height,
      },
      document: chosenSnapshot.document,
      baselineScore: page.baselineScore,
      effectiveScore,
      auditIssuesCount: page.auditIssues.length,
      hasApprovedDesign: Boolean(isActive ? params.activeApprovedDesign : page.approvedDesign),
      isValidated: Boolean(chosenValidation),
    };
  });
}

export function computeDesignSystemVersionHash(
  pages: ReadonlyArray<PageDesignSnapshot>,
): string {
  const signatureParts = pages.map(
    (p) =>
      `${p.pageId}:${p.effectiveScore}:${p.hasApprovedDesign ? 1 : 0}:${computeFigmaDocumentHash(p.document)}`,
  );
  // Deterministic lightweight fingerprint
  let hash = 2166136261;
  const joined = signatureParts.join("|");
  for (let i = 0; i < joined.length; i += 1) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `ds-${pages.length}-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * Runs deterministic cross-page Design System extraction, component clustering,
 * structural pattern analysis, explainable Consistency Score calculation,
 * and evidence-backed recommendations.
 */
export function analyzeProjectDesignSystem(params: {
  projectId: string;
  projectName: string;
  pages: ReadonlyArray<PageDesignSnapshot>;
  analyzedAt?: string;
}): DesignSystemSnapshot {
  const { projectId, projectName, pages } = params;
  const analyzedAt = params.analyzedAt ?? new Date().toISOString();
  const designVersionHash = computeDesignSystemVersionHash(pages);

  if (pages.length < 2) {
    return {
      version: "v1",
      projectId,
      projectName,
      status: "insufficient-screens",
      insufficientMessage: INSUFFICIENT_SCREENS_MESSAGE,
      designVersionHash,
      analyzedAt,
      pagesAnalyzed: pages.length,
      pages: [...pages],
      tokens: {
        colors: [],
        typography: [],
        spacing: [],
        radii: [],
        shadows: [],
        totalTokenCount: 0,
      },
      components: [],
      navigationConsistency: {
        kind: "navigation",
        status: "insufficient-evidence",
        confidence: "low",
        summary: INSUFFICIENT_SCREENS_MESSAGE,
        differences: [],
        perPage: [],
      },
      headerConsistency: {
        kind: "header",
        status: "insufficient-evidence",
        confidence: "low",
        summary: INSUFFICIENT_SCREENS_MESSAGE,
        differences: [],
        perPage: [],
      },
      footerConsistency: {
        kind: "footer",
        status: "insufficient-evidence",
        confidence: "low",
        summary: INSUFFICIENT_SCREENS_MESSAGE,
        differences: [],
        perPage: [],
      },
      pageTemplates: [],
      consistency: {
        overall: 0,
        color: 0,
        typography: 0,
        spacing: 0,
        components: 0,
        navigation: 0,
        accessibility: 0,
        explanations: {
          color: { category: "color", label: "Color", score: 0, issueCount: 0, summary: INSUFFICIENT_SCREENS_MESSAGE, evidence: [] },
          typography: { category: "typography", label: "Typography", score: 0, issueCount: 0, summary: INSUFFICIENT_SCREENS_MESSAGE, evidence: [] },
          spacing: { category: "spacing", label: "Spacing", score: 0, issueCount: 0, summary: INSUFFICIENT_SCREENS_MESSAGE, evidence: [] },
          components: { category: "components", label: "Components", score: 0, issueCount: 0, summary: INSUFFICIENT_SCREENS_MESSAGE, evidence: [] },
          navigation: { category: "navigation", label: "Navigation", score: 0, issueCount: 0, summary: INSUFFICIENT_SCREENS_MESSAGE, evidence: [] },
          accessibility: { category: "accessibility", label: "Accessibility", score: 0, issueCount: 0, summary: INSUFFICIENT_SCREENS_MESSAGE, evidence: [] },
        },
      },
      issues: [],
      recommendations: [],
      limitations: [INSUFFICIENT_SCREENS_MESSAGE],
    };
  }

  const cacheKey = `${projectId}::${projectName}::${designVersionHash}`;
  const cached = ANALYSIS_CACHE.get(cacheKey);
  if (cached) {
    return cached;
  }

  const tokens = extractDesignSystemTokens(pages);
  const components = extractDesignSystemComponents(pages);
  const structural = analyzeStructuralPatterns(pages);
  const evaluated = evaluateConsistencyAndRecommendations({
    pages,
    tokens,
    components,
    navigation: structural.navigation,
    header: structural.header,
    footer: structural.footer,
  });

  const limitations: string[] = [];
  const screenshotPagesCount = pages.filter((p) => p.source === "screenshot-reconstruction" || p.source === "website-raster").length;
  if (screenshotPagesCount > 0) {
    limitations.push(
      `${screenshotPagesCount} screen(s) came from raster/screenshot reconstruction: CSS font families and box-shadows cannot be reliably measured without DOM or Figma vector data.`,
    );
  }
  if (tokens.shadows.length === 0) {
    limitations.push("No explicit CSS shadow tokens extracted across analyzed pages.");
  }

  const result: DesignSystemSnapshot = {
    version: "v1",
    projectId,
    projectName,
    status: "complete",
    designVersionHash,
    analyzedAt,
    pagesAnalyzed: pages.length,
    pages: [...pages],
    tokens,
    components,
    navigationConsistency: structural.navigation,
    headerConsistency: structural.header,
    footerConsistency: structural.footer,
    pageTemplates: structural.templates,
    consistency: evaluated.consistency,
    issues: evaluated.issues,
    recommendations: evaluated.recommendations,
    limitations,
  };

  if (ANALYSIS_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = ANALYSIS_CACHE.keys().next().value;
    if (oldestKey) ANALYSIS_CACHE.delete(oldestKey);
  }
  ANALYSIS_CACHE.set(cacheKey, result);

  return result;
}
