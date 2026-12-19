import {
  computeColorMetrics,
  computeWcagContrastRatio,
  type AuditEvidenceSnapshot,
} from "../audit/dual-axis-engine.ts";
import {
  ARCHETYPE_DISPLAY_NAMES,
  classifyVisualArchetype,
  confidenceToTier,
  detectDesignGoals,
} from "../audit/visual-archetype-engine.ts";
import { extractVisualProfileSnapshot } from "../audit/visual-system-profiler.ts";
import type { AuditIssue } from "../domain/audit.ts";
import type {
  AdvisorRationaleBreakdown,
  BrandLogoDirectionSpec,
  ColorTokenSpec,
  ComponentStyleDirectionSpec,
  DesignGoalScore,
  DesignRecommendation,
  DesignRecommendationRequest,
  DesignRecommendationSet,
  RecommendedVisualSystem,
  SuggestedColorPalette,
  TypographyDirectionSpec,
  VisualDirectionAlternative,
  VisualProfileSnapshot,
  VisualStyleArchetype,
} from "../domain/design-recommendation.ts";

export interface DesignRecommendationProviderInput extends DesignRecommendationRequest {
  snapshot?: AuditEvidenceSnapshot;
}

export interface DesignRecommendationProvider {
  readonly id: string;
  readonly mode: "deterministic" | "hybrid-ai-enriched";
  recommend(input: DesignRecommendationProviderInput): Promise<DesignRecommendationSet>;
}

function selectAccessibleButtonText(accentHex: string): string {
  const light = "#FFFFFF";
  const dark = "#111622";
  return computeWcagContrastRatio(light, accentHex) >= computeWcagContrastRatio(dark, accentHex)
    ? light
    : dark;
}

function hexDistance(a: string, b: string): number {
  const parse = (hex: string) => {
    const clean = hex.replace("#", "");
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  };
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  return Math.sqrt((r1! - r2!) ** 2 + (g1! - g2!) ** 2 + (b1! - b2!) ** 2);
}

function buildColorTokensForPalette(
  palette: Omit<SuggestedColorPalette, "tokens">,
): ColorTokenSpec[] {
  const ctaBg = palette.ctaBackground ?? palette.primaryAccent;
  const ctaFg = palette.ctaText ?? palette.primaryAccentText;
  const secAccent = palette.secondaryAccent ?? palette.borderSubtle;

  return [
    {
      role: "Primary",
      hex: palette.primaryAccent,
      semanticRole: "Brand & primary interactive focal fill",
      reason: "Carries highest chromatic priority so key actions stand out immediately.",
      contrastAgainstBg: palette.background,
      contrastRatio: computeWcagContrastRatio(palette.primaryAccent, palette.background),
    },
    {
      role: "Secondary",
      hex: secAccent,
      semanticRole: "Supporting tonal anchor & secondary controls",
      reason: "Balances the primary accent without competing against main CTAs.",
      contrastAgainstBg: palette.surface,
      contrastRatio: computeWcagContrastRatio(secAccent, palette.surface),
    },
    {
      role: "Surface",
      hex: palette.surface,
      semanticRole: "Cards, modals, and elevated panels",
      reason: "Separates grouped UI blocks cleanly from the main canvas.",
      contrastAgainstBg: palette.textPrimary,
      contrastRatio: computeWcagContrastRatio(palette.textPrimary, palette.surface),
    },
    {
      role: "Background",
      hex: palette.background,
      semanticRole: "Primary page ground",
      reason: "Establishes calm visual temperature across >= 65% of the viewport.",
      contrastAgainstBg: palette.textPrimary,
      contrastRatio: computeWcagContrastRatio(palette.textPrimary, palette.background),
    },
    {
      role: "Text",
      hex: palette.textPrimary,
      semanticRole: "Headings & body copy ink",
      reason: "Verified >= 4.5:1 WCAG AA contrast across background and card surfaces.",
      contrastAgainstBg: palette.background,
      contrastRatio: computeWcagContrastRatio(palette.textPrimary, palette.background),
    },
    {
      role: "Muted Text",
      hex: palette.textSecondary,
      semanticRole: "Captions, metadata & secondary labels",
      reason: "Softens visual hierarchy while keeping readable contrast.",
      contrastAgainstBg: palette.surface,
      contrastRatio: computeWcagContrastRatio(palette.textSecondary, palette.surface),
    },
    {
      role: "Accent",
      hex: palette.borderSubtle,
      semanticRole: "Structural hairline & subtle dividers",
      reason: "Frames components quietly instead of relying on heavy shadows.",
      contrastAgainstBg: palette.surface,
      contrastRatio: computeWcagContrastRatio(palette.borderSubtle, palette.surface),
    },
    {
      role: "CTA",
      hex: ctaBg,
      semanticRole: `Action fill paired with ${ctaFg} label`,
      reason: "Verified WCAG contrast for unmistakable tap/click conversion.",
      contrastAgainstBg: ctaFg,
      contrastRatio: computeWcagContrastRatio(ctaFg, ctaBg),
    },
  ];
}

function finalizePalette(raw: Omit<SuggestedColorPalette, "tokens">): SuggestedColorPalette {
  const safeAccentText =
    computeWcagContrastRatio(raw.primaryAccentText, raw.primaryAccent) >= 4.5
      ? raw.primaryAccentText
      : selectAccessibleButtonText(raw.primaryAccent);
  const completed: Omit<SuggestedColorPalette, "tokens"> = {
    ...raw,
    primaryAccentText: safeAccentText,
    ctaBackground: raw.ctaBackground ?? raw.primaryAccent,
    ctaText: raw.ctaText ?? safeAccentText,
  };
  return {
    ...completed,
    tokens: buildColorTokensForPalette(completed),
  };
}

