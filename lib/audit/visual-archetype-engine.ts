import type { AuditIssue } from "../domain/audit.ts";
import type {
  ConfidenceTier,
  DesignGoal,
  DesignGoalScore,
  VisualProfileSnapshot,
  VisualStyleArchetype,
} from "../domain/design-recommendation.ts";

export const ARCHETYPE_DISPLAY_NAMES: Record<VisualStyleArchetype, string> = {
  minimal: "Minimal",
  editorial: "Editorial",
  premium: "Premium / Luxury",
  luxury: "Premium / Luxury",
  "modern-saas": "Modern SaaS",
  "organic-natural": "Organic / Natural",
  "corporate-financial": "Corporate / Financial",
  "creative-portfolio": "Creative / Portfolio",
  ecommerce: "E-commerce",
  "healthcare-trust": "Healthcare / Trust",
  education: "Education",
  playful: "Playful",
  "bold-experimental": "Bold / Experimental",
};

export function confidenceToTier(confidence: number): ConfidenceTier {
  if (confidence >= 0.72) return "high";
  if (confidence >= 0.45) return "medium";
  return "low";
}

export interface ArchetypeClassificationResult {
  archetype: VisualStyleArchetype;
  archetypeLabel: string;
  confidence: number;
  confidenceTier: ConfidenceTier;
  fitSignals: string[];
  rationale: string;
  rankedCandidates: Array<{
    archetype: VisualStyleArchetype;
    score: number;
    reasons: string[];
  }>;
}

