import type {
  ColorFamily,
  DetectedPageType,
  PageContentTone,
  VisualProfileBrandCandidate,
  VisualProfileColorRole,
  VisualProfileColorSummary,
  VisualProfileComponentTokens,
  VisualProfileContextSignals,
  VisualProfileSnapshot,
  VisualProfileTypographySummary,
  VisualStyleArchetype,
} from "../domain/design-recommendation.ts";
import type { EditorDocument } from "../domain/editor.ts";
import {
  buildEvidenceSnapshotFromEditorDocument,
  computeColorMetrics,
  computeWcagContrastRatio,
  normalizeHexUpper,
  type AuditEvidenceSnapshot,
  type EvidenceElement,
} from "./dual-axis-engine.ts";

const ARCHETYPE_KEYWORD_SIGNALS: Record<VisualStyleArchetype, readonly string[]> = {
  "organic-natural": [
    "organic",
    "botanical",
    "natural",
    "skincare",
    "wellness",
    "herbal",
    "tea",
    "matcha",
    "farm",
    "harvest",
    "forest",
    "eco",
    "sustainable",
    "earth",
    "clay",
    "linen",
    "artisan",
    "apothecary",
  ],
  editorial: [
    "journal",
    "magazine",
    "editorial",
    "essay",
    "essays",
    "archive",
    "issue",
    "edition",
    "dispatch",
    "publication",
    "monograph",
    "chapter",
    "review",
    "fieldnotes",
  ],
  luxury: [
    "bespoke",
    "atelier",
    "couture",
    "concierge",
    "collector",
    "reserve",
    "private client",
    "limited edition",
    "craftsmanship",
    "heritage",
  ],
  "modern-saas": [
    "workflow",
    "analytics",
    "dashboard",
    "automation",
    "workspace",
    "pricing",
    "api",
    "deploy",
    "integrations",
    "cloud",
    "team",
    "enterprise",
    "start free",
    "book demo",
  ],
  premium: [
    "studio",
    "architecture",
    "advisory",
    "consultancy",
    "portfolio",
    "craft",
    "precision",
  ],
  playful: [
    "play",
    "game",
    "kids",
    "arcade",
    "puzzle",
    "party",
    "fun",
    "sticker",
    "comic",
  ],
  "bold-experimental": [
    "manifesto",
    "experimental",
    "kinetic",
    "avant",
    "brutalist",
    "drop 01",
    "soundtrack",
  ],
  "corporate-financial": [
    "fintech",
    "banking",
    "treasury",
    "compliance",
    "wealth",
    "audit",
    "capital",
    "payroll",
    "insurance",
    "institutional",
    "governance",
    "security",
  ],
  ecommerce: [
    "add to cart",
    "add to bag",
    "checkout",
    "shop now",
    "bestsellers",
    "free shipping",
    "collection",
    "new arrivals",
    "wishlist",
    "sizes",
    "in stock",
  ],
  "healthcare-trust": [
    "clinic",
    "patient",
    "medical",
    "health",
    "telehealth",
    "care team",
    "doctor",
    "appointment",
    "hipaa",
    "diagnostic",
    "therapy",
  ],
  "creative-portfolio": [
    "portfolio",
    "case study",
    "selected work",
    "creative director",
    "art direction",
    "photography",
    "exhibitions",
    "freelance",
    "reel",
  ],
  education: [
    "course",
    "curriculum",
    "syllabus",
    "lesson",
    "students",
    "cohort",
    "certification",
    "academy",
    "enroll",
    "learning",
  ],
  minimal: [
    "minimal",
    "simple",
    "clean",
    "quiet",
    "focus",
  ],
};

function classifyColorFamily(metrics: {
  saturation: number;
  lightness: number;
  hue: number;
}): ColorFamily {
  if (metrics.saturation < 0.16) {
    if (metrics.lightness < 0.28) return "neutral-dark";
    if (metrics.lightness > 0.78) return "neutral-light";
    return "neutral-mid";
  }

  const h = metrics.hue;
  if (h >= 190 && h <= 255) return "blue";
  if (h >= 75 && h < 165) return "green";
  if (h >= 25 && h < 75) {
    return metrics.saturation < 0.45 || metrics.lightness > 0.68 ? "warm-earth" : "amber";
  }
  if (h >= 255 && h <= 325) return "purple";
  return "red";
}

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Number(((sorted[mid - 1]! + sorted[mid]!) / 2).toFixed(1));
}