function buildArchetypePresetPalette(
  archetype: VisualStyleArchetype,
  profile: VisualProfileSnapshot,
): SuggestedColorPalette {
  switch (archetype) {
    case "organic-natural":
      return finalizePalette({
        name: "Olive Green + Beige + Charcoal",
        background: "#F5F2EA",
        surface: "#FFFFFF",
        textPrimary: "#1C1F1D",
        textSecondary: "#4B5246",
        primaryAccent: "#4D5D2A",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#8B7E66",
        borderSubtle: "#E2DDD0",
        rolesSummary: "Olive Green + Beige + Charcoal",
      });
    case "editorial":
      return finalizePalette({
        name: "Warm Paper + Deep Ink + Pine Slate",
        background: "#FAF9F6",
        surface: "#FFFFFF",
        textPrimary: "#18181B",
        textSecondary: "#52525B",
        primaryAccent: "#2F4842",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#71717A",
        borderSubtle: "#E4E4E7",
        rolesSummary: "Warm Paper + Deep Ink + Pine Slate",
      });
    case "premium":
    case "luxury":
      return profile.colorProfile?.backgroundStyle === "dark"
        ? finalizePalette({
            name: "Obsidian + Graphite + Warm Champagne",
            background: "#0E1015",
            surface: "#171A21",
            textPrimary: "#F8FAFC",
            textSecondary: "#CBD5E1",
            primaryAccent: "#D4B475",
            primaryAccentText: "#111622",
            secondaryAccent: "#64748B",
            borderSubtle: "#2A303D",
            rolesSummary: "Obsidian Ground + Graphite Surface + Warm Champagne",
          })
        : finalizePalette({
            name: "Warm Ivory + Espresso + Muted Bronze",
            background: "#FAF8F4",
            surface: "#FFFFFF",
            textPrimary: "#1C1917",
            textSecondary: "#57534E",
            primaryAccent: "#78350F",
            primaryAccentText: "#FFFFFF",
            secondaryAccent: "#A8A29E",
            borderSubtle: "#E7E2D8",
            rolesSummary: "Warm Ivory + Deep Espresso + Muted Bronze",
          });
    case "modern-saas":
      return finalizePalette({
        name: "Crisp Slate + Off-White + Calibrated Cobalt",
        background: "#F8FAFC",
        surface: "#FFFFFF",
        textPrimary: "#0F172A",
        textSecondary: "#475569",
        primaryAccent: "#1D4ED8",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#334155",
        borderSubtle: "#E2E8F0",
        rolesSummary: "Off-White Surface + Deep Slate Text + Calibrated Cobalt Accent",
      });
    case "corporate-financial":
      return finalizePalette({
        name: "Alabaster + Deep Navy + Muted Steel",
        background: "#F8FAFC",
        surface: "#FFFFFF",
        textPrimary: "#0F172A",
        textSecondary: "#475569",
        primaryAccent: "#0F4C81",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#64748B",
        borderSubtle: "#DCE3EC",
        rolesSummary: "Alabaster Ground + Deep Navy Accent + Steel Hairlines",
      });
    case "healthcare-trust":
      return finalizePalette({
        name: "Soft Porcelain + Pine Teal + Charcoal",
        background: "#F7FAF9",
        surface: "#FFFFFF",
        textPrimary: "#111827",
        textSecondary: "#4B5563",
        primaryAccent: "#0F766E",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#64748B",
        borderSubtle: "#D7E3E0",
        rolesSummary: "Soft Porcelain + Clinical Teal + Charcoal Ink",
      });
    case "ecommerce":
      return finalizePalette({
        name: "Gallery White + Crisp Charcoal + Burnt Terracotta",
        background: "#FFFFFF",
        surface: "#F8F7F4",
        textPrimary: "#111827",
        textSecondary: "#4B5563",
        primaryAccent: "#111827",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#9A3412",
        borderSubtle: "#E5E7EB",
        rolesSummary: "Clean Storefront White + Warm Cards + High-Contrast CTA",
      });
    case "education":
      return finalizePalette({
        name: "Warm Daylight + Deep Indigo + Charcoal",
        background: "#FAF9F5",
        surface: "#FFFFFF",
        textPrimary: "#111622",
        textSecondary: "#475569",
        primaryAccent: "#3730A3",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#64748B",
        borderSubtle: "#E2E0D8",
        rolesSummary: "Readable Daylight Paper + Deep Indigo + Slate",
      });
    case "creative-portfolio":
    case "bold-experimental":
      return finalizePalette({
        name: "Studio Plaster + Ink Black + Crimson Accent",
        background: "#F5F4F0",
        surface: "#FFFFFF",
        textPrimary: "#111111",
        textSecondary: "#525252",
        primaryAccent: "#991B1B",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#3F3F46",
        borderSubtle: "#DFDDD5",
        rolesSummary: "Studio Plaster + Ink Black + Restrained Crimson",
      });
    case "playful":
      return finalizePalette({
        name: "Warm Cream + Ink Navy + Vivid Berry",
        background: "#FFFDF7",
        surface: "#FFFFFF",
        textPrimary: "#1E1B4B",
        textSecondary: "#4C1D95",
        primaryAccent: "#9D174D",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#6D28D9",
        borderSubtle: "#E9E3D5",
        rolesSummary: "Warm Cream + Deep Navy Text + Playful Berry CTA",
      });
    case "minimal":
    default:
      return finalizePalette({
        name: "Calm Off-White + Charcoal + Forest Slate",
        background: "#FCFBF7",
        surface: "#FFFFFF",
        textPrimary: "#111622",
        textSecondary: "#4B5563",
        primaryAccent: "#166534",
        primaryAccentText: "#FFFFFF",
        secondaryAccent: "#6B7280",
        borderSubtle: "#E6E3DA",
        rolesSummary: "Calm Off-White + Charcoal Ink + Forest Slate",
      });
  }
}