export function classifyVisualArchetype(
  profile: VisualProfileSnapshot,
): ArchetypeClassificationResult {
  if (profile.elementCount === 0 && !profile.contextSignals.pageTitle) {
    return {
      archetype: "minimal",
      archetypeLabel: ARCHETYPE_DISPLAY_NAMES.minimal,
      confidence: 0.25,
      confidenceTier: "low",
      fitSignals: [
        "Insufficient structured elements or text context extracted; avoiding forced domain assumptions.",
      ],
      rationale:
        "Because too few measurable elements exist to confirm brand or domain signals, a clean Minimal direction preserves clarity without guessing.",
      rankedCandidates: [{ archetype: "minimal", score: 1, reasons: ["Conservative fallback baseline"] }],
    };
  }

  const scores = new Map<VisualStyleArchetype, { score: number; reasons: string[] }>();
  const addWeight = (archetype: VisualStyleArchetype, weight: number, reason: string) => {
    const entry = scores.get(archetype) ?? { score: 0, reasons: [] };
    entry.score += weight;
    if (reason) entry.reasons.push(reason);
    scores.set(archetype, entry);
  };

  // 1. Copy / Page Title domain keyword weighting (strong explicit signal)
  const kwMatches = profile.contextSignals.keywordMatches ?? {};
  for (const [archKey, words] of Object.entries(kwMatches) as Array<
    [VisualStyleArchetype, string[] | undefined]
  >) {
    if (!words || words.length === 0) continue;
    const weight = Math.min(48, 22 + (words.length - 1) * 9);
    addWeight(
      archKey,
      weight,
      `Observed copy signals (${words.slice(0, 4).join(", ")})`,
    );
  }

  const { components, typography, dominantColors, colorProfile } = profile;
  const maxSat = Math.max(0, ...dominantColors.map((c) => c.saturation));
  const darkNeutralPct = dominantColors
    .filter((c) => c.family === "neutral-dark")
    .reduce((sum, c) => sum + c.coveragePercent, 0);
  const bluePct = dominantColors
    .filter((c) => c.family === "blue")
    .reduce((sum, c) => sum + c.coveragePercent, 0);
  const greenWarmPct = dominantColors
    .filter((c) => c.family === "green" || c.family === "warm-earth")
    .reduce((sum, c) => sum + c.coveragePercent, 0);
  const maxButtonRadius = components.buttonRadii.length > 0 ? Math.max(...components.buttonRadii) : 0;

  // 2. Organic / Natural structural & color signals
  if ((components.imageCount ?? 0) >= 1 && greenWarmPct >= 15) {
    addWeight(
      "organic-natural",
      18,
      `Organic imagery combined with earthy/green tones (${Math.round(greenWarmPct)}% coverage)`,
    );
  }
  if ((components.imageCount ?? 0) >= 1 && colorProfile?.saturationLevel === "muted") {
    addWeight("organic-natural", 10, "Muted color saturation with visual imagery");
  }

  // 3. Modern SaaS structural & chromatic signals
  if (components.inputCount >= 2 || (components.buttonCount >= 2 && components.cardCount >= 2)) {
    addWeight(
      "modern-saas",
      22,
      `Interactive controls (${components.buttonCount} button(s), ${components.cardCount} card(s), ${components.inputCount} input(s))`,
    );
  }
  if (bluePct >= 12 || (profile.accentColorHex && computeIsBlueHex(profile))) {
    addWeight(
      "modern-saas",
      components.layoutDensity === "dense" || components.spacingDensity === "compact" ? 18 : 10,
      "Cool cobalt/blue interactive accent pattern",
    );
  }

  // 4. Editorial signals: high text balance + open spacing + strong type scale
  if (typography.textElementCount >= 4 && components.buttonCount <= 2) {
    addWeight(
      "editorial",
      22,
      `Editorial text density (${typography.textElementCount} text blocks vs ${components.buttonCount} primary action(s))`,
    );
  }
  if (components.layoutDensity === "open" && (typography.headingToBodyRatio ?? 0) >= 2.1) {
    addWeight(
      "editorial",
      14,
      `Generous open whitespace with ${typography.headingToBodyRatio}× display hierarchy`,
    );
  }

  // 5. Premium / Luxury signals: dark-anchored or warm minimal high contrast + large display scale
  if (
    (darkNeutralPct >= 35 || colorProfile?.backgroundStyle === "dark") &&
    (typography.largestHeadingPx ?? 0) >= 32 &&
    components.inputCount === 0
  ) {
    addWeight(
      "premium",
      24,
      `Dark-anchored neutral ground (${Math.round(darkNeutralPct)}%) paired with ${typography.largestHeadingPx}px hero scale`,
    );
  }
  if (
    colorProfile?.contrastProfile === "strong" &&
    maxSat < 0.3 &&
    components.layoutDensity !== "dense" &&
    (typography.largestHeadingPx ?? 0) >= 34
  ) {
    addWeight(
      "premium",
      14,
      "Restrained low-saturation palette with high-contrast focal typography",
    );
  }

  // 6. Corporate / Financial signals
  if (
    colorProfile?.temperature === "cool" &&
    colorProfile?.backgroundStyle === "light" &&
    components.navCount >= 1 &&
    components.buttonCount >= 1 &&
    (components.borderUsage === "subtle" || components.cardCount >= 2)
  ) {
    addWeight("corporate-financial", 12, "Structured light grid with calm cool trust palette");
  }

  // 7. E-commerce signals
  if ((components.imageCount ?? 0) >= 2 && components.cardCount >= 2 && components.buttonCount >= 2) {
    addWeight("ecommerce", 16, "Multi-card visual grid with repeated conversion actions");
  }

  // 8. Creative / Portfolio & Bold / Experimental signals
  if ((components.imageCount ?? 0) >= 2 && components.inputCount === 0 && components.cardCount <= 3) {
    addWeight("creative-portfolio", 12, "Image-led gallery composition with minimal form chrome");
  }
  if (maxButtonRadius >= 16 && maxSat >= 0.45) {
    addWeight(
      "playful",
      20,
      `Rounded pill controls (up to ${maxButtonRadius}px radius) with vivid ${Math.round(maxSat * 100)}% saturation`,
    );
  }
  if (maxSat >= 0.65 && (typography.largestHeadingPx ?? 0) >= 44) {
    addWeight(
      "bold-experimental",
      16,
      `Oversized display headline (${typography.largestHeadingPx}px) with high-chroma contrast`,
    );
  }

  // 9. Minimal baseline always competes lightly
  addWeight(
    "minimal",
    components.layoutDensity === "open" && maxSat < 0.25 ? 16 : 8,
    `${profile.elementCount} detected structural element(s)`,
  );

  const ranked = Array.from(scores.entries())
    .map(([archetype, data]) => ({ archetype, score: data.score, reasons: data.reasons }))
    .sort((a, b) => b.score - a.score);

  const top = ranked[0]!;
  const second = ranked[1];

  // Do not force a specific industry/domain archetype when evidence is weak or close to zero
  const lowEvidenceConfidence = profile.confidence < 0.42 || top.score < 16;
  const chosenArchetype: VisualStyleArchetype = lowEvidenceConfidence ? "minimal" : top.archetype;
  const margin = second ? top.score - second.score : top.score;
  const rawConf = lowEvidenceConfidence
    ? Math.min(0.42, profile.confidence)
    : Math.min(0.92, profile.confidence * 0.72 + Math.min(0.22, margin * 0.008) + Math.min(0.12, top.score * 0.002));
  const confidence = Number(Math.max(0.2, rawConf).toFixed(2));
  const confidenceTier = confidenceToTier(confidence);
  const archetypeLabel = ARCHETYPE_DISPLAY_NAMES[chosenArchetype] ?? chosenArchetype;

  const activeReasons =
    chosenArchetype === top.archetype
      ? top.reasons
      : ["Limited contextual copy or domain markers; retaining a low-assumption Minimal baseline."];

  const fitSignals = [
    ...activeReasons.slice(0, 3),
    ...(profile.contextSignals.pageTitle ? [`Page title: "${profile.contextSignals.pageTitle}"`] : []),
  ];

  const rationale = lowEvidenceConfidence
    ? `Available signals (${profile.elementCount} elements, confidence ${Math.round(confidence * 100)}%) are too limited to force a domain-specific aesthetic, so a conservative Minimal baseline avoids unverified style leaps.`
    : `${archetypeLabel} aligns with measured UI evidence: ${activeReasons.slice(0, 2).join(" and ")}.`;

  return {
    archetype: chosenArchetype,
    archetypeLabel,
    confidence,
    confidenceTier,
    fitSignals,
    rationale,
    rankedCandidates: ranked.slice(0, 5),
  };
}