function uniqueRounded(values: Array<number | undefined>): number[] {
  const seen = new Set<number>();
  for (const val of values) {
    if (typeof val === "number" && Number.isFinite(val)) {
      seen.add(Math.round(val));
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

function mostFrequent(values: Array<string | undefined>): string | undefined {
  const counts = new Map<string, number>();
  for (const val of values) {
    if (!val) continue;
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [key, count] of counts.entries()) {
    if (count > bestCount) {
      best = key;
      bestCount = count;
    }
  }
  return best;
}

function describeVerticalRegion(el: Pick<EvidenceElement, "x" | "y" | "width" | "height">, canvasWidth: number, canvasHeight: number): string {
  const yCenterRatio = (el.y + el.height / 2) / Math.max(1, canvasHeight);
  const xCenterRatio = (el.x + el.width / 2) / Math.max(1, canvasWidth);
  const horiz = xCenterRatio < 0.34 ? "left" : xCenterRatio > 0.66 ? "right" : "center";

  if (yCenterRatio <= 0.16) return `Top header (${horiz})`;
  if (yCenterRatio <= 0.45) return `Hero / upper fold (${horiz})`;
  if (yCenterRatio <= 0.78) return `Mid-page content (${horiz})`;
  return `Lower / footer (${horiz})`;
}

function extractColorRoles(
  snapshot: AuditEvidenceSnapshot,
  canvasBackgroundHex: string,
): {
  dominantColors: VisualProfileColorRole[];
  surfaceColorHex?: string;
  primaryTextColorHex?: string;
  accentColorHex?: string;
} {
  const dominantColors: VisualProfileColorRole[] = [...snapshot.colorDistribution]
    .sort((a, b) => b.coveragePercent - a.coveragePercent)
    .slice(0, 8)
    .map((stat) => {
      const hex = normalizeHexUpper(stat.hex) ?? stat.hex.toUpperCase();
      const metrics = computeColorMetrics(hex);
      return {
        hex,
        coveragePercent: Number(stat.coveragePercent.toFixed(1)),
        saturation: metrics.saturation,
        luminance: metrics.luminance,
        lightness: metrics.lightness,
        hue: metrics.hue,
        family: classifyColorFamily(metrics),
      };
    });

  const surfaceCandidates = snapshot.elements
    .filter((el) => el.kind === "container" || el.kind === "section" || el.kind === "nav")
    .map((el) => normalizeHexUpper(el.backgroundColor))
    .filter((hex): hex is string => Boolean(hex && hex !== canvasBackgroundHex));

  const surfaceColorHex = mostFrequent(surfaceCandidates);

  const textColorCandidates = snapshot.elements
    .filter((el) => el.kind === "text")
    .map((el) => normalizeHexUpper(el.color))
    .filter((hex): hex is string => Boolean(hex));

  const primaryTextColorHex = mostFrequent(textColorCandidates);

  const buttonBgCandidates = snapshot.elements
    .filter((el) => el.kind === "button")
    .map((el) => normalizeHexUpper(el.backgroundColor))
    .filter((hex): hex is string => {
      if (!hex || hex === canvasBackgroundHex) return false;
      const m = computeColorMetrics(hex);
      return m.saturation >= 0.18 || hex !== "#FFFFFF";
    });

  const chromaticColorStat = dominantColors.find(
    (c) => c.saturation >= 0.25 && c.hex !== canvasBackgroundHex,
  );

  const accentColorHex = mostFrequent(buttonBgCandidates) ?? chromaticColorStat?.hex;

  return {
    dominantColors,
    surfaceColorHex,
    primaryTextColorHex,
    accentColorHex,
  };
}

function buildColorProfileSummary(
  snapshot: AuditEvidenceSnapshot,
  canvasBackgroundHex: string,
  colorRoles: ReturnType<typeof extractColorRoles>,
): VisualProfileColorSummary {
  const { dominantColors } = colorRoles;
  let warmWeight = 0;
  let coolWeight = 0;
  let neutralWeight = 0;
  let weightedSat = 0;
  let totalWeight = 0;

  for (const c of dominantColors) {
    const w = Math.max(1, c.coveragePercent);
    totalWeight += w;
    weightedSat += c.saturation * w;
    if (c.saturation < 0.16) {
      neutralWeight += w;
    } else if (c.family === "warm-earth" || c.family === "amber" || c.family === "red") {
      warmWeight += w;
    } else if (c.family === "blue" || c.family === "purple") {
      coolWeight += w;
    } else {
      // Green spans cool-neutral to warm-olive depending on hue (< 115 leans warmer olive)
      if (c.hue < 115) warmWeight += w;
      else coolWeight += w;
    }
  }

  const temperature: VisualProfileColorSummary["temperature"] =
    warmWeight > coolWeight * 1.4 && warmWeight >= 12
      ? "warm"
      : coolWeight > warmWeight * 1.4 && coolWeight >= 12
        ? "cool"
        : warmWeight >= 12 && coolWeight >= 12
          ? "mixed"
          : neutralWeight > 0
            ? "neutral"
            : computeColorMetrics(canvasBackgroundHex).saturation < 0.14
              ? "neutral"
              : "warm";

  const avgSat = totalWeight > 0 ? weightedSat / totalWeight : computeColorMetrics(canvasBackgroundHex).saturation;
  const maxSat = Math.max(0, ...dominantColors.map((c) => c.saturation));
  const largeHighSat = dominantColors.some((c) => c.saturation >= 0.48 && c.coveragePercent >= 30);
  const saturationLevel: VisualProfileColorSummary["saturationLevel"] =
    largeHighSat || avgSat >= 0.34
      ? "high"
      : avgSat <= 0.14 && maxSat <= 0.25
        ? "muted"
        : "balanced";

  const textAndBtns = snapshot.elements.filter(
    (el) => (el.kind === "text" || el.kind === "button") && el.color,
  );
  let passing = 0;
  let failing = 0;
  for (const el of textAndBtns) {
    const bg = normalizeHexUpper(el.effectiveBackgroundColor ?? el.backgroundColor ?? canvasBackgroundHex) ?? canvasBackgroundHex;
    const fg = normalizeHexUpper(el.color);
    if (!fg) continue;
    if (computeWcagContrastRatio(fg, bg) >= 4.5) passing += 1;
    else failing += 1;
  }
  const contrastProfile: VisualProfileColorSummary["contrastProfile"] =
    failing > 0
      ? "needs-work"
      : passing >= 2
        ? "strong"
        : "moderate";

  const canvasLight = computeColorMetrics(canvasBackgroundHex).lightness;
  const surfaceLight = colorRoles.surfaceColorHex
    ? computeColorMetrics(colorRoles.surfaceColorHex).lightness
    : canvasLight;
  const backgroundStyle: VisualProfileColorSummary["backgroundStyle"] =
    canvasLight < 0.32 && surfaceLight > 0.65
      ? "mixed"
      : canvasLight < 0.38
        ? "dark"
        : "light";

  const hasCards = snapshot.elements.some((el) => el.kind === "container" && el.width < snapshot.width * 0.9);
  const surfaceStyle: VisualProfileColorSummary["surfaceStyle"] =
    !hasCards
      ? "minimal"
      : colorRoles.surfaceColorHex && colorRoles.surfaceColorHex !== canvasBackgroundHex
        ? "elevated-cards"
        : "flat";

  const brandColors = Array.from(
    new Set(
      [
        colorRoles.accentColorHex,
        ...dominantColors
          .filter((c) => c.saturation >= 0.22 && c.hex !== canvasBackgroundHex)
          .map((c) => c.hex),
      ].filter((hex): hex is string => Boolean(hex)),
    ),
  ).slice(0, 4);

  return {
    temperature,
    saturationLevel,
    contrastProfile,
    backgroundStyle,
    surfaceStyle,
    brandColors,
  };
}

function extractTypographySummary(
  elements: EvidenceElement[],
  document?: EditorDocument,
): VisualProfileTypographySummary {
  const roles = document?.reconstruction?.elementRoles ?? {};
  const sourceTags = document?.reconstruction?.sourceTags ?? {};

  const headingSizes: number[] = [];
  const bodySizes: number[] = [];
  const buttonSizes: number[] = [];
  const headingWeights: number[] = [];
  const bodyWeights: number[] = [];
  let textElementCount = 0;
  let measuredFontSizeCount = 0;

  for (const el of elements) {
    if (el.kind === "text" || el.kind === "nav") {
      textElementCount += 1;
      if (typeof el.fontSize === "number" && Number.isFinite(el.fontSize)) {
        measuredFontSizeCount += 1;
        const tag = (sourceTags[el.id] ?? "").toLowerCase();
        const role = (roles[el.id] ?? "").toLowerCase();
        const isHeading =
          /^h[1-6]$/.test(tag) ||
          role.includes("heading") ||
          role.includes("hero") ||
          el.fontSize >= 22;

        if (isHeading) {
          headingSizes.push(Math.round(el.fontSize));
          if (typeof el.fontWeight === "number") headingWeights.push(Math.round(el.fontWeight));
        } else {
          bodySizes.push(Math.round(el.fontSize));
          if (typeof el.fontWeight === "number") bodyWeights.push(Math.round(el.fontWeight));
        }
      }
    } else if (el.kind === "button" && typeof el.fontSize === "number" && Number.isFinite(el.fontSize)) {
      measuredFontSizeCount += 1;
      buttonSizes.push(Math.round(el.fontSize));
    }
  }

  const largestHeadingPx = headingSizes.length > 0 ? Math.max(...headingSizes) : undefined;
  const medianBodyPx = median(bodySizes);
  const medianButtonPx = median(buttonSizes);
  const headingToBodyRatio =
    largestHeadingPx && medianBodyPx && medianBodyPx > 0
      ? Number((largestHeadingPx / medianBodyPx).toFixed(2))
      : undefined;

  const avgHeadingWeight =
    headingWeights.length > 0
      ? Math.round(headingWeights.reduce((s, w) => s + w, 0) / headingWeights.length)
      : undefined;
  const fontCharacteristics =
    measuredFontSizeCount === 0
      ? "Unmeasured type hierarchy"
      : `${avgHeadingWeight ? `${avgHeadingWeight}-weight headings` : "Measured headings"} with ${medianBodyPx ?? "unmeasured"}px body`;

  const hierarchyAssessment: VisualProfileTypographySummary["hierarchyAssessment"] =
    measuredFontSizeCount === 0 || headingToBodyRatio === undefined
      ? "unmeasured"
      : headingToBodyRatio >= 2.0 && (medianBodyPx ?? 16) >= 15
        ? "strong"
        : headingToBodyRatio >= 1.5
          ? "moderate"
          : "weak";

  return {
    textElementCount,
    measuredFontSizeCount,
    headingSizes: uniqueRounded(headingSizes),
    bodySizes: uniqueRounded(bodySizes),
    buttonSizes: uniqueRounded(buttonSizes),
    headingWeights: uniqueRounded(headingWeights),
    bodyWeights: uniqueRounded(bodyWeights),
    ...(largestHeadingPx !== undefined ? { largestHeadingPx } : {}),
    ...(medianBodyPx !== undefined ? { medianBodyPx } : {}),
    ...(medianButtonPx !== undefined ? { medianButtonPx } : {}),
    ...(headingToBodyRatio !== undefined ? { headingToBodyRatio } : {}),
    fontCharacteristics,
    hierarchyAssessment,
  };
}

function extractComponentTokens(
  elements: EvidenceElement[],
  document?: EditorDocument,
  canvasSize?: { width: number; height: number },
): VisualProfileComponentTokens {
  const roles = document?.reconstruction?.elementRoles ?? {};
  const sourceTags = document?.reconstruction?.sourceTags ?? {};
  const borderColors = document?.reconstruction?.borderColors ?? {};

  const buttons = elements.filter((el) => el.kind === "button");
  const cards = elements.filter((el) => {
    const role = (roles[el.id] ?? "").toLowerCase();
    return (
      el.kind === "container" &&
      (role.includes("card") ||
        (el.width >= 160 && el.width <= 640 && el.height >= 100 && el.height <= 560))
    );
  });
  const inputs = elements.filter((el) => el.kind === "input");
  const navs = elements.filter((el) => {
    const tag = (sourceTags[el.id] ?? "").toLowerCase();
    const role = (roles[el.id] ?? "").toLowerCase();
    return el.kind === "nav" || tag === "nav" || role.includes("nav") || role.includes("header");
  });
  const images = elements.filter((el) => el.kind === "image");
  const illustrations = elements.filter((el) => {
    const tag = (sourceTags[el.id] ?? "").toLowerCase();
    const role = (roles[el.id] ?? "").toLowerCase();
    const txt = (el.text ?? el.name).toLowerCase();
    return tag === "svg" || role.includes("illustration") || txt.includes("illustration");
  });

  const ctaLabels = Array.from(
    new Set(
      buttons
        .filter((b) => b.hasExactText && b.text && b.text.trim().length > 0)
        .map((b) => b.text!.trim().slice(0, 48)),
    ),
  ).slice(0, 10);

  const borderedCount = elements.filter((el) => Boolean(normalizeHexUpper(borderColors[el.id]))).length;
  const borderUsage: VisualProfileComponentTokens["borderUsage"] =
    borderedCount === 0 ? "none" : borderedCount <= 3 ? "subtle" : "heavy";

  const paddings = elements
    .map((el) => el.padding)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p));
  const medPad = median(paddings);
  const spacingDensity: VisualProfileComponentTokens["spacingDensity"] =
    medPad === undefined
      ? "balanced"
      : medPad <= 10
        ? "compact"
        : medPad >= 20
          ? "spacious"
          : "balanced";

  const canvasArea = Math.max(1, (canvasSize?.width ?? 1440) * (canvasSize?.height ?? 900));
  const elementDensityScore = elements.length;
  const coveredRatio =
    elements
      .filter((el) => el.kind !== "container")
      .reduce((sum, el) => sum + el.width * el.height, 0) / canvasArea;
  const layoutDensity: VisualProfileComponentTokens["layoutDensity"] =
    elementDensityScore >= 28 || coveredRatio >= 0.55
      ? "dense"
      : elementDensityScore <= 8 && coveredRatio <= 0.25
        ? "open"
        : "balanced";

  const saturatedButtons = buttons.filter(
    (b) => b.backgroundColor && computeColorMetrics(b.backgroundColor).saturation >= 0.22,
  );
  const ctaProminence: VisualProfileComponentTokens["ctaProminence"] =
    buttons.length === 0
      ? "none"
      : saturatedButtons.length >= 3
        ? "competing"
        : saturatedButtons.length >= 1
          ? "distinct"
          : "subdued";

  const navigationStyle: VisualProfileComponentTokens["navigationStyle"] =
    navs.length === 0
      ? "absent"
      : navs.length >= 3
        ? "dense-bar"
        : "clean-topbar";

  return {
    buttonCount: buttons.length,
    cardCount: cards.length,
    inputCount: inputs.length,
    navCount: navs.length,
    imageCount: images.length,
    illustrationCount: illustrations.length,
    buttonHeights: uniqueRounded(buttons.map((b) => b.height)).slice(0, 8),
    buttonRadii: uniqueRounded(buttons.map((b) => b.borderRadius)).slice(0, 6),
    buttonPaddings: uniqueRounded(buttons.map((b) => b.padding)).slice(0, 6),
    cardRadii: uniqueRounded(cards.map((c) => c.borderRadius)).slice(0, 6),
    cardPaddings: uniqueRounded(cards.map((c) => c.padding)).slice(0, 6),
    inputHeights: uniqueRounded(inputs.map((i) => i.height)).slice(0, 6),
    inputRadii: uniqueRounded(inputs.map((i) => i.borderRadius)).slice(0, 6),
    ctaLabels,
    borderUsage,
    spacingDensity,
    layoutDensity,
    ctaProminence,
    navigationStyle,
  };
}

function detectBrandLogoCandidate(
  snapshot: AuditEvidenceSnapshot,
  document?: EditorDocument,
): VisualProfileBrandCandidate | undefined {
  const roles = document?.reconstruction?.elementRoles ?? {};
  const sourceTags = document?.reconstruction?.sourceTags ?? {};
  const headerMaxY = snapshot.height * 0.16;

  for (const el of snapshot.elements) {
    if (el.y > headerMaxY || el.width > snapshot.width * 0.38) continue;

    const role = (roles[el.id] ?? "").toLowerCase();
    const tag = (sourceTags[el.id] ?? "").toLowerCase();
    const labelText = `${el.name} ${el.text ?? ""}`.toLowerCase();

    const explicitLogo =
      /\b(logo|brand|wordmark|logotype|brandmark)\b/i.test(role) ||
      /\b(logo|brand|wordmark|logotype)\b/i.test(labelText);

    const headerImageMark =
      el.kind === "image" &&
      el.x <= snapshot.width * 0.35 &&
      el.width >= 20 &&
      el.width <= 280 &&
      el.height >= 16 &&
      el.height <= 96;

    const headerBrandText =
      (el.kind === "text" || el.kind === "nav") &&
      tag === "a" &&
      el.x <= snapshot.width * 0.25 &&
      el.y <= snapshot.height * 0.1 &&
      el.hasExactText;

    if (!explicitLogo && !headerImageMark && !headerBrandText) continue;

    const bgHex = normalizeHexUpper(el.effectiveBackgroundColor ?? snapshot.backgroundColor);
    const fgHex = normalizeHexUpper(el.color);
    const contrast =
      fgHex && bgHex ? computeWcagContrastRatio(fgHex, bgHex) : undefined;

    return {
      elementId: el.id,
      name: el.hasExactText && el.text ? el.text.trim().slice(0, 64) : el.name,
      region: describeVerticalRegion(el, snapshot.width, snapshot.height),
      x: Math.round(el.x),
      y: Math.round(el.y),
      width: Math.round(el.width),
      height: Math.round(el.height),
      widthPercentOfCanvas: Number(((el.width / Math.max(1, snapshot.width)) * 100).toFixed(1)),
      ...(bgHex ? { effectiveBackgroundHex: bgHex } : {}),
      ...(fgHex ? { foregroundHex: fgHex } : {}),
      ...(contrast !== undefined ? { measuredContrastRatio: contrast } : {}),
      detectionBasis: explicitLogo
        ? "explicit-logo-role"
        : headerImageMark
          ? "header-image-mark"
          : "header-nav-brand",
    };
  }

  return undefined;
}

function extractContextSignals(
  elements: EvidenceElement[],
  components: VisualProfileComponentTokens,
  colorProfile: VisualProfileColorSummary,
  document?: EditorDocument,
  explicitPageTitle?: string,
): VisualProfileContextSignals {
  const roles = document?.reconstruction?.elementRoles ?? {};
  const sourceTags = document?.reconstruction?.sourceTags ?? {};

  const pageTitle = explicitPageTitle?.trim() || document?.reconstruction?.pageTitle?.trim() || undefined;
  const recognizedTexts = elements.filter((el) => el.hasExactText && el.text && el.text.trim().length > 0);

  const headings = Array.from(
    new Set(
      recognizedTexts
        .filter((el) => {
          const tag = (sourceTags[el.id] ?? "").toLowerCase();
          const role = (roles[el.id] ?? "").toLowerCase();
          return (
            /^h[1-3]$/.test(tag) ||
            role.includes("heading") ||
            role.includes("hero") ||
            (typeof el.fontSize === "number" && el.fontSize >= 22)
          );
        })
        .map((el) => el.text!.trim().slice(0, 120)),
    ),
  ).slice(0, 8);

  const ctaLabels = Array.from(
    new Set(
      recognizedTexts
        .filter((el) => el.kind === "button")
        .map((el) => el.text!.trim().slice(0, 48)),
    ),
  ).slice(0, 8);

  const combinedCorpus = [
    pageTitle ?? "",
    ...recognizedTexts.map((el) => el.text ?? ""),
  ]
    .join(" ")
    .toLowerCase();

  const keywordMatches: Partial<Record<VisualStyleArchetype, string[]>> = {};
  for (const [archetype, words] of Object.entries(ARCHETYPE_KEYWORD_SIGNALS) as Array<
    [VisualStyleArchetype, readonly string[]]
  >) {
    const matched = words.filter((word) => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(combinedCorpus);
    });
    if (matched.length > 0) {
      keywordMatches[archetype] = matched.slice(0, 8);
    }
  }

  // Strictly avoid inferring industry or page type when evidence is insufficient
  const hasSufficientContext = recognizedTexts.length >= 2 || Boolean(pageTitle) || elements.length >= 4;
  const industrySignals: string[] = [];
  if (hasSufficientContext) {
    for (const [arch, matchedWords] of Object.entries(keywordMatches)) {
      if (matchedWords && matchedWords.length > 0) {
        industrySignals.push(`${arch}: ${matchedWords.slice(0, 3).join(", ")}`);
      }
    }
  }

  let pageType: DetectedPageType = "unknown";
  if (hasSufficientContext) {
    if ((keywordMatches.ecommerce?.length ?? 0) >= 1) {
      pageType = "storefront";
    } else if (components.inputCount >= 2 && components.cardCount >= 1) {
      pageType = components.navCount > 0 ? "saas-dashboard" : "form-app";
    } else if ((keywordMatches["creative-portfolio"]?.length ?? 0) >= 1) {
      pageType = "portfolio";
    } else if ((keywordMatches.editorial?.length ?? 0) >= 1 || (recognizedTexts.length >= 6 && components.buttonCount <= 1)) {
      pageType = "article-editorial";
    } else if (headings.length >= 1 && components.buttonCount >= 1) {
      pageType = "landing-page";
    }
  }

  let contentTone: PageContentTone = "neutral";
  if (hasSufficientContext) {
    if ((keywordMatches["organic-natural"]?.length ?? 0) >= 1) contentTone = "calm";
    else if ((keywordMatches["healthcare-trust"]?.length ?? 0) >= 1) contentTone = "clinical";
    else if ((keywordMatches["modern-saas"]?.length ?? 0) >= 1 || (keywordMatches["corporate-financial"]?.length ?? 0) >= 1) contentTone = "technical";
    else if ((keywordMatches.luxury?.length ?? 0) >= 1 || (keywordMatches.premium?.length ?? 0) >= 1) contentTone = "aspirational";
    else if ((keywordMatches.editorial?.length ?? 0) >= 1) contentTone = "editorial";
    else if ((keywordMatches.playful?.length ?? 0) >= 1) contentTone = "playful";
    else if ((keywordMatches.ecommerce?.length ?? 0) >= 1) contentTone = "commercial";
    else if (colorProfile.backgroundStyle === "dark") contentTone = "aspirational";
  }

  const visualComplexity: VisualProfileContextSignals["visualComplexity"] =
    elements.length >= 25 || (colorProfile.saturationLevel === "high" && components.buttonCount >= 4)
      ? "high"
      : elements.length >= 8 || components.cardCount >= 2
        ? "moderate"
        : "low";

  return {
    ...(pageTitle ? { pageTitle } : {}),
    headings,
    ctaLabels,
    recognizedTextCount: recognizedTexts.length,
    keywordMatches,
    contentTone,
    pageType,
    industrySignals: industrySignals.slice(0, 4),
    visualComplexity,
  };
}