function chooseColorPalette(
  profile: VisualProfileSnapshot,
  archetype: VisualStyleArchetype,
  goals: DesignGoalScore[],
  issues: AuditIssue[],
): {
  palette: SuggestedColorPalette;
  currentState: string;
  problem: string;
  recommendation: string;
  rationale: string;
  breakdown: AdvisorRationaleBreakdown;
  keepCurrentPalette: boolean;
} {
  const darkCoverage = profile.dominantColors
    .filter((c) => c.family === "neutral-dark")
    .reduce((sum, c) => sum + c.coveragePercent, 0);
  const blueCoverage = profile.dominantColors
    .filter((c) => c.family === "blue")
    .reduce((sum, c) => sum + c.coveragePercent, 0);
  const canvasDark = computeColorMetrics(profile.canvasBackgroundHex).lightness < 0.3;
  const accentBlue =
    profile.accentColorHex !== undefined &&
    computeColorMetrics(profile.accentColorHex).hue >= 190 &&
    computeColorMetrics(profile.accentColorHex).hue <= 255 &&
    computeColorMetrics(profile.accentColorHex).saturation >= 0.4;

  const hasHeavyDarkAndBlue =
    (darkCoverage >= 22 || canvasDark) && (blueCoverage >= 12 || accentBlue);

  const highSaturationDominant = profile.dominantColors.find(
    (c) => c.saturation >= 0.45 && c.coveragePercent >= 45,
  );

  const contrastIssues = issues.filter(
    (i) => i.category === "color-contrast" || i.category === "accessibility",
  );

  const topColorDesc =
    profile.dominantColors.length > 0
      ? profile.dominantColors
          .slice(0, 3)
          .map((c) => `${c.hex} (${c.coveragePercent}%)`)
          .join(", ")
      : `Canvas ${profile.canvasBackgroundHex}`;

  const currentState = `Canvas ${profile.canvasBackgroundHex}${profile.accentColorHex ? `, accent ${profile.accentColorHex}` : ""}${profile.primaryTextColorHex ? `, text ${profile.primaryTextColorHex}` : ""}; coverage: ${topColorDesc}`;
  const primaryGoalLabel = goals[0]?.label.toLowerCase() ?? "clarity";

  if (hasHeavyDarkAndBlue) {
    if (archetype === "organic-natural" || archetype === "editorial") {
      const palette = buildArchetypePresetPalette(archetype, profile);
      const ctaContrast = computeWcagContrastRatio(palette.primaryAccentText, palette.primaryAccent);
      const observation =
        `Current black (${profile.canvasBackgroundHex}) and saturated blue (${profile.accentColorHex ?? "cobalt"}) palette creates a technical, high-tension impression.`;
      const whyItMatters =
        `The observed copy and layout signals suggest a ${primaryGoalLabel} direction that feels strained under dark utilitarian surfaces.`;
      const recommendedDirection =
        archetype === "organic-natural"
          ? "Shift to a muted Olive Green (#4D5D2A), Warm Beige (#F5F2EA), and Charcoal (#1C1F1D) palette anchored by white card surfaces."
          : "Adopt a Warm Paper (#FAF9F6) ground with Deep Ink (#18181B) and muted Pine Slate (#2F4842) actions.";
      const expectedEffect =
        `Calmer brand alignment, lower glare across long reading areas, and ${ctaContrast}:1 WCAG-verified CTA clarity.`;

      return {
        palette,
        currentState,
        problem: observation,
        recommendation: recommendedDirection,
        rationale: `${observation} ${whyItMatters} ${recommendedDirection}`,
        breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
        keepCurrentPalette: false,
      };
    }

    const targetArchetype: VisualStyleArchetype =
      archetype === "luxury" || archetype === "premium" ? archetype : "modern-saas";
    const palette = buildArchetypePresetPalette(targetArchetype, profile);
    const observation =
      `Current dark surfaces (${Math.round(darkCoverage)}% coverage) paired with saturated blue (${Math.round(blueCoverage)}%) flatten foreground hierarchy.`;
    const whyItMatters =
      targetArchetype === "modern-saas"
        ? "In product/SaaS workflows, high dark+blue density fatigues scanning and dilutes which button is the primary action."
        : "High-saturation blue undermines the restrained composure needed for premium positioning.";
    const recommendedDirection =
      targetArchetype === "modern-saas"
        ? "Keep the familiar blue family only on primary controls (#1D4ED8), while lifting canvas surfaces to Slate Off-White (#F8FAFC) and Deep Slate ink (#0F172A)."
        : `Transition to ${palette.rolesSummary} with restrained contrast.`;
    const expectedEffect =
      "Preserves product familiarity while opening scannable whitespace and raising body/CTA hierarchy.";

    return {
      palette,
      currentState,
      problem: observation,
      recommendation: recommendedDirection,
      rationale: `${observation} ${whyItMatters} ${recommendedDirection}`,
      breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
      keepCurrentPalette: false,
    };
  }

  if (highSaturationDominant) {
    const neutralCanvas = "#FCFBF7";
    const textPrimary = "#111622";
    const restrainedAccent =
      computeWcagContrastRatio("#FFFFFF", highSaturationDominant.hex) >= 4.5
        ? highSaturationDominant.hex
        : buildArchetypePresetPalette(archetype, profile).primaryAccent;
    const palette = finalizePalette({
      name: "Neutral Relief + Restrained Brand Accent",
      background: neutralCanvas,
      surface: "#FFFFFF",
      textPrimary,
      textSecondary: "#4B5563",
      primaryAccent: restrainedAccent,
      primaryAccentText: selectAccessibleButtonText(restrainedAccent),
      secondaryAccent: "#6B7280",
      borderSubtle: "#E6E3DA",
      rolesSummary: "Warm Neutral Canvas + White Cards + Focused Accent",
    });

    const observation = `${highSaturationDominant.hex} covers ${highSaturationDominant.coveragePercent}% of the frame at high saturation (${highSaturationDominant.saturation}).`;
    const whyItMatters = "Competing saturated backgrounds reduce hierarchy and make primary CTAs less distinctive.";
    const recommendedDirection = `Pull ${highSaturationDominant.hex} back to targeted interactive accents (${palette.primaryAccent}) over a ${neutralCanvas} neutral canvas.`;
    const expectedEffect = "Stronger focal contrast on CTAs and calmer scanning across card content.";

    return {
      palette,
      currentState,
      problem: observation,
      recommendation: recommendedDirection,
      rationale: `${observation} ${whyItMatters} ${recommendedDirection}`,
      breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
      keepCurrentPalette: false,
    };
  }

  // Evaluate whether the existing palette ALREADY works well cleanly!
  const canvasTextContrast =
    profile.primaryTextColorHex
      ? computeWcagContrastRatio(profile.primaryTextColorHex, profile.canvasBackgroundHex)
      : 7;
  const existingLooksHealthy =
    contrastIssues.length === 0 &&
    profile.colorProfile?.contrastProfile === "strong" &&
    profile.colorProfile?.saturationLevel !== "high" &&
    canvasTextContrast >= 4.5 &&
    profile.elementCount >= 3;

  if (existingLooksHealthy) {
    const keptText = profile.primaryTextColorHex ?? (canvasDark ? "#F8FAFC" : "#111622");
    const keptSurface = profile.surfaceColorHex ?? (canvasDark ? "#1B2233" : "#FFFFFF");
    const keptAccent =
      profile.accentColorHex &&
      computeWcagContrastRatio(selectAccessibleButtonText(profile.accentColorHex), profile.accentColorHex) >= 4.5
        ? profile.accentColorHex
        : buildArchetypePresetPalette(archetype, profile).primaryAccent;

    const palette = finalizePalette({
      name: "Keep Current Cohesive Palette",
      background: profile.canvasBackgroundHex,
      surface: keptSurface,
      textPrimary: keptText,
      textSecondary: canvasDark ? "#CBD5E1" : "#4B5563",
      primaryAccent: keptAccent,
      primaryAccentText: selectAccessibleButtonText(keptAccent),
      secondaryAccent: canvasDark ? "#64748B" : "#6B7280",
      borderSubtle: canvasDark ? "#2A344B" : "#E6E3DA",
      rolesSummary: `Keep ${profile.canvasBackgroundHex} ground + ${keptAccent} accent`,
      keepCurrentPalette: true,
    });

    const observation = `Existing palette (${profile.canvasBackgroundHex} ground, ${keptText} ink, ${keptAccent} accent) already achieves >= 4.5:1 contrast without oversaturation.`;
    const whyItMatters = "Replacing an already coherent palette risks losing brand equity without solving any real usability problem.";
    const recommendedDirection = `Keep your current ${profile.canvasBackgroundHex} ground and ${keptAccent} accent intact; apply only subtle border/surface refinement if needed.`;
    const expectedEffect = "Preserves established visual recognition while maintaining strong legibility.";

    return {
      palette,
      currentState,
      problem: "No structural color defect or harsh saturation clash detected.",
      recommendation: recommendedDirection,
      rationale: `${observation} ${whyItMatters}`,
      breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
      keepCurrentPalette: true,
    };
  }

  // Context-driven palette for neutral/unbalanced or low-contrast designs matched to archetype
  const preset = buildArchetypePresetPalette(archetype, profile);
  const observation =
    contrastIssues.length > 0
      ? `${contrastIssues.length} contrast/accessibility issue(s) undermine text and CTA legibility on current surfaces.`
      : `Current color roles lack a clear accent hierarchy for the ${ARCHETYPE_DISPLAY_NAMES[archetype]} direction.`;
  const whyItMatters = "Consistent ground, elevated surface, and WCAG-verified accent separation help users identify actions immediately.";
  const recommendedDirection = `Use ${preset.rolesSummary} (${preset.background} background, ${preset.surface} surfaces, ${preset.primaryAccent} CTA accent).`;
  const expectedEffect = `Meets >= 4.5:1 body and CTA WCAG contrast while supporting ${primaryGoalLabel}.`;

  return {
    palette: preset,
    currentState,
    problem: observation,
    recommendation: recommendedDirection,
    rationale: `${observation} ${recommendedDirection}`,
    breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
    keepCurrentPalette: false,
  };
}

