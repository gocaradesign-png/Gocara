import type { EditableElement, EditorDocument } from "../domain/editor.ts";

export type AttentionLevel = "critical" | "high" | "moderate" | "low" | "cold";

export interface AttentionZone {
  elementId: string;
  elementType: string;
  bounds: { x: number; y: number; width: number; height: number };
  center: { x: number; y: number };
  score: number; // Normalized 0.0 - 1.0 (saliency / fixations)
  level: AttentionLevel;
  intensityColor: string;
  glowGradient: string;
  focusRank: number;
  saliencyFactors: {
    ctaProminence: number;
    contrastWeight: number;
    typographyHierarchy: number;
    spatialPriority: number;
  };
  explanation: string;
}

export interface AttentionSimulationSummary {
  highFocusZonesCount: number;
  frictionZonesCount: number;
  overallClarityScore: number; // 0 - 100
  dominantFocalElementId: string | null;
  dominantFocalType: string | null;
  scanpathFlow: string; // e.g. "Header Title -> Primary Action CTA -> Content Card"
}

export interface AttentionSimulationResult {
  documentId: string;
  canvasWidth: number;
  canvasHeight: number;
  totalElements: number;
  averageAttentionScore: number;
  zones: AttentionZone[];
  summary: AttentionSimulationSummary;
}

const ATTENTION_COLORS: Record<AttentionLevel, { color: string; rgb: string; alpha: number }> = {
  critical: { color: "#ef4444", rgb: "239, 68, 68", alpha: 0.65 }, // Warm red (dominant fixations)
  high: { color: "#f97316", rgb: "249, 115, 22", alpha: 0.5 },     // Warm amber/orange
  moderate: { color: "#eab308", rgb: "234, 179, 8", alpha: 0.35 },  // Warm yellow
  low: { color: "#14b8a6", rgb: "20, 184, 166", alpha: 0.25 },     // Cool teal
  cold: { color: "#3b82f6", rgb: "59, 130, 246", alpha: 0.15 },     // Cold blue
};

function calculateCtaProminence(element: EditableElement): number {
  if (element.type === "button") return 0.95;
  if (element.type === "input") return 0.70;
  if (element.type === "image") return 0.75;
  if (element.type === "text") {
    const fontSize = element.fontSize ?? 14;
    const fontWeight = element.fontWeight ?? 400;
    let weight = 0.3;
    if (fontSize >= 28) weight = 0.85;
    else if (fontSize >= 20) weight = 0.70;
    else if (fontSize >= 16) weight = 0.50;

    if (fontWeight >= 700) weight += 0.1;
    else if (fontWeight >= 600) weight += 0.05;
    return Math.min(1.0, weight);
  }
  return 0.25;
}

function calculateContrastWeight(element: EditableElement, docBg: string): number {
  const bg = (element.backgroundColor || "").toLowerCase().trim();
  const color = (element.color || "").toLowerCase().trim();

  // If button or container has a vibrant / solid background different from docBg
  if (bg && bg !== "transparent" && bg !== docBg.toLowerCase()) {
    // Saturated or dark backgrounds against light canvas
    if (bg.startsWith("#")) {
      return 0.85;
    }
    return 0.7;
  }

  // Strong typography color contrast
  if (color && color !== "transparent") {
    if (color === "#ffffff" || color === "#000000" || color.startsWith("#1") || color.startsWith("#2")) {
      return 0.75;
    }
  }

  return 0.35;
}

function calculateSpatialPriority(element: EditableElement, canvasWidth: number, canvasHeight: number): number {
  const safeW = canvasWidth > 0 ? canvasWidth : 1280;
  const safeH = canvasHeight > 0 ? canvasHeight : 800;

  const relX = Math.min(1.0, Math.max(0.0, element.x / safeW));
  const relY = Math.min(1.0, Math.max(0.0, element.y / safeH));

  // Visual scanning gravity (F-pattern): Top 35% gets highest attention
  let verticalScore = 0.4;
  if (relY < 0.2) verticalScore = 0.95;
  else if (relY < 0.4) verticalScore = 0.80;
  else if (relY < 0.65) verticalScore = 0.60;

  // Left to center horizontal preference
  let horizontalScore = 0.5;
  if (relX < 0.3) horizontalScore = 0.85;
  else if (relX < 0.65) horizontalScore = 0.75;

  return 0.6 * verticalScore + 0.4 * horizontalScore;
}

function calculateTypographyHierarchy(element: EditableElement): number {
  if (element.type !== "text") {
    return element.type === "button" ? 0.8 : 0.3;
  }
  const fontSize = element.fontSize ?? 14;
  const fontWeight = element.fontWeight ?? 400;

  if (fontSize >= 24 && fontWeight >= 600) return 0.95; // Primary Heading
  if (fontSize >= 18) return 0.75; // Secondary Heading / Subtitle
  if (fontSize >= 14 && fontWeight >= 600) return 0.60; // Emphasized body / label
  return 0.35; // Standard body
}

/**
 * Runs a deterministic synthetic user attention and visual saliency simulation
 * on an EditorDocument.
 */