export function extractVisualProfileSnapshot(params: {
  snapshot?: AuditEvidenceSnapshot;
  document?: EditorDocument;
  pageTitle?: string;
  source?: "figma" | "website" | "screenshot";
}): VisualProfileSnapshot {
  const snapshot: AuditEvidenceSnapshot =
    params.snapshot ??
    (params.document
      ? buildEvidenceSnapshotFromEditorDocument(params.document)
      : {
          source: params.source ?? "screenshot",
          width: 1280,
          height: 800,
          backgroundColor: "#FFFFFF",
          elements: [],
          colorDistribution: [],
          ocrAvailable: false,
        });

  const derivedDocSource =
    params.document?.source === "figma" || params.document?.reconstruction?.source === "figma"
      ? "figma"
      : params.document?.source === "website-dom" ||
          params.document?.reconstruction?.source === "website-dom"
        ? "website"
        : undefined;
  const resolvedSource = params.source ?? derivedDocSource ?? snapshot.source;
  const canvasBackgroundHex = normalizeHexUpper(snapshot.backgroundColor) ?? "#FFFFFF";
  const colorRoles = extractColorRoles(snapshot, canvasBackgroundHex);
  const colorProfile = buildColorProfileSummary(snapshot, canvasBackgroundHex, colorRoles);
  const typography = extractTypographySummary(snapshot.elements, params.document);
  const components = extractComponentTokens(snapshot.elements, params.document, {
    width: snapshot.width,
    height: snapshot.height,
  });
  const brandLogoCandidate = detectBrandLogoCandidate(snapshot, params.document);
  const contextSignals = extractContextSignals(
    snapshot.elements,
    components,
    colorProfile,
    params.document,
    params.pageTitle,
  );

  const regions = Array.from(
    new Set(
      snapshot.elements.map((el) =>
        describeVerticalRegion(el, snapshot.width, snapshot.height),
      ),
    ),
  ).slice(0, 10);

  const evidenceLimitations: string[] = [];
  if (snapshot.elements.length === 0) {
    evidenceLimitations.push("No structured UI elements were extracted from this input.");
  }
  if (colorRoles.dominantColors.length === 0) {
    evidenceLimitations.push("Dominant color coverage distribution was not measurable.");
  }
  if (typography.measuredFontSizeCount === 0) {
    evidenceLimitations.push("No exact font sizes were measurable on text or button elements.");
  }
  if (snapshot.ocrAvailable === false && contextSignals.recognizedTextCount === 0 && !contextSignals.pageTitle) {
    evidenceLimitations.push("Text/OCR content is unavailable, limiting contextual style signals.");
  }
  if (!brandLogoCandidate) {
    evidenceLimitations.push("No deterministic brand/logo element was detected in the header region.");
  }

  let confidence = 0.2;
  if (snapshot.elements.length >= 3) confidence += 0.25;
  if (colorRoles.dominantColors.length >= 2) confidence += 0.15;
  if (typography.measuredFontSizeCount >= 2) confidence += 0.15;
  if (contextSignals.recognizedTextCount >= 2 || Boolean(contextSignals.pageTitle)) confidence += 0.15;
  if (resolvedSource === "figma" || resolvedSource === "website") confidence += 0.1;
  if (snapshot.elements.length === 0) confidence = Math.min(confidence, 0.25);

  return {
    source: resolvedSource,
    width: Math.max(1, Math.round(snapshot.width)),
    height: Math.max(1, Math.round(snapshot.height)),
    elementCount: snapshot.elements.length,
    canvasBackgroundHex,
    ...(colorRoles.surfaceColorHex ? { surfaceColorHex: colorRoles.surfaceColorHex } : {}),
    ...(colorRoles.primaryTextColorHex ? { primaryTextColorHex: colorRoles.primaryTextColorHex } : {}),
    ...(colorRoles.accentColorHex ? { accentColorHex: colorRoles.accentColorHex } : {}),
    dominantColors: colorRoles.dominantColors,
    colorProfile,
    typography,
    components,
    regions,
    ...(brandLogoCandidate ? { brandLogoCandidate } : {}),
    contextSignals,
    ocrAvailable: Boolean(snapshot.ocrAvailable),
    confidence: Number(Math.min(0.95, Math.max(0.15, confidence)).toFixed(2)),
    evidenceLimitations,
  };
}