function chooseTypographyDirection(
  profile: VisualProfileSnapshot,
  archetype: VisualStyleArchetype,
  issues: AuditIssue[],
): {
  spec: TypographyDirectionSpec;
  measuredEvidence: string;
  currentState: string;
  problem: string;
  recommendation: string;
  rationale: string;
  breakdown: AdvisorRationaleBreakdown;
} {
  const { largestHeadingPx, medianBodyPx, medianButtonPx, headingToBodyRatio, measuredFontSizeCount } =
    profile.typography;
  const typoIssues = issues.filter(
    (i) => i.category === "typography" || i.category === "visual-hierarchy",
  );

  const alreadyStrongTypography =
    measuredFontSizeCount >= 2 &&
    typoIssues.length === 0 &&
    (headingToBodyRatio ?? 0) >= 2.0 &&
    (medianBodyPx ?? 0) >= 16 &&
    (medianButtonPx ?? 15) >= 14;

  const recommendedBodySize =
    medianBodyPx && medianBodyPx >= 16 ? Math.min(18, Math.round(medianBodyPx)) : 16;
  const targetRatio = archetype === "editorial" || archetype === "luxury" || archetype === "premium" ? 2.4 : 2.2;
  const recommendedHeadingSize = Math.max(
    largestHeadingPx ?? 0,
    Math.round(recommendedBodySize * targetRatio),
  );
  const recommendedButtonSize = Math.max(15, Math.min(16, Math.round(medianButtonPx ?? 15)));
  const headingWeight = archetype === "editorial" || archetype === "luxury" ? 600 : 700;

  const fontPairingSuggestion =
    archetype === "editorial" || archetype === "luxury"
      ? "Editorial serif display (e.g. Newsreader / Fraunces) paired with clean sans body (Inter)"
      : archetype === "organic-natural"
        ? "Humanist display serif or warm sans headings paired with calm geometric/humanist sans body"
        : "Clean neo-grotesque or system UI sans (Inter / Plus Jakarta Sans) across headings and controls";

  const spec: TypographyDirectionSpec = {
    recommendedHeadingSize,
    recommendedBodySize,
    recommendedButtonSize,
    headingScaleRatio: Number((recommendedHeadingSize / recommendedBodySize).toFixed(2)),
    headingWeight,
    bodyWeight: 400,
    hierarchyRule: `${recommendedHeadingSize}px heading (${headingWeight}) → ${recommendedBodySize}px body (400) → ${recommendedButtonSize}px CTA (600)`,
    headingStyle:
      archetype === "editorial" || archetype === "organic-natural"
        ? "Tight letter-spacing (-0.02em), open line-height 1.15–1.2"
        : "Crisp tight display tracking (-0.02em), line-height 1.15",
    bodyStyle: `Readable ${recommendedBodySize}px prose at line-height 1.55`,
    uiTextStyle: `Compact ${recommendedButtonSize}px semibold (600) for controls & nav labels`,
    weightStrategy: `${headingWeight} display headings · 500–600 interactive labels · 400 prose body`,
    lineHeightStrategy: "1.15 headings · 1.5–1.6 body copy · 1.25 compact UI controls",
    scaleStrategy: `${Number((recommendedHeadingSize / recommendedBodySize).toFixed(2))}× modular display-to-body jump`,
    fontPairingSuggestion,
    keepCurrentTypography: alreadyStrongTypography,
  };

  if (measuredFontSizeCount === 0) {
    const observation = `${profile.typography.textElementCount} text region(s) inspected; no exact px fontSize values extractable.`;
    const whyItMatters = "Unmeasured scale makes reading hierarchy harder to verify without explicit typographic tokens.";
    const recommendedDirection = `Anchor hierarchy at ${recommendedHeadingSize}px headings, ${recommendedBodySize}px body, and ${recommendedButtonSize}px buttons.`;
    const expectedEffect = "Clear entry point at the hero headline and comfortable body scan rhythm.";

    return {
      spec,
      measuredEvidence: observation,
      currentState: "Font sizes could not be reliably extracted from the input.",
      problem: typoIssues.length > 0 ? `${typoIssues.length} typography/hierarchy issue(s) flagged.` : observation,
      recommendation: recommendedDirection,
      rationale: `${whyItMatters} ${recommendedDirection}`,
      breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
    };
  }

  const measuredEvidence = [
    largestHeadingPx !== undefined ? `largest heading ${largestHeadingPx}px` : null,
    medianBodyPx !== undefined ? `median body ${medianBodyPx}px` : null,
    medianButtonPx !== undefined ? `median button ${medianButtonPx}px` : null,
    headingToBodyRatio !== undefined ? `scale ratio ${headingToBodyRatio}×` : null,
  ]
    .filter(Boolean)
    .join(", ");

  if (alreadyStrongTypography) {
    const observation = `Current typography (${measuredEvidence}) already maintains a ${headingToBodyRatio}× scale and >= 16px body readability.`;
    const whyItMatters = "Unnecessary font resizing when hierarchy is already healthy disrupts layout rhythm.";
    const recommendedDirection = "Keep your existing type scale and weights intact; focus only on color contrast or spacing refinements.";
    const expectedEffect = "Retains proven reading clarity with zero layout disruption.";

    return {
      spec,
      measuredEvidence,
      currentState: `Measured typography scale: ${measuredEvidence}.`,
      problem: "No typography scale deficit detected.",
      recommendation: recommendedDirection,
      rationale: `${observation} ${whyItMatters}`,
      breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
    };
  }

  const ratioWeak = headingToBodyRatio !== undefined && headingToBodyRatio < 1.85;
  const bodySmall = medianBodyPx !== undefined && medianBodyPx < 15;
  const observation = bodySmall
    ? `Measured body copy (${medianBodyPx}px) sits below comfortable 16px reading size.`
    : ratioWeak
      ? `Heading-to-body ratio (${headingToBodyRatio}×) is too compressed to anchor page scanning.`
      : `Measured scale (${measuredEvidence}) can gain stronger separation around key headings and CTAs.`;
  const whyItMatters = "Tight scale jumps force users to work harder to distinguish primary claims from supporting copy.";
  const recommendedDirection = `Step up to ${spec.hierarchyRule} (${spec.weightStrategy}).`;
  const expectedEffect = "Immediate headline legibility and effortless multi-paragraph scanning.";

  return {
    spec,
    measuredEvidence,
    currentState: `Measured typography scale: ${measuredEvidence}.`,
    problem: observation,
    recommendation: recommendedDirection,
    rationale: `${observation} ${whyItMatters}`,
    breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
  };
}

