import { computeWcagContrastRatio, normalizeHexUpper } from "../audit/dual-axis-engine.ts";
import type {
  ConsistencyCategoryExplanation,
  ConsistencyScoreCategory,
  CrossPageIssue,
  DesignSystemComponent,
  DesignSystemConsistencyReport,
  DesignSystemRecommendation,
  DesignSystemSnapshot,
  DesignSystemTokensSummary,
  GlobalPageFixPatch,
  PageComparisonDiff,
  PageDesignSnapshot,
  StructuralPatternSummary,
} from "../domain/design-system.ts";
import type { EditableElement } from "../domain/editor.ts";

function findElementInPages(
  pages: ReadonlyArray<PageDesignSnapshot>,
  pageId: string,
  elementId: string,
): EditableElement | undefined {
  return pages
    .find((p) => p.pageId === pageId)
    ?.document.elements.find((e) => e.id === elementId);
}

function passesContrastOrSafe(fg?: string, bg?: string): boolean {
  const f = normalizeHexUpper(fg);
  const b = normalizeHexUpper(bg);
  if (!f || !b) return true;
  return computeWcagContrastRatio(f, b) >= 4.5;
}

export function evaluateConsistencyAndRecommendations(params: {
  pages: ReadonlyArray<PageDesignSnapshot>;
  tokens: DesignSystemTokensSummary;
  components: ReadonlyArray<DesignSystemComponent>;
  navigation: StructuralPatternSummary;
  header: StructuralPatternSummary;
  footer: StructuralPatternSummary;
}): {
  consistency: DesignSystemConsistencyReport;
  issues: CrossPageIssue[];
  recommendations: DesignSystemRecommendation[];
} {
  const { pages, tokens, components, navigation, header, footer } = params;
  const issues: CrossPageIssue[] = [];
  const recommendations: DesignSystemRecommendation[] = [];

  const colorEvidence: string[] = [];
  const typographyEvidence: string[] = [];
  const spacingEvidence: string[] = [];
  const componentEvidence: string[] = [];
  const navigationEvidence: string[] = [];
  const accessibilityEvidence: string[] = [];

  // 1. Color drift: near-duplicate & conflicting colors
  const nearDupTokens = tokens.colors.filter((c) => c.classification === "near-duplicate");
  if (nearDupTokens.length > 0) {
    const sampleHexes = nearDupTokens.slice(0, 4).map((t) => t.hex);
    const affectedPages = [...new Set(nearDupTokens.flatMap((t) => t.pageIds))];
    const affectedPageTitles = [...new Set(nearDupTokens.flatMap((t) => t.pageTitles))];
    colorEvidence.push(`${nearDupTokens.length} near-duplicate colors detected (${sampleHexes.join(", ")}).`);
    issues.push({
      id: "ds-issue-color-near-dup",
      category: "color",
      severity: "low",
      title: "Near-duplicate colors across product tokens",
      problem: `${nearDupTokens.length} very similar hex colors (${sampleHexes.join(", ")}) appear without clear semantic separation.`,
      whyItMatters: "Accidental color drift fragments design tokens and increases CSS maintenance overhead.",
      affectedPages,
      affectedPageTitles,
      evidence: nearDupTokens.slice(0, 5).map(
        (t) => `${t.hex} (${t.role}, ${t.usageCount}× across ${t.pageTitles.join(", ")}) ≈ ${(t.nearDuplicates ?? []).join(", ")}`,
      ),
      recommendedFix: "Review and consolidate accidental near-identical colors into explicit semantic tokens.",
      confidence: affectedPages.length >= 2 ? "high" : "medium",
    });
  }

  const conflictingColors = tokens.colors.filter((c) => c.classification === "conflicting");
  if (conflictingColors.length > 0) {
    const affectedPages = [...new Set(conflictingColors.flatMap((t) => t.pageIds))];
    const affectedPageTitles = [...new Set(conflictingColors.flatMap((t) => t.pageTitles))];
    colorEvidence.push(`${conflictingColors.length} conflicting semantic role color values found.`);
    issues.push({
      id: "ds-issue-color-conflict",
      category: "color",
      severity: "medium",
      title: "Same component role uses conflicting colors across pages",
      problem: `Multiple distinct colors (${conflictingColors.map((c) => c.hex).slice(0, 4).join(", ")}) are assigned to matching component roles.`,
      whyItMatters: "Inconsistent brand and action colors weaken recognition across pages.",
      affectedPages,
      affectedPageTitles,
      evidence: conflictingColors.slice(0, 5).map(
        (t) => `${t.hex} used for ${t.role} on ${t.pageTitles.join(", ")}`,
      ),
      recommendedFix: "Align matching interactive and surface roles to one canonical color token.",
      confidence: affectedPages.length >= 2 ? "high" : "medium",
    });
  }

  // 2. Typography drift
  const driftingTypoRoles = [...new Set(tokens.typography.filter((t) => t.driftDetected).map((t) => t.role))];
  for (const role of driftingTypoRoles) {
    const roleVariants = tokens.typography.filter((t) => t.role === role);
    if (roleVariants.length <= 1) continue;
    const dominant = [...roleVariants].sort((a, b) => b.usageCount - a.usageCount)[0]!;
    const divergent = roleVariants.filter(
      (v) => v.fontSizePx !== dominant.fontSizePx || v.fontWeight !== dominant.fontWeight,
    );
    const affectedPages = [...new Set(roleVariants.flatMap((v) => v.pageIds))];
    const affectedPageTitles = [...new Set(roleVariants.flatMap((v) => v.pageTitles))];
    if (affectedPages.length < 2) continue;

    const evidenceLines = roleVariants.map(
      (v) => `${v.role}: ${v.fontSizePx}px / ${v.fontWeight} (${v.pageTitles.join(", ")})`,
    );
    typographyEvidence.push(`${role} has ${roleVariants.length} size/weight variations across ${affectedPages.length} pages.`);

    // Build non-destructive global typography recommendation patches
    const recId = `ds-rec-typo-${role.toLowerCase()}`;
    const patches: GlobalPageFixPatch[] = [];
    for (const page of pages) {
      for (const el of page.document.elements) {
        if (el.type !== "text") continue;
        const size = Math.round(el.fontSize ?? 16);
        const weight = Math.round(el.fontWeight ?? (size >= 22 ? 700 : 400));
        const inferredRole =
          size >= 30 ? "H1" : size >= 22 ? "H2" : size >= 18 ? "H3" : size >= 14 ? "Body" : "Caption";
        if (inferredRole !== role) continue;
        if (size === dominant.fontSizePx && weight === dominant.fontWeight) continue;

        if (size !== dominant.fontSizePx) {
          patches.push({
            pageId: page.pageId,
            pageTitle: page.title,
            elementId: el.id,
            elementLabel: el.text?.trim() || el.id,
            property: "fontSize",
            beforeValue: `${size}px`,
            afterValue: `${dominant.fontSizePx}px`,
            structuredChange: {
              elementId: el.id,
              elementLabel: el.text?.trim() || el.id,
              property: "fontSize",
              propertyPath: "style.fontSize",
              originalValue: `${size}px`,
              updatedValue: `${dominant.fontSizePx}px`,
              figmaCategory: "typography",
              figmaProperty: "fontSize",
              recommendationCategory: "typography",
              recommendationId: recId,
              reason: `Standardize ${role} typography to project baseline ${dominant.fontSizePx}px`,
            },
          });
        }
        if (weight !== dominant.fontWeight) {
          patches.push({
            pageId: page.pageId,
            pageTitle: page.title,
            elementId: el.id,
            elementLabel: el.text?.trim() || el.id,
            property: "fontWeight",
            beforeValue: String(weight),
            afterValue: String(dominant.fontWeight),
            structuredChange: {
              elementId: el.id,
              elementLabel: el.text?.trim() || el.id,
              property: "fontWeight",
              propertyPath: "style.fontWeight",
              originalValue: String(weight),
              updatedValue: String(dominant.fontWeight),
              figmaCategory: "typography",
              figmaProperty: "fontWeight",
              recommendationCategory: "typography",
              recommendationId: recId,
              reason: `Standardize ${role} weight to project baseline ${dominant.fontWeight}`,
            },
          });
        }
      }
    }

    issues.push({
      id: `ds-issue-typo-${role.toLowerCase()}`,
      category: "typography",
      severity: role === "H1" || role === "Body" ? "medium" : "low",
      title: `${role} typography drift across pages`,
      problem: `${role} uses ${roleVariants.length} distinct size/weight specs (${roleVariants.map((v) => `${v.fontSizePx}px/${v.fontWeight}`).join(", ")}).`,
      whyItMatters: "Repeated heading and body levels should share a predictable typographic scale so visual hierarchy holds across screens.",
      affectedPages,
      affectedPageTitles,
      evidence: evidenceLines,
      recommendedFix: `Standardize ${role} typography to ${dominant.fontSizePx}px / ${dominant.fontWeight}.`,
      confidence: divergent.length > 0 && affectedPages.length >= 2 ? "high" : "medium",
      ...(patches.length > 0 ? { recommendationId: recId } : {}),
    });

    if (patches.length > 0) {
      const targetPageIds = [...new Set(patches.map((p) => p.pageId))];
      const targetPageTitles = [...new Set(patches.map((p) => p.pageTitle))];
      recommendations.push({
        id: recId,
        title: `Standardize ${role} typography to ${dominant.fontSizePx}px / ${dominant.fontWeight}`,
        category: "typography",
        description: `Align ${patches.length} ${role} text property override(s) across ${targetPageTitles.join(", ")} to match the dominant project scale.`,
        rationale: `${dominant.usageCount} occurrences already use ${dominant.fontSizePx}px / ${dominant.fontWeight}.`,
        confidence: "high",
        expectedConsistencyImpact: "+6 to +12 pts Typography Consistency",
        affectedPages: targetPageIds,
        affectedPageTitles: targetPageTitles,
        currentVariantCount: roleVariants.length,
        recommendedVariantCount: 1,
        beforeSummary: roleVariants.map((v) => `${v.fontSizePx}px/${v.fontWeight}`).join(" vs "),
        afterSummary: `${dominant.fontSizePx}px / ${dominant.fontWeight}`,
        patches,
      });
    }
  }

  // 3. Spacing & Radius drift
  const spacingOutliers = tokens.spacing.filter((s) => s.isOutlier);
  if (spacingOutliers.length > 0) {
    const dominantSpacing = [...tokens.spacing]
      .filter((s) => !s.isOutlier)
      .sort((a, b) => b.usageCount - a.usageCount)[0];
    const affectedPages = [...new Set(spacingOutliers.flatMap((s) => s.pageIds))];
    const affectedPageTitles = [...new Set(spacingOutliers.flatMap((s) => s.pageTitles))];
    spacingEvidence.push(
      `Spacing outlier(s): ${spacingOutliers.map((s) => `${s.valuePx}px on ${s.pageTitles.join(", ")}`).join("; ")}`,
    );

    const recId = "ds-rec-spacing-standardize";
    const patches: GlobalPageFixPatch[] = [];
    if (dominantSpacing) {
      for (const outlier of spacingOutliers) {
        for (const pId of outlier.pageIds) {
          const page = pages.find((pg) => pg.pageId === pId);
          if (!page) continue;
          for (const el of page.document.elements) {
            if (el.padding !== undefined && Math.round(el.padding) === outlier.valuePx) {
              patches.push({
                pageId: page.pageId,
                pageTitle: page.title,
                elementId: el.id,
                elementLabel: el.text?.trim() || el.id,
                property: "padding",
                beforeValue: `${outlier.valuePx}px`,
                afterValue: `${dominantSpacing.valuePx}px`,
                structuredChange: {
                  elementId: el.id,
                  elementLabel: el.text?.trim() || el.id,
                  property: "padding",
                  propertyPath: "layout.padding",
                  originalValue: `${outlier.valuePx}px`,
                  updatedValue: `${dominantSpacing.valuePx}px`,
                  figmaCategory: "layout",
                  figmaProperty: "padding",
                  recommendationCategory: "components",
                  recommendationId: recId,
                  reason: `Align padding from outlier ${outlier.valuePx}px to dominant ${dominantSpacing.valuePx}px`,
                },
              });
            }
          }
        }
      }
    }

    issues.push({
      id: "ds-issue-spacing-drift",
      category: "spacing",
      severity: "low",
      title: "Page-level spacing drift detected",
      problem: `Outlier spacing value(s) (${spacingOutliers.map((s) => `${s.valuePx}px`).join(", ")}) deviate from dominant spacing tokens.`,
      whyItMatters: "Consistent card and section padding maintains visual rhythm across the product.",
      affectedPages,
      affectedPageTitles,
      evidence: spacingOutliers.map(
        (s) => `${s.valuePx}px (${s.contexts.join(", ")}) on ${s.pageTitles.join(", ")}`,
      ),
      recommendedFix: dominantSpacing
        ? `Align outlier padding to the dominant ${dominantSpacing.valuePx}px token.`
        : "Standardize repeated container padding across pages.",
      confidence: affectedPages.length >= 2 || spacingOutliers.length > 0 ? "medium" : "low",
      ...(patches.length > 0 ? { recommendationId: recId } : {}),
    });

    if (dominantSpacing && patches.length > 0) {
      recommendations.push({
        id: recId,
        title: `Align padding to dominant ${dominantSpacing.valuePx}px pattern`,
        category: "spacing",
        description: `Normalize ${patches.length} outlier padding element(s) to ${dominantSpacing.valuePx}px.`,
        rationale: `${dominantSpacing.valuePx}px is the dominant spacing token (${dominantSpacing.usageCount} uses).`,
        confidence: "medium",
        expectedConsistencyImpact: "+8 pts Spacing Consistency",
        affectedPages: [...new Set(patches.map((p) => p.pageId))],
        affectedPageTitles: [...new Set(patches.map((p) => p.pageTitle))],
        beforeSummary: spacingOutliers.map((s) => `${s.valuePx}px`).join(", "),
        afterSummary: `${dominantSpacing.valuePx}px`,
        patches,
      });
    }
  }

  const inconsistentRadiusRoles = [
    ...new Set(tokens.radii.flatMap((r) => r.inconsistentRoles)),
  ];
  if (inconsistentRadiusRoles.length > 0) {
    const affectedRadii = tokens.radii.filter((r) =>
      r.inconsistentRoles.some((role) => inconsistentRadiusRoles.includes(role)),
    );
    const affectedPages = [...new Set(affectedRadii.flatMap((r) => r.pageIds))];
    const affectedPageTitles = [...new Set(affectedRadii.flatMap((r) => r.pageTitles))];
    spacingEvidence.push(
      `Border radius differs for ${inconsistentRadiusRoles.join(", ")}: ${affectedRadii.map((r) => `${r.valuePx}px`).join(" vs ")}.`,
    );
    issues.push({
      id: "ds-issue-radius-drift",
      category: "radius",
      severity: "low",
      title: "Border radius differs on matching component roles",
      problem: `${inconsistentRadiusRoles.join(", ")} use multiple corner radii (${affectedRadii.map((r) => `${r.valuePx}px`).join(", ")}).`,
      whyItMatters: "Aligned corner radii create a unified visual signature across buttons and cards.",
      affectedPages,
      affectedPageTitles,
      evidence: affectedRadii.map(
        (r) => `${r.valuePx}px on ${r.pageTitles.join(", ")} (${r.componentRoles.join(", ")})`,
      ),
      recommendedFix: "Standardize corner radius per component role (e.g. primary-cta and card).",
      confidence: affectedPages.length >= 2 ? "high" : "low",
    });
  }

  // 4. Component drift & global component standardization recommendations
  const driftingComponents = components.filter((c) => c.driftClassification === "accidental-inconsistency");
  for (const comp of driftingComponents) {
    componentEvidence.push(
      `${comp.name} has ${comp.variants.length} variants across ${comp.pageIds.length} pages (${comp.differences.join("; ")}).`,
    );

    // Choose safest canonical variant (passes >=44px height if Button, and WCAG >=4.5:1 contrast)
    const accessibleVariants = comp.variants.filter((v) => {
      const heightOk = comp.kind === "Button" ? v.dimensions.heightPx >= 44 : true;
      const contrastOk = passesContrastOrSafe(v.colors.color, v.colors.backgroundColor);
      return heightOk && contrastOk;
    });
    const canonical = accessibleVariants[0] ?? comp.variants[0]!;
    const recId = `ds-rec-${comp.id}`;
    const patches: GlobalPageFixPatch[] = [];

    for (const variant of comp.variants) {
      if (variant.variantId === canonical.variantId) continue;
      for (const ref of variant.elementRefs) {
        const el = findElementInPages(pages, ref.pageId, ref.elementId);
        if (!el) continue;

        if (
          canonical.colors.backgroundColor &&
          normalizeHexUpper(el.backgroundColor) !== canonical.colors.backgroundColor &&
          passesContrastOrSafe(el.color ?? canonical.colors.color, canonical.colors.backgroundColor)
        ) {
          patches.push({
            pageId: ref.pageId,
            pageTitle: ref.pageTitle,
            elementId: el.id,
            elementLabel: el.text?.trim() || comp.name,
            property: "backgroundColor",
            beforeValue: el.backgroundColor ?? "unset",
            afterValue: canonical.colors.backgroundColor,
            structuredChange: {
              elementId: el.id,
              elementLabel: el.text?.trim() || comp.name,
              property: "backgroundColor",
              propertyPath: "fills.0.color",
              originalValue: el.backgroundColor ?? "unset",
              updatedValue: canonical.colors.backgroundColor,
              figmaCategory: "color",
              figmaProperty: "backgroundColor",
              recommendationCategory: "color",
              recommendationId: recId,
              reason: `Standardize ${comp.name} fill to canonical variant ${canonical.colors.backgroundColor}`,
            },
          });
        }

        if (
          canonical.colors.color &&
          normalizeHexUpper(el.color) !== canonical.colors.color &&
          passesContrastOrSafe(
            canonical.colors.color,
            canonical.colors.backgroundColor ?? el.backgroundColor,
          )
        ) {
          patches.push({
            pageId: ref.pageId,
            pageTitle: ref.pageTitle,
            elementId: el.id,
            elementLabel: el.text?.trim() || comp.name,
            property: "color",
            beforeValue: el.color ?? "unset",
            afterValue: canonical.colors.color,
            structuredChange: {
              elementId: el.id,
              elementLabel: el.text?.trim() || comp.name,
              property: "color",
              propertyPath: "fills.0.color",
              originalValue: el.color ?? "unset",
              updatedValue: canonical.colors.color,
              figmaCategory: "color",
              figmaProperty: "color",
              recommendationCategory: "color",
              recommendationId: recId,
              reason: `Standardize ${comp.name} foreground color to canonical ${canonical.colors.color}`,
            },
          });
        }

        if (
          canonical.borderRadiusPx !== undefined &&
          Math.round(el.borderRadius ?? -1) !== canonical.borderRadiusPx
        ) {
          patches.push({
            pageId: ref.pageId,
            pageTitle: ref.pageTitle,
            elementId: el.id,
            elementLabel: el.text?.trim() || comp.name,
            property: "borderRadius",
            beforeValue: `${el.borderRadius ?? 0}px`,
            afterValue: `${canonical.borderRadiusPx}px`,
            structuredChange: {
              elementId: el.id,
              elementLabel: el.text?.trim() || comp.name,
              property: "borderRadius",
              propertyPath: "cornerRadius",
              originalValue: `${el.borderRadius ?? 0}px`,
              updatedValue: `${canonical.borderRadiusPx}px`,
              figmaCategory: "geometry",
              figmaProperty: "borderRadius",
              recommendationCategory: "components",
              recommendationId: recId,
              reason: `Standardize ${comp.name} border radius to ${canonical.borderRadiusPx}px`,
            },
          });
        }

        if (
          comp.kind === "Button" &&
          Math.round(el.height) < canonical.dimensions.heightPx &&
          canonical.dimensions.heightPx >= 44
        ) {
          patches.push({
            pageId: ref.pageId,
            pageTitle: ref.pageTitle,
            elementId: el.id,
            elementLabel: el.text?.trim() || comp.name,
            property: "height",
            beforeValue: `${Math.round(el.height)}px`,
            afterValue: `${canonical.dimensions.heightPx}px`,
            structuredChange: {
              elementId: el.id,
              elementLabel: el.text?.trim() || comp.name,
              property: "height",
              propertyPath: "size.height",
              originalValue: `${Math.round(el.height)}px`,
              updatedValue: `${canonical.dimensions.heightPx}px`,
              figmaCategory: "geometry",
              figmaProperty: "height",
              recommendationCategory: "components",
              recommendationId: recId,
              reason: `Standardize ${comp.name} height to accessible ${canonical.dimensions.heightPx}px`,
            },
          });
        }
      }
    }

    issues.push({
      id: `ds-issue-${comp.id}`,
      category: "components",
      severity: comp.kind === "Button" ? "high" : "medium",
      title: `${comp.variants.length} ${comp.name} variants detected across ${comp.pageIds.length} pages`,
      problem: `${comp.name} has ${comp.variants.length} conflicting visual variants: ${comp.differences.join("; ")}.`,
      whyItMatters: "Repeated interactive and layout components must behave and look predictable across flows.",
      affectedPages: comp.pageIds,
      affectedPageTitles: comp.pageTitles,
      affectedElementRefs: comp.variants.flatMap((v) =>
        v.elementRefs.map((r) => ({ pageId: r.pageId, elementId: r.elementId })),
      ),
      evidence: comp.variants.map(
        (v) =>
          `${v.label}: ${v.dimensions.widthPx}×${v.dimensions.heightPx}px, bg ${v.colors.backgroundColor ?? "none"}, text ${v.colors.color ?? "none"}, radius ${v.borderRadiusPx ?? 0}px (${v.pageTitles.join(", ")})`,
      ),
      recommendedFix: `Adopt the canonical ${comp.name} variant (${canonical.colors.backgroundColor ?? ""} ${canonical.dimensions.heightPx}px) across pages.`,
      confidence: comp.confidence,
      ...(patches.length > 0 ? { recommendationId: recId } : {}),
    });

    if (patches.length > 0) {
      recommendations.push({
        id: recId,
        title: `Standardize ${comp.name}`,
        category: "components",
        description: `Consolidate ${comp.variants.length} ${comp.name} variants into 1 canonical design-system specification across ${[...new Set(patches.map((p) => p.pageTitle))].join(", ")}.`,
        rationale: `${canonical.occurrenceCount} matching occurrences establish the strongest accessible pattern (${canonical.colors.backgroundColor ?? "default"}, ${canonical.dimensions.heightPx}px height).`,
        confidence: comp.confidence,
        expectedConsistencyImpact: "+10 to +16 pts Component Consistency",
        affectedPages: [...new Set(patches.map((p) => p.pageId))],
        affectedPageTitles: [...new Set(patches.map((p) => p.pageTitle))],
        affectedComponentKind: comp.kind,
        currentVariantCount: comp.variants.length,
        recommendedVariantCount: 1,
        beforeSummary: `${comp.variants.length} visual variants across ${comp.pageIds.length} pages`,
        afterSummary: `1 canonical ${comp.name} (${canonical.colors.backgroundColor ?? "inherited"}, ${canonical.dimensions.heightPx}px, radius ${canonical.borderRadiusPx ?? 0}px)`,
        patches,
      });
    }
  }

  // 5. Navigation, Header & Footer drift
  for (const structural of [navigation, header, footer]) {
    if (structural.status !== "drift-detected") continue;
    const label = structural.kind[0]!.toUpperCase() + structural.kind.slice(1);
    navigationEvidence.push(...structural.differences);
    issues.push({
      id: `ds-issue-struct-${structural.kind}`,
      category: structural.kind,
      severity: structural.kind === "navigation" ? "high" : "medium",
      title: `${label} structure differs across pages`,
      problem: structural.summary,
      whyItMatters: `Consistent ${structural.kind} landmarks anchor user orientation and reduce navigation friction across multi-page journeys.`,
      affectedPages: structural.perPage.map((p) => p.pageId),
      affectedPageTitles: structural.perPage.map((p) => p.pageTitle),
      evidence: structural.differences,
      recommendedFix: `Align ${structural.kind} links, height, and surface styling to the primary baseline page.`,
      confidence: structural.confidence,
    });
  }

  // 6. Cross-page accessibility drift
  let passingPagesCount = 0;
  const failingContrastPages: Array<{ pageId: string; title: string; detail: string }> = [];
  const failingTargetPages: Array<{ pageId: string; title: string; detail: string }> = [];

  for (const page of pages) {
    let pageHasContrastFail = false;
    let pageHasTargetFail = false;
    for (const el of page.document.elements) {
      if (el.type === "button" && Math.round(el.height) < 44) {
        pageHasTargetFail = true;
        failingTargetPages.push({
          pageId: page.pageId,
          title: page.title,
          detail: `${el.text?.trim() || el.id} height is ${Math.round(el.height)}px (< 44px)`,
        });
      }
      if ((el.type === "text" || el.type === "button") && el.color) {
        const bg =
          normalizeHexUpper(el.backgroundColor) ??
          normalizeHexUpper(page.document.reconstruction?.elementBackdrops?.[el.id]) ??
          normalizeHexUpper(page.document.backgroundColor);
        const fg = normalizeHexUpper(el.color);
        if (fg && bg && computeWcagContrastRatio(fg, bg) < 4.5) {
          pageHasContrastFail = true;
          failingContrastPages.push({
            pageId: page.pageId,
            title: page.title,
            detail: `${el.text?.trim() || el.id} (${fg} on ${bg}, ${computeWcagContrastRatio(fg, bg)}:1)`,
          });
        }
      }
    }
    if (!pageHasContrastFail && !pageHasTargetFail) {
      passingPagesCount += 1;
    }
  }

  if (failingContrastPages.length > 0 || failingTargetPages.length > 0) {
    const affectedPages = [
      ...new Set([...failingContrastPages.map((f) => f.pageId), ...failingTargetPages.map((f) => f.pageId)]),
    ];
    const affectedPageTitles = [
      ...new Set([...failingContrastPages.map((f) => f.title), ...failingTargetPages.map((f) => f.title)]),
    ];
    const mixedStatus = passingPagesCount > 0;
    accessibilityEvidence.push(
      mixedStatus
        ? `Accessibility checks pass on ${passingPagesCount} page(s) but fail on ${affectedPages.length} page(s).`
        : `${failingContrastPages.length} contrast and ${failingTargetPages.length} touch-target issues across pages.`,
    );
    issues.push({
      id: "ds-issue-a11y-drift",
      category: "accessibility",
      severity: "high",
      title: mixedStatus
        ? `Accessibility compliance varies across pages (${affectedPages.length}/${pages.length} failing)`
        : "Cross-page accessibility barriers detected",
      problem: [...failingContrastPages.slice(0, 3), ...failingTargetPages.slice(0, 3)]
        .map((x) => `${x.title}: ${x.detail}`)
        .join("; "),
      whyItMatters: "Users deserve consistent WCAG AA contrast and >= 44px touch targets on every route, not only the landing screen.",
      affectedPages,
      affectedPageTitles,
      evidence: [
        ...failingContrastPages.map((f) => `Contrast: ${f.title} — ${f.detail}`),
        ...failingTargetPages.map((f) => `Target Size: ${f.title} — ${f.detail}`),
      ],
      recommendedFix: "Apply contrast and >= 44px interactive size fixes consistently across all failing pages.",
      confidence: "high",
    });
  }

  // Deterministic Category Scores (0-100, never arbitrary)
  const clampScore = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

  const colorScore = clampScore(
    100 - conflictingColors.length * 9 - Math.min(nearDupTokens.length * 4, 16),
  );
  const typographyScore = clampScore(100 - driftingTypoRoles.length * 10);
  const spacingScore = clampScore(
    100 - spacingOutliers.length * 8 - inconsistentRadiusRoles.length * 6,
  );
  const componentScore = clampScore(
    100 -
      driftingComponents.reduce(
        (sum, c) => sum + (c.kind === "Button" ? 12 : 8) * Math.max(1, c.variants.length - 1),
        0,
      ),
  );
  const navPenalty =
    (navigation.status === "drift-detected" ? 14 : 0) +
    (header.status === "drift-detected" ? 8 : 0) +
    (footer.status === "drift-detected" ? 6 : 0);
  const navigationScore = clampScore(100 - navPenalty);
  const a11yScore = clampScore(
    100 -
      new Set(failingContrastPages.map((f) => f.pageId)).size * 12 -
      new Set(failingTargetPages.map((f) => f.pageId)).size * 10,
  );

  const overall = clampScore(
    colorScore * 0.18 +
      typographyScore * 0.18 +
      spacingScore * 0.14 +
      componentScore * 0.2 +
      navigationScore * 0.14 +
      a11yScore * 0.16,
  );

  const makeExplanation = (
    category: ConsistencyScoreCategory,
    label: string,
    score: number,
    evidenceList: string[],
    fallbackOk: string,
  ): ConsistencyCategoryExplanation => ({
    category,
    label,
    score,
    issueCount: evidenceList.length,
    summary: evidenceList[0] ?? fallbackOk,
    evidence: evidenceList.length > 0 ? evidenceList : [fallbackOk],
  });

  const explanations: Record<ConsistencyScoreCategory, ConsistencyCategoryExplanation> = {
    color: makeExplanation("color", "Color", colorScore, colorEvidence, "Color tokens are consistent across analyzed pages."),
    typography: makeExplanation("typography", "Typography", typographyScore, typographyEvidence, "Heading and body scales are aligned across pages."),
    spacing: makeExplanation("spacing", "Spacing", spacingScore, spacingEvidence, "Padding and corner radius values stay aligned across pages."),
    components: makeExplanation("components", "Components", componentScore, componentEvidence, "Repeated interactive components share consistent variants."),
    navigation: makeExplanation("navigation", "Navigation", navigationScore, navigationEvidence, "Header, navigation, and footer structures align across pages."),
    accessibility: makeExplanation("accessibility", "Accessibility", a11yScore, accessibilityEvidence, "WCAG contrast and >=44px target checks pass across analyzed pages."),
  };

  return {
    consistency: {
      overall,
      color: colorScore,
      typography: typographyScore,
      spacing: spacingScore,
      components: componentScore,
      navigation: navigationScore,
      accessibility: a11yScore,
      explanations,
    },
    issues,
    recommendations,
  };
}