function computeIsBlueHex(profile: VisualProfileSnapshot): boolean {
  const accentStat = profile.dominantColors.find((c) => c.hex === profile.accentColorHex);
  return accentStat?.family === "blue";
}

export function detectDesignGoals(
  profile: VisualProfileSnapshot,
  archetype: VisualStyleArchetype,
  issues: ReadonlyArray<AuditIssue>,
): DesignGoalScore[] {
  const goals: DesignGoalScore[] = [];
  const pushGoal = (goal: DesignGoal, label: string, conf: number, evidence: string) => {
    const clamped = Number(Math.min(0.94, Math.max(0.25, conf)).toFixed(2));
    goals.push({
      goal,
      label,
      confidence: clamped,
      confidenceTier: confidenceToTier(clamped),
      evidence,
    });
  };

  const hasContrastOrA11yIssue = issues.some(
    (i) => i.category === "color-contrast" || i.category === "accessibility",
  );
  if (hasContrastOrA11yIssue || profile.colorProfile?.contrastProfile === "needs-work") {
    pushGoal(
      "accessibility",
      "Accessibility",
      0.86,
      "Contrast or interactive target-size findings show legibility and tap comfort need reinforcement.",
    );
  }

  if (archetype === "organic-natural") {
    pushGoal(
      "natural-sustainable",
      "Natural / Sustainable",
      profile.confidence >= 0.65 ? 0.85 : 0.62,
      "Content and visual context point toward calm botanical authenticity.",
    );
    pushGoal(
      "calm",
      "Calm",
      0.78,
      "Warm neutral ground and restrained chromatic weight avoid harsh visual glare.",
    );
  } else if (archetype === "modern-saas") {
    pushGoal(
      "clarity",
      "Clarity",
      0.82,
      `${profile.components.inputCount} form control(s) and structured SaaS cards prioritize scannable task clarity.`,
    );
    pushGoal(
      "technical-credibility",
      "Technical Credibility",
      0.76,
      "Product-workflow terminology and structured interface components call for dependable precision.",
    );
  } else if (archetype === "premium" || archetype === "luxury") {
    pushGoal(
      "premium-perception",
      "Premium Perception",
      0.82,
      "High-contrast typography and restrained neutral tones support intentional craftsmanship.",
    );
  } else if (archetype === "editorial" || archetype === "education") {
    pushGoal(
      "content-readability",
      "Content Readability",
      0.84,
      `${profile.typography.textElementCount} text region(s) center the experience on comfortable reading flow.`,
    );
  } else if (archetype === "corporate-financial" || archetype === "healthcare-trust") {
    pushGoal(
      "trust",
      "Trust",
      0.84,
      "Regulated/service context relies on calm visual reliability and unmistakable legibility.",
    );
  } else if (archetype === "ecommerce") {
    pushGoal(
      "conversion",
      "Conversion",
      0.8,
      `${profile.components.buttonCount} action button(s) and card offers prioritize unambiguous primary CTAs.`,
    );
  } else if (archetype === "creative-portfolio" || archetype === "bold-experimental") {
    pushGoal(
      "creativity",
      "Creativity",
      0.74,
      "Display hierarchy and visual showcase pacing express distinct authorial voice.",
    );
  } else if (archetype === "playful") {
    pushGoal(
      "energy",
      "Energy",
      0.74,
      "Saturated palette and rounded interactive forms communicate approachable energy.",
    );
  }

  if (
    profile.components.buttonCount > 0 &&
    !goals.some((g) => g.goal === "conversion") &&
    (profile.components.ctaProminence === "competing" || profile.components.ctaProminence === "subdued")
  ) {
    pushGoal(
      "conversion",
      "Conversion",
      0.7,
      `Detected ${profile.components.buttonCount} CTA button(s) whose prominence can be sharpened around one primary action.`,
    );
  }

  if (!goals.some((g) => g.goal === "clarity") && profile.elementCount >= 3) {
    pushGoal(
      "clarity",
      "Clarity",
      Number(Math.min(0.75, profile.confidence).toFixed(2)),
      "Structured surface separation helps visitors scan key content immediately.",
    );
  }

  if (goals.length === 0) {
    pushGoal(
      "clarity",
      "Clarity",
      0.34,
      "Conservative baseline goal inferred due to limited contextual evidence.",
    );
  }

  return goals.sort((a, b) => b.confidence - a.confidence).slice(0, 4);
}