function chooseComponentDirection(
  profile: VisualProfileSnapshot,
  archetype: VisualStyleArchetype,
  palette: SuggestedColorPalette,
  issues: AuditIssue[],
): {
  specs: ComponentStyleDirectionSpec[];
  measuredEvidence: string;
  currentState: string;
  problem: string;
  recommendation: string;
  rationale: string;
  breakdown: AdvisorRationaleBreakdown;
} {
  const { components } = profile;
  const radiusTarget =
    archetype === "playful"
      ? 16
      : archetype === "organic-natural" || archetype === "modern-saas" || archetype === "healthcare-trust"
        ? 10
        : archetype === "editorial" || archetype === "corporate-financial"
          ? 6
          : 8;
  const cardRadiusTarget =
    archetype === "playful" ? 18 : archetype === "editorial" || archetype === "corporate-financial" ? 8 : 12;
  const minMeasuredBtnHeight =
    components.buttonHeights.length > 0 ? Math.min(...components.buttonHeights) : undefined;
  const minBtnRadius = components.buttonRadii.length > 0 ? Math.min(...components.buttonRadii) : undefined;
  const maxBtnRadius = components.buttonRadii.length > 0 ? Math.max(...components.buttonRadii) : undefined;

  const specs: ComponentStyleDirectionSpec[] = [
    {
      targetComponent: "button",
      borderRadius: radiusTarget,
      padding: 12,
      minHeightPx: 44,
      borderTreatment: `1px solid ${palette.borderSubtle}`,
      spacingNote: "Maintain >= 44px touch height and balanced horizontal padding",
      strategyNote: `Outline/tonal fill on ${palette.surface} with crisp ${radiusTarget}px radius`,
    },
    {
      targetComponent: "cta",
      borderRadius: radiusTarget,
      padding: 14,
      minHeightPx: 46,
      borderTreatment: "none",
      spacingNote: `Primary solid fill ${palette.primaryAccent} with ${palette.primaryAccentText} label`,
      strategyNote: "Reserve highest fill saturation exclusively for primary actions",
    },
    {
      targetComponent: "card",
      borderRadius: cardRadiusTarget,
      padding: 20,
      borderTreatment: `1px solid ${palette.borderSubtle}`,
      shadowTreatment:
        archetype === "editorial" || archetype === "minimal"
          ? "none"
          : "0 1px 3px rgba(17, 22, 34, 0.04)",
      spacingNote: "Group card content with uniform 20px padding",
      densityNote: `${components.spacingDensity === "compact" ? "Open up tight padding" : "Keep calm spacing rhythm"}`,
    },
    {
      targetComponent: "input",
      borderRadius: Math.max(6, radiusTarget - 2),
      padding: 12,
      minHeightPx: 44,
      borderTreatment: `1px solid ${palette.borderSubtle}`,
      focusTreatment: `High-contrast 2px focus ring matching ${palette.primaryAccent}`,
      spacingNote: "Explicit border definition and >= 44px height for reliable form entry",
    },
    {
      targetComponent: "navigation",
      padding: 16,
      borderTreatment: `1px solid ${palette.borderSubtle}`,
      densityNote: components.navigationStyle === "dense-bar" ? "Reduce top-bar clutter to <= 5 links" : "Clean single-row top bar",
      activeStateNote: `Highlight active link with ${palette.textPrimary} weight 600 + subtle indicator`,
      spacingNote: "Keep header navigation clean with >= 16px breathing room",
    },
  ];

  const evidenceParts = [
    `${components.buttonCount} button(s)`,
    `${components.cardCount} card(s)`,
    `${components.inputCount} input(s)`,
    `${components.navCount} nav group(s)`,
    minMeasuredBtnHeight !== undefined ? `min button height ${minMeasuredBtnHeight}px` : null,
    minBtnRadius !== undefined && maxBtnRadius !== undefined
      ? minBtnRadius === maxBtnRadius
        ? `button radius ${minBtnRadius}px`
        : `button radii ${minBtnRadius}–${maxBtnRadius}px`
      : null,
  ].filter(Boolean);

  const componentIssues = issues.filter(
    (i) =>
      i.category === "layout-spacing" ||
      i.category === "cta-clarity" ||
      i.category === "consistency" ||
      i.category === "alignment",
  );

  const hasUndersizedButton = minMeasuredBtnHeight !== undefined && minMeasuredBtnHeight < 44;
  const hasRadiusDrift =
    minBtnRadius !== undefined && maxBtnRadius !== undefined && maxBtnRadius - minBtnRadius >= 6;

  const observation = hasUndersizedButton
    ? `Measured control height drops to ${minMeasuredBtnHeight}px (< 44px touch usability minimum).`
    : hasRadiusDrift
      ? `Mixed corner radii (${minBtnRadius}px–${maxBtnRadius}px) fragment component consistency.`
      : componentIssues.length > 0
        ? `${componentIssues.length} spacing/consistency issue(s) affect control rhythm.`
        : `Component surfaces (${evidenceParts.join(", ")}) benefit from unified ${radiusTarget}px/${cardRadiusTarget}px geometry.`;
  const whyItMatters = "Predictable touch height, quiet hairline borders, and unified radii reduce cognitive friction across forms and cards.";
  const recommendedDirection = `Standardize controls at ${radiusTarget}px radius (cards ${cardRadiusTarget}px), enforce >= 44px interactive height, and use 1px ${palette.borderSubtle} borders over heavy drop shadows.`;
  const expectedEffect = "More tactile control affordances and calmer modular grouping.";

  return {
    specs,
    measuredEvidence: evidenceParts.join(", "),
    currentState: `Measured component tokens: ${evidenceParts.join(", ")}.`,
    problem: observation,
    recommendation: recommendedDirection,
    rationale: `${observation} ${whyItMatters}`,
    breakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
  };
}