export function compareSelectedPages(
  snapshot: DesignSystemSnapshot,
  selectedPageIds: ReadonlyArray<string>,
): PageComparisonDiff {
  const targetPages = snapshot.pages.filter((p) => selectedPageIds.includes(p.pageId));
  if (targetPages.length < 2) {
    return {
      pageIds: targetPages.map((p) => p.pageId),
      pageTitles: targetPages.map((p) => p.title),
      sharedTokensCount: 0,
      colorDifferences: [],
      typographyDifferences: [],
      spacingDifferences: [],
      componentDifferences: [],
      navigationDifferences: [],
      summary: "Select at least 2 pages to inspect side-by-side differences.",
    };
  }

  const pageIdSet = new Set(targetPages.map((p) => p.pageId));

  const sharedTokensCount =
    snapshot.tokens.colors.filter((t) => t.pageIds.filter((id) => pageIdSet.has(id)).length >= 2).length +
    snapshot.tokens.typography.filter((t) => t.pageIds.filter((id) => pageIdSet.has(id)).length >= 2).length +
    snapshot.tokens.spacing.filter((t) => t.pageIds.filter((id) => pageIdSet.has(id)).length >= 2).length;

  const colorDifferences = snapshot.tokens.colors
    .filter((c) => c.classification !== "consistent" && c.pageIds.some((id) => pageIdSet.has(id)))
    .map((c) => `${c.hex} (${c.role}, ${c.classification}) on ${c.pageTitles.filter((_, idx) => pageIdSet.has(c.pageIds[idx] ?? "")).join(", ")}`);

  const typographyDifferences = snapshot.tokens.typography
    .filter((t) => t.driftDetected && t.pageIds.some((id) => pageIdSet.has(id)))
    .map((t) => `${t.role}: ${t.fontSizePx}px/${t.fontWeight} on ${t.pageTitles.filter((_, idx) => pageIdSet.has(t.pageIds[idx] ?? "")).join(", ")}`);

  const spacingDifferences = snapshot.tokens.spacing
    .filter((s) => s.isOutlier && s.pageIds.some((id) => pageIdSet.has(id)))
    .map((s) => `Outlier ${s.valuePx}px (${s.contexts.join(", ")}) on ${s.pageTitles.filter((_, idx) => pageIdSet.has(s.pageIds[idx] ?? "")).join(", ")}`);

  const componentDifferences = snapshot.components
    .filter((comp) => comp.hasDrift && comp.pageIds.some((id) => pageIdSet.has(id)))
    .map((comp) => `${comp.name}: ${comp.differences.join("; ")}`);

  const navigationDifferences = snapshot.navigationConsistency.perPage
    .filter((np) => pageIdSet.has(np.pageId))
    .map((np) => `${np.pageTitle}: ${np.details}`);

  const totalDiffs =
    colorDifferences.length +
    typographyDifferences.length +
    spacingDifferences.length +
    componentDifferences.length;

  return {
    pageIds: targetPages.map((p) => p.pageId),
    pageTitles: targetPages.map((p) => p.title),
    sharedTokensCount,
    colorDifferences,
    typographyDifferences,
    spacingDifferences,
    componentDifferences,
    navigationDifferences,
    summary:
      totalDiffs === 0
        ? `${targetPages.length} selected pages share ${sharedTokensCount} tokens with zero conflicting visual drift.`
        : `${totalDiffs} visual/structural differences detected across ${targetPages.map((p) => p.title).join(" vs ")}.`,
  };
}