export function simulateAttentionHeatmap(document: EditorDocument): AttentionSimulationResult {
  if (!document || !Array.isArray(document.elements)) {
    throw new Error("A valid EditorDocument is required for synthetic attention simulation.");
  }

  const canvasWidth = document.width > 0 ? document.width : 1280;
  const canvasHeight = document.height > 0 ? document.height : 800;
  const docBg = document.backgroundColor || "#ffffff";

  const rawZones: Omit<AttentionZone, "focusRank">[] = [];

  for (const element of document.elements) {
    // Skip invisible or zero-dimension root wrappers if full screen canvas
    if (element.id === "figma-root-frame" && element.width >= canvasWidth && element.height >= canvasHeight) {
      continue;
    }

    const ctaProminence = calculateCtaProminence(element);
    const contrastWeight = calculateContrastWeight(element, docBg);
    const spatialPriority = calculateSpatialPriority(element, canvasWidth, canvasHeight);
    const typographyHierarchy = calculateTypographyHierarchy(element);

    // Multi-factor visual saliency equation
    const rawScore = (
      ctaProminence * 0.35 +
      contrastWeight * 0.25 +
      spatialPriority * 0.25 +
      typographyHierarchy * 0.15
    );

    const score = Math.round(Math.min(1.0, Math.max(0.05, rawScore)) * 100) / 100;

    let level: AttentionLevel = "cold";
    if (score >= 0.75) level = "critical";
    else if (score >= 0.55) level = "high";
    else if (score >= 0.35) level = "moderate";
    else if (score >= 0.20) level = "low";

    const colorConfig = ATTENTION_COLORS[level];
    const centerX = Math.round(element.x + element.width / 2);
    const centerY = Math.round(element.y + element.height / 2);

    let explanation = `Standard ${element.type} focal area`;
    if (element.type === "button") {
      explanation = `Interactive CTA button with strong action prominence (${Math.round(score * 100)}% saliency)`;
    } else if (element.type === "text" && (element.fontSize ?? 14) >= 20) {
      explanation = `Key headline drawing initial user scanning gaze (${Math.round(score * 100)}% saliency)`;
    } else if (level === "critical") {
      explanation = `Dominant visual focal point (${Math.round(score * 100)}% saliency)`;
    }

    rawZones.push({
      elementId: element.id,
      elementType: element.type,
      bounds: {
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      },
      center: { x: centerX, y: centerY },
      score,
      level,
      intensityColor: `rgba(${colorConfig.rgb}, ${colorConfig.alpha})`,
      glowGradient: `radial-gradient(circle at center, rgba(${colorConfig.rgb}, ${colorConfig.alpha}) 0%, rgba(${colorConfig.rgb}, 0.1) 60%, rgba(255, 255, 255, 0) 100%)`,
      saliencyFactors: {
        ctaProminence: Math.round(ctaProminence * 100) / 100,
        contrastWeight: Math.round(contrastWeight * 100) / 100,
        typographyHierarchy: Math.round(typographyHierarchy * 100) / 100,
        spatialPriority: Math.round(spatialPriority * 100) / 100,
      },
      explanation,
    });
  }

  // Sort zones descending by score to assign focus rank
  rawZones.sort((a, b) => b.score - a.score);

  const zones: AttentionZone[] = rawZones.map((zone, index) => ({
    ...zone,
    focusRank: index + 1,
  }));

  const totalScore = zones.reduce((sum, z) => sum + z.score, 0);
  const averageAttentionScore = zones.length > 0
    ? Math.round((totalScore / zones.length) * 100) / 100
    : 0;

  const highFocusZones = zones.filter((z) => z.level === "critical" || z.level === "high");

  // Friction detection: Buttons with low visual focus, or headlines with poor salience
  const frictionZones = zones.filter(
    (z) => (z.elementType === "button" && z.score < 0.5) ||
           (z.elementType === "text" && z.saliencyFactors.typographyHierarchy >= 0.75 && z.score < 0.5),
  );

  // Clarity score: Good visual hierarchy has 1-3 high focus zones, minimal friction
  let clarityScore = 80;
  if (highFocusZones.length >= 1 && highFocusZones.length <= 3) {
    clarityScore += 12;
  } else if (highFocusZones.length > 5) {
    clarityScore -= 15; // Visual competition / clutter
  }
  if (frictionZones.length > 0) {
    clarityScore -= frictionZones.length * 8;
  }
  clarityScore = Math.min(100, Math.max(30, clarityScore));

  const dominant = zones[0] || null;
  const topThree = zones.slice(0, 3).map((z) => {
    return z.elementType === "button" ? "Call to Action" : z.elementType === "text" ? "Headline" : z.elementType;
  });

  return {
    documentId: document.id,
    canvasWidth,
    canvasHeight,
    totalElements: zones.length,
    averageAttentionScore,
    zones,
    summary: {
      highFocusZonesCount: highFocusZones.length,
      frictionZonesCount: frictionZones.length,
      overallClarityScore: clarityScore,
      dominantFocalElementId: dominant ? dominant.elementId : null,
      dominantFocalType: dominant ? dominant.elementType : null,
      scanpathFlow: topThree.length > 0 ? topThree.join(" ➔ ") : "Linear flow",
    },
  };
}