function buildBrandLogoRecommendation(
  profile: VisualProfileSnapshot,
  auditId: string,
  palette: SuggestedColorPalette,
): DesignRecommendation | undefined {
  const logo = profile.brandLogoCandidate;
  if (!logo) return undefined;

  const contrastKnown = logo.measuredContrastRatio !== undefined;
  const lowContrast = contrastKnown && logo.measuredContrastRatio! < 4.5;
  const crampedScale = logo.height < 22 || logo.widthPercentOfCanvas > 30;
  const surfaceCompatibility: BrandLogoDirectionSpec["surfaceCompatibility"] =
    logo.effectiveBackgroundHex && computeColorMetrics(logo.effectiveBackgroundHex).lightness < 0.35
      ? "dark-only"
      : logo.effectiveBackgroundHex
        ? "light-only"
        : "unknown";

  const complexityAssessment =
    logo.detectionBasis === "header-image-mark"
      ? logo.width / Math.max(1, logo.height) > 2.4
        ? "Wide lockup (icon + wordmark proportion)"
        : "Compact horizontal or symbol lockup"
      : logo.detectionBasis === "header-nav-brand"
        ? "Clean typographic wordmark inside header navigation"
        : "Explicit header brand mark";

  const colorRelationship = lowContrast
    ? `Current fill ${logo.foregroundHex ?? "mark"} sits at low contrast against ${logo.effectiveBackgroundHex ?? "header"}.`
    : `Current header mark balances against ${logo.effectiveBackgroundHex ?? palette.surface}; align accent/monochrome usage with ${palette.textPrimary}.`;

  const advisoryActions: string[] = [
    crampedScale
      ? `Refine logo proportion from ${logo.width}×${logo.height}px toward 28–36px height without distorting aspect ratio.`
      : "Retain current logo asset and keep 1:1 square icon separated from wide wordmark lockup.",
    lowContrast && logo.foregroundHex && logo.effectiveBackgroundHex
      ? `Raise header mark contrast from ${logo.measuredContrastRatio}:1 toward >= 4.5:1 against header background.`
      : "Prepare explicit monochrome light-surface and dark-surface variants for header and footer use.",
    `Reserve at least ${Math.max(12, Math.round(logo.height * 0.5))}px clearspace around the mark and simplify adjacent header clutter.`,
  ];

  const spec: BrandLogoDirectionSpec = {
    detectedElementId: logo.elementId,
    detectedPlacement: `${logo.region} at (${logo.x}, ${logo.y})`,
    measuredScaleNote: `${logo.width}×${logo.height}px (${logo.widthPercentOfCanvas}% of ${profile.width}px width)`,
    contrastStatus: contrastKnown
      ? `${logo.measuredContrastRatio}:1 (${logo.foregroundHex} on ${logo.effectiveBackgroundHex})`
      : `Backdrop ${logo.effectiveBackgroundHex ?? "unknown"}; foreground pixels inside image asset`,
    surfaceCompatibility,
    complexityAssessment,
    colorRelationship,
    wordmarkIconRelationship:
      "Keep primary header wordmark distinct from a dedicated square 1:1 favicon / app icon.",
    whitespaceNote: `Maintain >= ${Math.max(12, Math.round(logo.height * 0.5))}px clearspace padding around all sides.`,
    alignmentNote: `Align vertical center with top header baseline (${logo.region}).`,
    visualWeightNote:
      logo.widthPercentOfCanvas > 25
        ? "Visual weight dominates the top bar; keep surrounding nav items lighter."
        : "Balanced top-bar visual weight relative to primary navigation.",
    advisoryActions,
    guidance: advisoryActions,
  };

  const observation = `Detected header brand mark "${logo.name}" (${logo.width}×${logo.height}px) in ${logo.region}.`;
  const whyItMatters = "Advisory clearspace, surface pairing, and contrast preserve trust without altering proprietary brand geometry.";
  const recommendedDirection = advisoryActions.slice(0, 2).join(" ");
  const expectedEffect = "Sharper brand recognition across light/dark headers and responsive mobile viewports.";

  return {
    id: `rec-${auditId}-brand-logo`,
    category: "brand-logo-direction",
    measuredEvidence: `${observation} Contrast: ${spec.contrastStatus}.`,
    currentState: `${complexityAssessment} measuring ${spec.measuredScaleNote}.`,
    problem: lowContrast
      ? `Measured header mark contrast (${logo.measuredContrastRatio}:1) is below 4.5:1.`
      : crampedScale
        ? `Header mark proportions (${logo.width}×${logo.height}px) risk crowding or tiny-scale legibility issues.`
        : "Ensure explicit clearspace, monochrome light/dark guidance, and a dedicated square icon without redrawing the original logo.",
    recommendation: recommendedDirection,
    rationale: `${observation} ${whyItMatters}`,
    advisorBreakdown: { observation, whyItMatters, recommendedDirection, expectedEffect },
    brandLogoDirection: spec,
    affectedRegions: [logo.region],
    affectedElementIds: [logo.elementId],
    sourceIssueIds: [],
    confidence: Number(Math.max(0.4, Math.min(0.85, profile.confidence)).toFixed(2)),
    confidenceTier: confidenceToTier(profile.confidence),
  };
}

function buildStrengthsList(
  profile: VisualProfileSnapshot,
  paletteAnalysis: ReturnType<typeof chooseColorPalette>,
  typoAnalysis: ReturnType<typeof chooseTypographyDirection>,
  issues: AuditIssue[],
): string[] {
  const strengths: string[] = [];

  if (profile.brandLogoCandidate) {
    strengths.push(
      `Clear header brand recognition ("${profile.brandLogoCandidate.name}" anchored in ${profile.brandLogoCandidate.region}).`,
    );
  }
  if (paletteAnalysis.keepCurrentPalette || profile.colorProfile?.contrastProfile === "strong") {
    strengths.push(
      `Strong baseline foreground contrast on ${profile.canvasBackgroundHex} keeps primary copy easy to read.`,
    );
  }
  if (typoAnalysis.spec.keepCurrentTypography || (profile.typography.headingToBodyRatio ?? 0) >= 2.0) {
    strengths.push(
      `Clear display-to-body type ratio (${profile.typography.headingToBodyRatio}×) guides initial visual scanning.`,
    );
  }
  if (profile.components.spacingDensity === "spacious" || profile.components.layoutDensity === "open") {
    strengths.push("Generous whitespace around primary groups prevents visual crowding.");
  }
  if (
    profile.components.buttonHeights.length > 0 &&
    Math.min(...profile.components.buttonHeights) >= 44
  ) {
    strengths.push("Interactive buttons already meet or exceed the 44px minimum touch target height.");
  }
  if ((profile.components.imageCount ?? 0) >= 1 && profile.contextSignals.headings.length >= 1) {
    strengths.push("Cohesive pairing of visual media and descriptive hero headline.");
  }
  if (profile.components.navCount >= 1 && profile.components.navigationStyle === "clean-topbar") {
    strengths.push("Clean top navigation footprint keeps page orientation lightweight.");
  }

  if (strengths.length < 3 && issues.filter((i) => i.severity === "critical").length === 0) {
    strengths.push("No severe structural layout breakage detected across extracted containers.");
  }
  if (strengths.length === 0) {
    strengths.push(
      profile.elementCount > 0
        ? "Preserved existing structural layout and user-authored content remain sound starting points."
        : "Clean canvas slate ready for incremental accessible styling once structure is captured.",
    );
  }

  return Array.from(new Set(strengths)).slice(0, 5);
}

function buildAvoidList(
  profile: VisualProfileSnapshot,
  archetype: VisualStyleArchetype,
  palette: SuggestedColorPalette,
  issues: AuditIssue[],
): string[] {
  const avoid: string[] = [];

  if (profile.colorProfile?.saturationLevel === "high" || profile.components.ctaProminence === "competing") {
    avoid.push("Avoid placing saturated brand accents on secondary cards or competing decorative buttons.");
  } else {
    avoid.push("Avoid introducing extra accent colors that dilute the single primary CTA color.");
  }

  avoid.push(
    `Avoid dropping body or button text contrast below 4.5:1 against ${palette.background} and ${palette.surface}.`,
  );

  if (profile.components.borderUsage === "none" && archetype === "editorial") {
    avoid.push("Avoid heavy blurred drop shadows on every card; use subtle 1px borders and spacing instead.");
  } else if (profile.components.cardCount >= 2) {
    avoid.push("Avoid stacking heavy elevation shadows across repeated cards when hairline borders suffice.");
  }

  if (profile.brandLogoCandidate) {
    avoid.push(
      `Avoid replacing or recoloring the "${profile.brandLogoCandidate.name}" brand mark automatically without reviewing clearspace.`,
    );
  } else {
    avoid.push("Avoid mixing more than two font families or inconsistent corner radii across controls.");
  }

  if (issues.some((i) => i.category === "accessibility")) {
    avoid.push("Avoid shrinking interactive button or input heights below 44px on mobile or desktop.");
  }

  return avoid.slice(0, 5);
}

function buildDistinctAlternatives(params: {
  primaryArchetype: VisualStyleArchetype;
  primaryPalette: SuggestedColorPalette;
  profile: VisualProfileSnapshot;
  typography: TypographyDirectionSpec;
  brandLogo?: BrandLogoDirectionSpec;
  issues: AuditIssue[];
  auditId: string;
}): VisualDirectionAlternative[] {
  const { primaryArchetype, primaryPalette, profile, typography, brandLogo, issues, auditId } = params;

  const altCandidateOrder: Array<{
    archetype: VisualStyleArchetype;
    label: string;
    whenToChoose: string;
  }> = [
    {
      archetype: "modern-saas",
      label: "Modern / Clean",
      whenToChoose: "Choose when product clarity, technical precision, and structured workflows matter most.",
    },
    {
      archetype: "editorial",
      label: "Editorial / Warm Paper",
      whenToChoose: "Choose when long-form reading comfort and quiet typographic focus are top priorities.",
    },
    {
      archetype: "premium",
      label: "Premium / High-Contrast",
      whenToChoose: "Choose when positioning the product around craftsmanship, executive polish, and authority.",
    },
    {
      archetype: "organic-natural",
      label: "Organic / Warm",
      whenToChoose: "Choose when conveying calm authenticity, botanical warmth, and human approachability.",
    },
    {
      archetype: "minimal",
      label: "Minimal / Restrained",
      whenToChoose: "Choose when maximum whitespace and neutral restraint should keep content front and center.",
    },
  ];

  const makeVisualSystemForArchetype = (
    arch: VisualStyleArchetype,
    pal: SuggestedColorPalette,
    suffix: string,
  ): RecommendedVisualSystem => {
    const comp = chooseComponentDirection(profile, arch, pal, issues);
    return {
      id: `vsys-${auditId}-${suffix}`,
      visualDirection: arch,
      visualDirectionSummary: `${ARCHETYPE_DISPLAY_NAMES[arch]} · ${pal.rolesSummary}`,
      palette: pal,
      typography,
      components: comp.specs,
      ...(brandLogo ? { brandLogo } : {}),
      constraintsVerified: {
        minBodyContrastRatio: computeWcagContrastRatio(pal.textPrimary, pal.background),
        minCtaContrastRatio: computeWcagContrastRatio(pal.primaryAccentText, pal.primaryAccent),
        minInteractiveHeightPx: 44,
      },
    };
  };

  const primaryOption: VisualDirectionAlternative = {
    id: `alt-${auditId}-recommended`,
    label: `Recommended · ${ARCHETYPE_DISPLAY_NAMES[primaryArchetype]}`,
    isPrimaryRecommended: true,
    archetype: primaryArchetype,
    archetypeLabel: ARCHETYPE_DISPLAY_NAMES[primaryArchetype],
    palette: primaryPalette,
    summary: primaryPalette.rolesSummary,
    whenToChoose: "Best overall match for your observed layout structure, copy signals, and accessibility targets.",
    visualSystem: makeVisualSystemForArchetype(primaryArchetype, primaryPalette, "recommended"),
  };

  const selected: VisualDirectionAlternative[] = [primaryOption];

  for (const cand of altCandidateOrder) {
    if (selected.length >= 3) break;
    if (cand.archetype === primaryArchetype) continue;

    // Make dark alternative explicitly distinct when current primary is light-grounded for Alt B
    const syntheticDarkProfile: VisualProfileSnapshot =
      selected.length === 2 && cand.archetype === "premium"
        ? {
            ...profile,
            colorProfile: {
              ...(profile.colorProfile ?? {
                temperature: "neutral",
                saturationLevel: "muted",
                contrastProfile: "strong",
                backgroundStyle: "dark",
                surfaceStyle: "elevated-cards",
                brandColors: [],
              }),
              backgroundStyle: "dark",
            },
          }
        : profile;

    const candPalette = buildArchetypePresetPalette(cand.archetype, syntheticDarkProfile);

    // Ensure alternatives are noticeably distinct in background OR accent from already selected ones
    const tooSimilar = selected.some(
      (existing) =>
        hexDistance(existing.palette.background, candPalette.background) < 28 &&
        hexDistance(existing.palette.primaryAccent, candPalette.primaryAccent) < 42,
    );
    if (tooSimilar) continue;

    selected.push({
      id: `alt-${auditId}-${cand.archetype}`,
      label: cand.label,
      isPrimaryRecommended: false,
      archetype: cand.archetype,
      archetypeLabel: ARCHETYPE_DISPLAY_NAMES[cand.archetype],
      palette: candPalette,
      summary: candPalette.rolesSummary,
      whenToChoose: cand.whenToChoose,
      visualSystem: makeVisualSystemForArchetype(
        cand.archetype,
        candPalette,
        `alt-${selected.length}`,
      ),
    });
  }

  return selected;
}

export class DeterministicDesignDirectionProvider implements DesignRecommendationProvider {
  readonly id = "deterministic-design-advisor";
  readonly mode = "deterministic" as const;

  async recommend(input: DesignRecommendationProviderInput): Promise<DesignRecommendationSet> {
    const profile = extractVisualProfileSnapshot({
      snapshot: input.snapshot,
      document: input.document,
      pageTitle: input.pageTitle,
      source: input.source,
    });

    const classification = classifyVisualArchetype(profile);
    const designGoals = detectDesignGoals(profile, classification.archetype, input.issues);
    const colorChoice = chooseColorPalette(profile, classification.archetype, designGoals, input.issues);
    const typoChoice = chooseTypographyDirection(profile, classification.archetype, input.issues);
    const componentChoice = chooseComponentDirection(
      profile,
      classification.archetype,
      colorChoice.palette,
      input.issues,
    );
    const brandRec = buildBrandLogoRecommendation(profile, input.auditId, colorChoice.palette);

    const strengths = buildStrengthsList(profile, colorChoice, typoChoice, input.issues);
    const avoid = buildAvoidList(profile, classification.archetype, colorChoice.palette, input.issues);
    const alternatives = buildDistinctAlternatives({
      primaryArchetype: classification.archetype,
      primaryPalette: colorChoice.palette,
      profile,
      typography: typoChoice.spec,
      brandLogo: brandRec?.brandLogoDirection,
      issues: input.issues,
      auditId: input.auditId,
    });

    const primaryVisualSystem = alternatives[0]!.visualSystem;
    // Preserve stable root ID `vsys-${input.auditId}` expected by Phase 1–4 callers
    const recommendedVisualSystem: RecommendedVisualSystem = {
      ...primaryVisualSystem,
      id: `vsys-${input.auditId}`,
    };
    alternatives[0] = {
      ...alternatives[0]!,
      visualSystem: recommendedVisualSystem,
    };

    const colorIssueIds = input.issues
      .filter((i) => i.category === "color-contrast" || i.category === "accessibility")
      .map((i) => i.id);
    const typoIssueIds = input.issues
      .filter((i) => i.category === "typography" || i.category === "visual-hierarchy")
      .map((i) => i.id);
    const componentIssueIds = input.issues
      .filter(
        (i) =>
          i.category === "layout-spacing" ||
          i.category === "cta-clarity" ||
          i.category === "consistency" ||
          i.category === "alignment",
      )
      .map((i) => i.id);

    const recommendations: DesignRecommendation[] = [
      {
        id: `rec-${input.auditId}-color-direction`,
        category: "color-direction",
        measuredEvidence: colorChoice.currentState,
        currentState: colorChoice.currentState,
        problem: colorChoice.problem,
        recommendation: colorChoice.recommendation,
        rationale: colorChoice.rationale,
        advisorBreakdown: colorChoice.breakdown,
        suggestedPalette: colorChoice.palette,
        affectedRegions: profile.regions.length > 0 ? profile.regions : ["Full canvas"],
        affectedElementIds: [],
        sourceIssueIds: colorIssueIds,
        confidence: profile.confidence,
        confidenceTier: confidenceToTier(profile.confidence),
      },
      {
        id: `rec-${input.auditId}-typography-direction`,
        category: "typography-direction",
        measuredEvidence: typoChoice.measuredEvidence,
        currentState: typoChoice.currentState,
        problem: typoChoice.problem,
        recommendation: typoChoice.recommendation,
        rationale: typoChoice.rationale,
        advisorBreakdown: typoChoice.breakdown,
        typographyDirection: typoChoice.spec,
        affectedRegions: profile.regions.length > 0 ? profile.regions : ["Text hierarchy"],
        affectedElementIds: [],
        sourceIssueIds: typoIssueIds,
        confidence:
          profile.typography.measuredFontSizeCount > 0
            ? profile.confidence
            : Number(Math.min(0.42, profile.confidence).toFixed(2)),
        confidenceTier: confidenceToTier(
          profile.typography.measuredFontSizeCount > 0
            ? profile.confidence
            : Math.min(0.42, profile.confidence),
        ),
      },
      {
        id: `rec-${input.auditId}-visual-style`,
        category: "visual-style",
        measuredEvidence: classification.fitSignals.join("; "),
        currentState: `${profile.elementCount} detected UI element(s), ${profile.contextSignals.recognizedTextCount} recognized text string(s)${profile.contextSignals.pageTitle ? `, title "${profile.contextSignals.pageTitle}"` : ""}.`,
        problem:
          profile.elementCount === 0
            ? "Too few measurable elements exist to establish a distinctive domain aesthetic."
            : `Visual presentation can align more coherently around a ${classification.archetypeLabel} system.`,
        recommendation: `Adopt a ${classification.archetypeLabel} visual direction unifying palette, typography scale, and component treatment.`,
        rationale: classification.rationale,
        advisorBreakdown: {
          observation: classification.fitSignals[0] ?? `${profile.elementCount} elements inspected.`,
          whyItMatters: designGoals[0]
            ? `Supports primary detected goal: ${designGoals[0].label}.`
            : "Aligns visual impression with interface structure.",
          recommendedDirection: `Adopt ${classification.archetypeLabel} system.`,
          expectedEffect: "Cohesive hierarchy and immediate visual appropriateness.",
        },
        visualDirection: {
          archetype: classification.archetype,
          fitSignals: classification.fitSignals,
        },
        affectedRegions: profile.regions.length > 0 ? profile.regions : ["Page composition"],
        affectedElementIds: [],
        sourceIssueIds: input.issues.map((i) => i.id).slice(0, 6),
        confidence: classification.confidence,
        confidenceTier: classification.confidenceTier,
      },
      {
        id: `rec-${input.auditId}-component-style`,
        category: "component-style",
        measuredEvidence: componentChoice.measuredEvidence,
        currentState: componentChoice.currentState,
        problem: componentChoice.problem,
        recommendation: componentChoice.recommendation,
        rationale: componentChoice.rationale,
        advisorBreakdown: componentChoice.breakdown,
        componentDirection: componentChoice.specs,
        affectedRegions: profile.regions.length > 0 ? profile.regions : ["Interactive controls"],
        affectedElementIds: [],
        sourceIssueIds: componentIssueIds,
        confidence:
          profile.elementCount > 0
            ? profile.confidence
            : Number(Math.min(0.4, profile.confidence).toFixed(2)),
        confidenceTier: confidenceToTier(
          profile.elementCount > 0 ? profile.confidence : Math.min(0.4, profile.confidence),
        ),
      },
    ];

    if (brandRec) {
      recommendations.push(brandRec);
    }

    const keepCurrentDesignRecommended =
      Boolean(colorChoice.keepCurrentPalette) &&
      Boolean(typoChoice.spec.keepCurrentTypography) &&
      input.issues.filter((i) => i.severity === "critical" || i.severity === "high").length === 0;

    const limitations = [
      "Deterministic design direction grounded in measured Layer A evidence without external LLM reliance.",
      ...profile.evidenceLimitations,
    ];

    return {
      auditId: input.auditId,
      projectId: input.projectId,
      source: input.source,
      archetype: classification.archetype,
      archetypeLabel: classification.archetypeLabel,
      archetypeConfidence: classification.confidence,
      archetypeConfidenceTier: classification.confidenceTier,
      whyThisDirection: classification.rationale,
      advisorRationale: colorChoice.breakdown,
      designGoals,
      strengths,
      avoid,
      alternatives,
      keepCurrentDesignRecommended,
      currentProfile: profile,
      recommendations,
      recommendedVisualSystem,
      provider: {
        id: this.id,
        mode: this.mode,
      },
      limitations,
      generatedAt: new Date().toISOString(),
    };
  }
}
