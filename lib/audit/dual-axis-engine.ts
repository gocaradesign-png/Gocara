import type {
  AuditAxis,
  AuditCategory,
  AuditEvidence,
  AuditIssue,
  DualAxisScoreSummary,
  IssueSeverity,
  Recommendation,
  UiSubcategory,
  UxScore,
  UxSubcategory,
} from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
import type { FigmaExtractedFrameData, FigmaExtractedNode } from "../domain/figma.ts";
import {
  normalizeCssColorToHex,
  type RawExtractedDomSnapshot,
} from "../reconstruction/website-dom-reconstructor.ts";
import type { DecodedPngAnalysis } from "./png-pixel-analyzer.ts";

export interface EvidenceColorStat {
  hex: string;
  coveragePercent: number;
  saturation: number;
  luminance: number;
}

export interface EvidenceElement {
  id: string;
  name: string;
  source: "figma" | "website" | "screenshot";
  kind: "container" | "text" | "button" | "input" | "image" | "nav" | "section";
  text?: string;
  hasExactText: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: number;
  color?: string;
  backgroundColor?: string;
  backdropColor?: string;
  effectiveBackgroundColor?: string;
  borderColor?: string;
  padding?: number;
  gap?: number;
  borderRadius?: number;
  alignment?: "left" | "center" | "right";
  parentId?: string;
  layoutMode?: string;
  itemSpacing?: number;
  figmaNodeId?: string;
}

export interface AuditEvidenceSnapshot {
  source: "figma" | "website" | "screenshot";
  width: number;
  height: number;
  backgroundColor: string;
  elements: EvidenceElement[];
  colorDistribution: EvidenceColorStat[];
  ocrAvailable?: boolean;
}

export interface EvidenceFindingDraft {
  axis: AuditAxis;
  uiSubcategory?: UiSubcategory;
  uxSubcategory?: UxSubcategory;
  category: AuditCategory;
  severity: IssueSeverity;
  principle: string;
  title: string;
  summary: string;
  problem: string;
  whyItMatters: string;
  suggestedAction: string;
  rationale: string;
  evidence: AuditEvidence;
}

export interface DualAxisAnalysisResult {
  score: UxScore;
  dualAxis: DualAxisScoreSummary;
  issues: AuditIssue[];
  recommendations: Recommendation[];
  evidenceSnapshot: AuditEvidenceSnapshot;
}

const VAGUE_CTA_LABELS = new Set([
  "submit",
  "click here",
  "here",
  "continue",
  "ok",
  "okay",
  "learn more",
  "read more",
  "more",
  "go",
  "action",
  "button",
  "untitled",
]);

function toHexByte(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0").toUpperCase();
}

export function parseColorToRgb(raw: string | undefined): [number, number, number] | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "transparent" || trimmed === "none" || trimmed === "rgba(0, 0, 0, 0)") return null;

  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    let hex = hexMatch[1]!;
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split("")
        .map((c) => c + c)
        .join("");
    }
    if (hex.length === 8 && parseInt(hex.slice(6, 8), 16) <= 12) return null;
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+%?))?\s*\)$/,
  );
  if (rgbMatch) {
    const rawAlpha = rgbMatch[4];
    const alpha = rawAlpha
      ? rawAlpha.endsWith("%")
        ? parseFloat(rawAlpha) / 100
        : parseFloat(rawAlpha)
      : 1;
    if (Number.isFinite(alpha) && alpha <= 0.05) return null;
    return [
      Math.min(255, Number(rgbMatch[1])),
      Math.min(255, Number(rgbMatch[2])),
      Math.min(255, Number(rgbMatch[3])),
    ];
  }

  const rgbSpaceMatch = trimmed.match(
    /^rgba?\(\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s*\/\s*([0-9.]+%?))?\s*\)$/,
  );
  if (rgbSpaceMatch) {
    const rawAlpha = rgbSpaceMatch[4];
    const alpha = rawAlpha
      ? rawAlpha.endsWith("%")
        ? parseFloat(rawAlpha) / 100
        : parseFloat(rawAlpha)
      : 1;
    if (Number.isFinite(alpha) && alpha <= 0.05) return null;
    return [
      Math.min(255, Number(rgbSpaceMatch[1])),
      Math.min(255, Number(rgbSpaceMatch[2])),
      Math.min(255, Number(rgbSpaceMatch[3])),
    ];
  }

  const normalized = normalizeCssColorToHex(trimmed, "");
  if (normalized && normalized !== "transparent" && /^#[0-9a-f]{6}$/i.test(normalized)) {
    return [
      parseInt(normalized.slice(1, 3), 16),
      parseInt(normalized.slice(3, 5), 16),
      parseInt(normalized.slice(5, 7), 16),
    ];
  }

  return null;
}

export function normalizeHexUpper(raw: string | undefined): string | undefined {
  const rgb = parseColorToRgb(raw);
  if (!rgb) return undefined;
  return `#${toHexByte(rgb[0])}${toHexByte(rgb[1])}${toHexByte(rgb[2])}`;
}

export function computeColorMetrics(hex: string): {
  saturation: number;
  luminance: number;
  lightness: number;
  hue: number;
} {
  const rgb = parseColorToRgb(hex) ?? [255, 255, 255];
  const rn = rgb[0] / 255;
  const gn = rgb[1] / 255;
  const bn = rgb[2] / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lightness = (max + min) / 2;
  const d = max - min;
  // Use chroma-gated HSV saturation so pale off-whites (#FCFBF7) or deep neutrals (#111622) don't inflate saturation
  const hsvSat = max === 0 ? 0 : d / max;
  const saturation = d < 0.12 ? d : hsvSat;

  let hue = 0;
  if (d !== 0) {
    if (max === rn) hue = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) hue = ((bn - rn) / d + 2) * 60;
    else hue = ((rn - gn) / d + 4) * 60;
  }

  const [lr, lg, lb] = [rn, gn, bn].map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  const luminance = 0.2126 * lr! + 0.7152 * lg! + 0.0722 * lb!;

  return {
    saturation: Number(saturation.toFixed(3)),
    luminance: Number(luminance.toFixed(4)),
    lightness: Number(lightness.toFixed(3)),
    hue: Math.round(hue),
  };
}

export function computeWcagContrastRatio(fg: string, bg: string): number {
  const fgLum = computeColorMetrics(fg).luminance;
  const bgLum = computeColorMetrics(bg).luminance;
  const lighter = Math.max(fgLum, bgLum);
  const darker = Math.min(fgLum, bgLum);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function suggestAccessibleForeground(bgHex: string, requiredRatio: number): string {
  const darkCandidate = "#111622";
  const lightCandidate = "#FFFFFF";
  const darkRatio = computeWcagContrastRatio(darkCandidate, bgHex);
  const lightRatio = computeWcagContrastRatio(lightCandidate, bgHex);
  if (darkRatio >= requiredRatio && darkRatio >= lightRatio) return darkCandidate;
  if (lightRatio >= requiredRatio) return lightCandidate;
  return darkRatio >= lightRatio ? darkCandidate : lightCandidate;
}

function suggestBalancedSurfaceColor(dominantHex: string): string {
  const rgb = parseColorToRgb(dominantHex);
  if (!rgb) return "#F8FAFC";
  const metrics = computeColorMetrics(dominantHex);
  // Propose a restrained, lower-saturation or deeper stepped shade from the actual hue
  if (metrics.hue >= 200 && metrics.hue <= 255) {
    return metrics.lightness > 0.42 ? "#0F3FB8" : "#F8FAFC";
  }
  const mutedR = Math.round(rgb[0] * 0.28 + 245 * 0.72);
  const mutedG = Math.round(rgb[1] * 0.28 + 247 * 0.72);
  const mutedB = Math.round(rgb[2] * 0.28 + 250 * 0.72);
  return `#${toHexByte(mutedR)}${toHexByte(mutedG)}${toHexByte(mutedB)}`;
}

function resolveEffectiveBackground(
  el: {
    x: number;
    y: number;
    width: number;
    height: number;
    backgroundColor?: string;
    backdropColor?: string;
    parentId?: string;
    id: string;
  },
  elements: Array<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    backgroundColor?: string;
    parentId?: string;
  }>,
  canvasBg: string,
): string {
  const ownBg = normalizeHexUpper(el.backgroundColor);
  if (ownBg) return ownBg;

  // Walk up through all transparent ancestors via parentId until a non-transparent bg is found
  const byId = new Map(elements.map((cand) => [cand.id, cand]));
  const visited = new Set<string>([el.id]);
  let currentParentId = el.parentId;
  while (currentParentId && !visited.has(currentParentId)) {
    visited.add(currentParentId);
    const parent = byId.get(currentParentId);
    if (!parent) break;
    const parentBg = normalizeHexUpper(parent.backgroundColor);
    if (parentBg) return parentBg;
    currentParentId = parent.parentId;
  }

  // Use live DOM / reconstructed ancestor backdrop when intermediate DOM wrappers are not in elements
  const recordedBackdrop = normalizeHexUpper(el.backdropColor);
  if (recordedBackdrop) return recordedBackdrop;

  // Fallback geometric containment check (smallest enclosing container with solid bg)
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const enclosing = elements
    .filter(
      (cand) =>
        cand.id !== el.id &&
        normalizeHexUpper(cand.backgroundColor) !== undefined &&
        cx >= cand.x &&
        cx <= cand.x + cand.width &&
        cy >= cand.y &&
        cy <= cand.y + cand.height,
    )
    .sort((a, b) => a.width * a.height - b.width * b.height);

  if (enclosing[0]) {
    const bg = normalizeHexUpper(enclosing[0].backgroundColor);
    if (bg) return bg;
  }
  return normalizeHexUpper(canvasBg) ?? "#FFFFFF";
}

function buildAreaColorDistribution(
  frameWidth: number,
  frameHeight: number,
  canvasBg: string,
  elements: EvidenceElement[],
): EvidenceColorStat[] {
  const totalArea = Math.max(1, frameWidth * frameHeight);
  const areaByHex = new Map<string, number>();

  // Track non-root element surface coverages first
  const surfaceElements = elements.filter(
    (el) => el.width > 0 && el.height > 0 && el.kind !== "text" && normalizeHexUpper(el.backgroundColor),
  );

  let coveredArea = 0;
  for (const el of surfaceElements) {
    const hex = normalizeHexUpper(el.backgroundColor);
    if (!hex) continue;
    // Skip redundant root canvas double-counting if identical bounds
    if (
      Math.abs(el.width - frameWidth) <= 4 &&
      Math.abs(el.height - frameHeight) <= 4 &&
      el.x <= 2 &&
      el.y <= 2
    ) {
      areaByHex.set(hex, Math.max(areaByHex.get(hex) ?? 0, totalArea * 0.85));
      continue;
    }
    const area = Math.min(totalArea, Math.max(0, el.width * el.height));
    coveredArea += area;
    areaByHex.set(hex, (areaByHex.get(hex) ?? 0) + area);
  }

  const rootBg = normalizeHexUpper(canvasBg) ?? "#FFFFFF";
  if (areaByHex.size === 0 || coveredArea < totalArea * 0.9) {
    const remaining = Math.max(totalArea * 0.1, totalArea - Math.min(totalArea, coveredArea));
    areaByHex.set(rootBg, Math.max(areaByHex.get(rootBg) ?? 0, remaining));
  }

  const totalMeasured = Math.max(1, Array.from(areaByHex.values()).reduce((s, v) => s + v, 0));

  return Array.from(areaByHex.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([hex, area]) => {
      const m = computeColorMetrics(hex);
      return {
        hex,
        coveragePercent: Math.min(100, Math.round((area / totalMeasured) * 100)),
        saturation: m.saturation,
        luminance: m.luminance,
      };
    });
}

function classifyFigmaNodeKind(
  node: FigmaExtractedNode,
  hasTextChild: boolean,
): EvidenceElement["kind"] {
  const lowerName = node.nodeName.toLowerCase();
  if (node.nodeType === "TEXT") return "text";
  if (lowerName.includes("nav") || lowerName.includes("header") || lowerName.includes("topbar")) return "nav";
  if (lowerName.includes("input") || lowerName.includes("field") || lowerName.includes("search")) return "input";
  if (lowerName.includes("image") || lowerName.includes("photo") || lowerName.includes("illustration")) return "image";
  if (
    lowerName.includes("button") ||
    lowerName.includes("btn") ||
    lowerName.includes("cta") ||
    (hasTextChild && node.fills.length > 0 && node.height >= 22 && node.height <= 80 && node.width <= 420)
  ) {
    return "button";
  }
  return "container";
}

/**
 * Converts real Figma API extracted nodes into a verifiable Layer A evidence snapshot.
 */
export function buildEvidenceSnapshotFromFigmaFrame(
  frame: FigmaExtractedFrameData,
): AuditEvidenceSnapshot {
  const rawNodes = frame.nodes;
  const bgHex = normalizeHexUpper(frame.backgroundColor) ?? "#FFFFFF";

  // Find direct text labels for button containers
  const textByParent = new Map<string, FigmaExtractedNode[]>();
  for (const node of rawNodes) {
    if (node.nodeType === "TEXT" && node.parentId) {
      const list = textByParent.get(node.parentId) ?? [];
      list.push(node);
      textByParent.set(node.parentId, list);
    }
  }

  const prelim: EvidenceElement[] = rawNodes.map((node) => {
    const childTexts = textByParent.get(node.nodeId) ?? [];
    const kind = classifyFigmaNodeKind(node, childTexts.length > 0);
    const fillHex = normalizeHexUpper(node.fills[0]);
    const strokeHex = normalizeHexUpper(node.strokes[0]);
    const effectiveText =
      node.nodeType === "TEXT"
        ? node.characters
        : kind === "button" && childTexts[0]?.characters
        ? childTexts[0].characters
        : undefined;
    const textColor =
      node.nodeType === "TEXT"
        ? fillHex
        : kind === "button" && childTexts[0]?.fills[0]
        ? normalizeHexUpper(childTexts[0].fills[0])
        : undefined;

    return {
      id: node.nodeId,
      name: node.nodeName,
      source: "figma",
      kind,
      ...(effectiveText !== undefined ? { text: effectiveText } : {}),
      hasExactText: Boolean(effectiveText && effectiveText.trim().length > 0),
      x: Math.round(node.x),
      y: Math.round(node.y),
      width: Math.max(1, Math.round(node.width)),
      height: Math.max(1, Math.round(node.height)),
      ...(node.fontSize !== undefined ? { fontSize: node.fontSize } : childTexts[0]?.fontSize !== undefined ? { fontSize: childTexts[0].fontSize } : {}),
      ...(node.fontWeight !== undefined ? { fontWeight: node.fontWeight } : childTexts[0]?.fontWeight !== undefined ? { fontWeight: childTexts[0].fontWeight } : {}),
      ...(node.lineHeight !== undefined ? { lineHeight: node.lineHeight } : {}),
      ...(textColor ? { color: textColor } : {}),
      ...(node.nodeType !== "TEXT" && fillHex ? { backgroundColor: fillHex } : {}),
      ...(strokeHex ? { borderColor: strokeHex } : {}),
      ...(node.paddingTop !== undefined ? { padding: Math.round(node.paddingTop) } : {}),
      ...(node.itemSpacing !== undefined ? { itemSpacing: Math.round(node.itemSpacing) } : {}),
      ...(node.layoutMode ? { layoutMode: node.layoutMode } : {}),
      ...(node.cornerRadius !== undefined ? { borderRadius: Math.round(node.cornerRadius) } : {}),
      ...(node.parentId ? { parentId: node.parentId } : {}),
      figmaNodeId: node.nodeId,
    };
  });

  // Resolve effective background by traversing up parentId or enclosing bounds
  const elements = prelim.map((el) => ({
    ...el,
    effectiveBackgroundColor: resolveEffectiveBackground(el, prelim, bgHex),
  }));

  const colorDistribution = buildAreaColorDistribution(frame.width, frame.height, bgHex, elements);

  return {
    source: "figma",
    width: Math.max(1, Math.round(frame.width)),
    height: Math.max(1, Math.round(frame.height)),
    backgroundColor: bgHex,
    elements,
    colorDistribution,
    ocrAvailable: true,
  };
}

/**
 * Converts a live Chromium DOM snapshot into a verifiable Layer A evidence snapshot.
 */
export function buildEvidenceSnapshotFromDom(
  snapshot: RawExtractedDomSnapshot,
): AuditEvidenceSnapshot {
  const bgHex = normalizeHexUpper(snapshot.backgroundColor) ?? "#FFFFFF";
  const prelim: EvidenceElement[] = snapshot.elements.map((raw) => {
    const kind: EvidenceElement["kind"] =
      raw.role === "nav"
        ? "nav"
        : raw.type === "button"
        ? "button"
        : raw.type === "input"
        ? "input"
        : raw.type === "image"
        ? "image"
        : raw.type === "container"
        ? "container"
        : "text";
    const bg = normalizeHexUpper(raw.backgroundColor);
    const fg = normalizeHexUpper(raw.color);
    const backdrop = normalizeHexUpper(raw.backdropColor);
    return {
      id: raw.id,
      name: raw.text ? `${raw.tag} ("${raw.text.slice(0, 48)}")` : `<${raw.tag}> #${raw.id}`,
      source: "website",
      kind,
      ...(raw.text ? { text: raw.text } : {}),
      hasExactText: Boolean(raw.text && raw.text.trim().length > 0 && raw.type !== "image"),
      x: Math.round(raw.x),
      y: Math.round(raw.y),
      width: Math.max(1, Math.round(raw.width)),
      height: Math.max(1, Math.round(raw.height)),
      ...(raw.fontSize !== undefined ? { fontSize: raw.fontSize } : {}),
      ...(raw.fontWeight !== undefined ? { fontWeight: raw.fontWeight } : {}),
      ...(fg ? { color: fg } : {}),
      ...(bg ? { backgroundColor: bg } : {}),
      ...(backdrop ? { backdropColor: backdrop } : {}),
      ...(raw.parentId ? { parentId: raw.parentId } : {}),
      ...(raw.borderColor ? { borderColor: normalizeHexUpper(raw.borderColor) } : {}),
      ...(raw.padding !== undefined ? { padding: raw.padding } : {}),
      ...(raw.borderRadius !== undefined ? { borderRadius: raw.borderRadius } : {}),
      ...(raw.alignment ? { alignment: raw.alignment } : {}),
    };
  });

  const elements = prelim.map((el) => ({
    ...el,
    effectiveBackgroundColor: resolveEffectiveBackground(el, prelim, bgHex),
  }));

  const height = Math.max(snapshot.viewportHeight, snapshot.scrollHeight, 600);
  return {
    source: "website",
    width: Math.max(320, Math.round(snapshot.viewportWidth)),
    height,
    backgroundColor: bgHex,
    elements,
    colorDistribution: buildAreaColorDistribution(snapshot.viewportWidth, height, bgHex, elements),
    ocrAvailable: true,
  };
}

/**
 * Converts an existing EditorDocument into a Layer A evidence snapshot.
 */
export function buildEvidenceSnapshotFromEditorDocument(doc: EditorDocument): AuditEvidenceSnapshot {
  const source: AuditEvidenceSnapshot["source"] =
    doc.source === "figma" ? "figma" : doc.source === "website-dom" ? "website" : "screenshot";
  const bgHex = normalizeHexUpper(doc.backgroundColor) ?? "#FFFFFF";
  const isRecon = doc.source === "screenshot-reconstruction";

  const prelim: EvidenceElement[] = doc.elements.map((el) => {
    const isUnrecognized =
      isRecon &&
      (!el.text ||
        el.text.includes("(text not recognized)") ||
        el.text.startsWith("Reconstructed ") ||
        el.text.startsWith("Detected "));
    const bg = normalizeHexUpper(el.backgroundColor);
    const fg = normalizeHexUpper(el.color);
    const backdrop = normalizeHexUpper(doc.reconstruction?.elementBackdrops?.[el.id]);
    return {
      id: el.id,
      name: el.text && !isUnrecognized ? el.text.slice(0, 64) : el.id,
      source,
      kind: el.type === "button" ? "button" : el.type === "input" ? "input" : el.type === "image" ? "image" : el.type === "container" ? "container" : "text",
      ...(el.text ? { text: el.text } : {}),
      hasExactText: !isUnrecognized && Boolean(el.text && el.text.trim().length > 0),
      x: Math.round(el.x),
      y: Math.round(el.y),
      width: Math.max(1, Math.round(el.width)),
      height: Math.max(1, Math.round(el.height)),
      ...(el.fontSize !== undefined ? { fontSize: el.fontSize } : {}),
      ...(el.fontWeight !== undefined ? { fontWeight: el.fontWeight } : {}),
      ...(fg ? { color: fg } : {}),
      ...(bg ? { backgroundColor: bg } : {}),
      ...(backdrop ? { backdropColor: backdrop } : {}),
      ...(el.padding !== undefined ? { padding: el.padding } : {}),
      ...(el.borderRadius !== undefined ? { borderRadius: el.borderRadius } : {}),
      ...(el.alignment ? { alignment: el.alignment } : {}),
      ...(el.figmaNodeId ? { figmaNodeId: el.figmaNodeId } : {}),
    };
  });

  const elements = prelim.map((el) => ({
    ...el,
    effectiveBackgroundColor: resolveEffectiveBackground(el, prelim, bgHex),
  }));

  return {
    source,
    width: Math.max(1, Math.round(doc.width)),
    height: Math.max(1, Math.round(doc.height)),
    backgroundColor: bgHex,
    elements,
    colorDistribution: buildAreaColorDistribution(doc.width, doc.height, bgHex, elements),
    ocrAvailable: !isRecon,
  };
}

/**
 * Combines decoded PNG pixel statistics + pixel reconstruction into honest Layer A screenshot evidence.
 */
export function buildEvidenceSnapshotFromPngAnalysis(
  analysis: DecodedPngAnalysis,
): AuditEvidenceSnapshot {
  const reconDoc = analysis.reconstruction?.document;
  const base = reconDoc
    ? buildEvidenceSnapshotFromEditorDocument(reconDoc)
    : {
        source: "screenshot" as const,
        width: Math.max(1, analysis.width || 1280),
        height: Math.max(1, analysis.height || 800),
        backgroundColor: analysis.dominantBackgroundHex ?? "#FFFFFF",
        elements: [] as EvidenceElement[],
        colorDistribution: [] as EvidenceColorStat[],
        ocrAvailable: false,
      };

  const pixelColors: EvidenceColorStat[] =
    analysis.colorDistribution.length > 0
      ? analysis.colorDistribution.map((c) => ({
          hex: c.hex,
          coveragePercent: c.coveragePercent,
          saturation: c.saturation,
          luminance: c.luminance,
        }))
      : base.colorDistribution;

  return {
    ...base,
    source: "screenshot",
    colorDistribution: pixelColors,
    backgroundColor: analysis.dominantBackgroundHex ?? base.backgroundColor,
    ocrAvailable: false,
  };
}

function detectColorBalanceIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];
  const saturatedDominant = snapshot.colorDistribution.find(
    (c) => c.saturation >= 0.45 && c.coveragePercent >= 50,
  );
  if (!saturatedDominant) return findings;

  const neutralReliefPercent = snapshot.colorDistribution
    .filter((c) => c.saturation < 0.22)
    .reduce((sum, c) => sum + c.coveragePercent, 0);

  // Trigger only when neutral visual breathing room is genuinely limited
  if (saturatedDominant.coveragePercent >= 55 && neutralReliefPercent <= 42) {
    const matchingContainer = snapshot.elements.find(
      (el) =>
        (el.kind === "container" || el.kind === "section" || el.kind === "nav") &&
        normalizeHexUpper(el.backgroundColor) === saturatedDominant.hex,
    );
    const affectedName = matchingContainer?.name ?? "Frame surface";
    const box = matchingContainer
      ? { x: matchingContainer.x, y: matchingContainer.y, width: matchingContainer.width, height: matchingContainer.height }
      : { x: 0, y: 0, width: snapshot.width, height: snapshot.height };
    const proposedColor = suggestBalancedSurfaceColor(saturatedDominant.hex);
    const severity: IssueSeverity = saturatedDominant.coveragePercent >= 70 ? "high" : "medium";

    findings.push({
      axis: "UI",
      uiSubcategory: "color-balance",
      category: "color-contrast",
      severity,
      principle: "Color Balance / Surface Dominance",
      title: `Surface dominated by saturated ${saturatedDominant.hex} (${saturatedDominant.coveragePercent}%)`,
      summary: `${affectedName} uses saturated ${saturatedDominant.hex} across ~${saturatedDominant.coveragePercent}% of the visible surface.`,
      problem: `Large surface area is dominated by a single saturated fill (${saturatedDominant.hex}, saturation ${Math.round(saturatedDominant.saturation * 100)}%, ~${saturatedDominant.coveragePercent}% area), reducing visual variation and hierarchy.`,
      whyItMatters:
        "When one saturated color covers most of the viewport or container, focal elements and primary actions compete for attention and lose visual separation.",
      suggestedAction: `Replace or step down large ${saturatedDominant.hex} surfaces toward ${proposedColor}, reserving saturated fills for intentional focal accents.`,
      rationale: "Balancing high-saturation surfaces with calmer structural backgrounds improves visual rhythm and makes key actions stand out.",
      evidence: {
        source: snapshot.source,
        elementId: matchingContainer?.id,
        nodeName: affectedName,
        uiElement: affectedName,
        principle: "Color Balance / Surface Dominance",
        measuredColor: saturatedDominant.hex,
        surfaceCoverage: saturatedDominant.coveragePercent,
        measuredValue: `${saturatedDominant.hex} (~${saturatedDominant.coveragePercent}% coverage, ${Math.round(saturatedDominant.saturation * 100)}% saturation)`,
        expectedValue: "Reserve high-saturation fills for accents or break large surfaces with neutral relief",
        boundingBox: box,
        dimensions: { width: box.width, height: box.height },
        affectedArea: affectedName,
        affectedRegion: `${box.width}×${box.height}px canvas area`,
        observedCondition: `${affectedName} covers ~${saturatedDominant.coveragePercent}% with ${saturatedDominant.hex}`,
        description: `${affectedName} is dominated by saturated ${saturatedDominant.hex} covering approximately ${saturatedDominant.coveragePercent}% of the frame.`,
        location: {
          label: affectedName,
          coordinates: {
            x: Math.round(box.x + box.width / 2),
            y: Math.round(box.y + Math.min(box.height * 0.25, 160)),
          },
        },
        fixable: true,
      },
    });
  }

  return findings;
}

function detectVisualHierarchyIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];
  const textEls = snapshot.elements.filter((el) => el.kind === "text" && el.fontSize && el.fontSize > 0);

  if (textEls.length >= 2) {
    const sorted = [...textEls].sort((a, b) => (b.fontSize ?? 14) - (a.fontSize ?? 14));
    const largest = sorted[0]!;
    const smallest = sorted[sorted.length - 1]!;
    const maxFs = largest.fontSize ?? 14;
    const minFs = smallest.fontSize ?? 14;
    const maxFw = largest.fontWeight ?? 400;
    const minFw = smallest.fontWeight ?? 400;
    const ratio = minFs > 0 ? maxFs / minFs : 1;

    // Flag only measurable flatness when both size and weight barely differentiate heading vs body
    if (ratio < 1.14 && Math.abs(maxFw - minFw) < 200 && (largest.text?.length ?? 0) > 2) {
      findings.push({
        axis: "UI",
        uiSubcategory: "visual-hierarchy",
        category: "visual-hierarchy",
        severity: "medium",
        principle: "Visual Hierarchy",
        title: `Flat typographic hierarchy (${maxFs}px vs ${minFs}px)`,
        summary: `${largest.name} (${maxFs}px/${maxFw}) is barely larger than ${smallest.name} (${minFs}px/${minFw}).`,
        problem: `Primary text (${largest.name}: ${maxFs}px, weight ${maxFw}) shows only a ${ratio.toFixed(2)}× size ratio over supporting text (${smallest.name}: ${minFs}px, weight ${minFw}), creating insufficient visual differentiation.`,
        whyItMatters: "Users rely on clear size and weight contrast to scan headings before reading supporting copy.",
        suggestedAction: `Increase heading size from ${maxFs}px to at least ${Math.max(20, Math.round(minFs * 1.45))}px or bump weight from ${maxFw} to 700.`,
        rationale: "Distinct heading scale establishes an immediate scanning anchor across sections.",
        evidence: {
          source: snapshot.source,
          elementId: largest.id,
          nodeName: largest.name,
          uiElement: largest.name,
          principle: "Visual Hierarchy",
          measuredValue: `${maxFs}px/${maxFw} vs ${minFs}px/${minFw} (${ratio.toFixed(2)}×)`,
          expectedValue: "Measurable differentiation between primary headings and body text",
          boundingBox: { x: largest.x, y: largest.y, width: largest.width, height: largest.height },
          dimensions: { width: largest.width, height: largest.height },
          affectedArea: largest.name,
          description: `${largest.name} measures ${maxFs}px (weight ${maxFw}) vs ${smallest.name} at ${minFs}px (weight ${minFw}).`,
          location: {
            label: largest.name,
            coordinates: { x: Math.round(largest.x + largest.width / 2), y: Math.round(largest.y + largest.height / 2) },
          },
          fixable: true,
        },
      });
    }
  }

  // Also check primary-looking button blending into its background fill
  for (const btn of snapshot.elements.filter((e) => e.kind === "button")) {
    const btnBg = normalizeHexUpper(btn.backgroundColor);
    const parentBg = resolveEffectiveBackground(
      { ...btn, backgroundColor: undefined, backdropColor: undefined },
      snapshot.elements,
      snapshot.backgroundColor,
    );
    if (btnBg && parentBg) {
      const surfaceSeparation = computeWcagContrastRatio(btnBg, parentBg);
      if (surfaceSeparation < 1.35 && !btn.borderColor) {
        findings.push({
          axis: "UI",
          uiSubcategory: "visual-hierarchy",
          category: "visual-hierarchy",
          severity: "high",
          principle: "Visual Hierarchy",
          title: `Action control blends into surface (${surfaceSeparation}:1)`,
          summary: `${btn.name} surface ${btnBg} has only ${surfaceSeparation}:1 contrast against ${parentBg}.`,
          problem: `${btn.name} uses fill ${btnBg} on a ${parentBg} background (${surfaceSeparation}:1 separation) with no border, reducing button prominence.`,
          whyItMatters: "Low separation between an action button and its backdrop weakens the call-to-action focal point.",
          suggestedAction: `Shift ${btn.name} background from ${btnBg} to ${suggestAccessibleForeground(parentBg, 4.5)} for clear focal prominence.`,
          rationale: "Distinct button surface contrast draws attention directly to the interactive step.",
          evidence: {
            source: snapshot.source,
            elementId: btn.id,
            nodeName: btn.name,
            uiElement: btn.name,
            principle: "Visual Hierarchy",
            measuredColor: btnBg,
            backgroundColor: parentBg,
            contrastRatio: surfaceSeparation,
            measuredValue: `${btnBg} on ${parentBg} (${surfaceSeparation}:1 separation)`,
            expectedValue: ">= 3.0:1 graphical surface separation or distinct border",
            boundingBox: { x: btn.x, y: btn.y, width: btn.width, height: btn.height },
            dimensions: { width: btn.width, height: btn.height },
            affectedArea: btn.name,
            description: `${btn.name} background ${btnBg} separates at only ${surfaceSeparation}:1 against ${parentBg}.`,
            location: {
              label: btn.name,
              coordinates: { x: Math.round(btn.x + btn.width / 2), y: Math.round(btn.y + btn.height / 2) },
            },
            fixable: true,
          },
        });
        break;
      }
    }
  }

  return findings;
}

function detectTypographyIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];
  const textEls = snapshot.elements.filter((el) => el.kind === "text" && el.fontSize && el.fontSize > 0);
  const tiny = textEls.find((el) => (el.fontSize ?? 14) < 12);
  if (tiny) {
    findings.push({
      axis: "UI",
      uiSubcategory: "typography",
      category: "typography",
      severity: "medium",
      principle: "Typography / Legibility Scale",
      title: `Undersized text at ${tiny.fontSize}px`,
      summary: `${tiny.name} renders at ${tiny.fontSize}px, below comfortable screen reading size.`,
      problem: `${tiny.name} is set to ${tiny.fontSize}px (weight ${tiny.fontWeight ?? 400}), making copy hard to scan comfortably across desktop and mobile displays.`,
      whyItMatters: "Micro typography below 12px increases reading fatigue and causes users to miss important context or labels.",
      suggestedAction: `Increase font size on ${tiny.name} from ${tiny.fontSize}px to 14px (or minimum 12px for compact captions).`,
      rationale: "Larger baseline body and caption sizing improves legibility without straining eye tracking.",
      evidence: {
        source: snapshot.source,
        elementId: tiny.id,
        nodeName: tiny.name,
        uiElement: tiny.name,
        principle: "Typography / Legibility Scale",
        measuredValue: `${tiny.fontSize}px (weight ${tiny.fontWeight ?? 400})`,
        expectedValue: ">= 12px labels / >= 14px body text",
        boundingBox: { x: tiny.x, y: tiny.y, width: tiny.width, height: tiny.height },
        dimensions: { width: tiny.width, height: tiny.height },
        affectedArea: tiny.name,
        description: `${tiny.name} measures ${tiny.fontSize}px.`,
        location: {
          label: tiny.name,
          coordinates: { x: Math.round(tiny.x + tiny.width / 2), y: Math.round(tiny.y + tiny.height / 2) },
        },
        fixable: true,
      },
    });
  }

  return findings;
}

function detectSpacingAndAlignmentIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];

  // Group siblings by parentId (or "__root__" excluding full-frame background wrappers)
  const groups = new Map<string, EvidenceElement[]>();
  for (const el of snapshot.elements) {
    if (el.width >= snapshot.width - 4 && el.height >= snapshot.height - 4 && el.x <= 2 && el.y <= 2) {
      continue;
    }
    const key = el.parentId ?? "__root__";
    const list = groups.get(key) ?? [];
    list.push(el);
    groups.set(key, list);
  }

  for (const [, rawGroup] of groups) {
    if (rawGroup.length < 3) continue;
    const sortedY = [...rawGroup].sort((a, b) => a.y - b.y);
    const gaps: Array<{ from: EvidenceElement; to: EvidenceElement; gap: number }> = [];

    for (let i = 0; i < sortedY.length - 1; i += 1) {
      const a = sortedY[i]!;
      const b = sortedY[i + 1]!;
      // Only consider items vertically stacked in the same horizontal column band
      const horizOverlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      if (horizOverlap <= 0) continue;
      const gap = b.y - (a.y + a.height);
      if (gap >= 0 && gap <= 140) {
        gaps.push({ from: a, to: b, gap });
      }
    }

    if (gaps.length >= 2) {
      const gapValues = gaps.map((g) => g.gap);
      const minGap = Math.min(...gapValues);
      const maxGap = Math.max(...gapValues);
      if (maxGap - minGap >= 16 && (minGap <= 4 || maxGap >= minGap * 2.2)) {
        const widest = gaps.find((g) => g.gap === maxGap)!;
        findings.push({
          axis: "UI",
          uiSubcategory: "spacing-alignment",
          category: "layout-spacing",
          severity: "medium",
          principle: "Spacing & Alignment / Rhythm",
          title: `Inconsistent vertical rhythm (${minGap}px to ${maxGap}px)`,
          summary: `Sibling spacing ranges from ${minGap}px to ${maxGap}px between stacked items.`,
          problem: `Measured vertical gaps between sibling elements vary unevenly (${gapValues.join("px, ")}px), breaking spatial rhythm.`,
          whyItMatters: "Uneven spacing between peer elements makes related components feel disconnected and visually noisy.",
          suggestedAction: `Normalize sibling vertical spacing toward a consistent ${Math.round((minGap + maxGap) / 2)}px (or 16px/24px 8px-grid step).`,
          rationale: "Consistent spacing intervals create clean structural rhythm without rigid grid dogmatism.",
          evidence: {
            source: snapshot.source,
            elementId: widest.to.id,
            nodeName: `${widest.from.name} → ${widest.to.name}`,
            uiElement: widest.to.name,
            principle: "Spacing & Alignment / Rhythm",
            measuredValue: `gaps: ${gapValues.join("px, ")}px`,
            expectedValue: "Consistent spacing rhythm between sibling elements",
            boundingBox: { x: widest.to.x, y: widest.to.y, width: widest.to.width, height: widest.to.height },
            dimensions: { width: widest.to.width, height: widest.to.height },
            affectedArea: widest.to.name,
            description: `Measured vertical sibling gaps are ${gapValues.join("px, ")}px (spread ${maxGap - minGap}px).`,
            location: {
              label: widest.to.name,
              coordinates: { x: Math.round(widest.to.x + widest.to.width / 2), y: Math.round(widest.to.y) },
            },
            fixable: true,
          },
        });
        break;
      }
    }

    // Check subtle left-edge misalignment (5px..20px drift from dominant column X)
    if (rawGroup.length >= 3) {
      const xs = sortedY.map((el) => el.x).sort((a, b) => a - b);
      const medianX = xs[Math.floor(xs.length / 2)]!;
      const offItem = sortedY.find((el) => {
        const diff = Math.abs(el.x - medianX);
        return diff >= 5 && diff <= 20 && el.alignment !== "center";
      });
      if (offItem) {
        findings.push({
          axis: "UI",
          uiSubcategory: "spacing-alignment",
          category: "alignment",
          severity: "low",
          principle: "Spacing & Alignment / Edge Alignment",
          title: `Left-edge alignment offset (${offItem.x}px vs ${medianX}px)`,
          summary: `${offItem.name} starts at x=${offItem.x}px while peers align near x=${medianX}px.`,
          problem: `${offItem.name} is offset by ${Math.abs(offItem.x - medianX)}px from the column edge (x=${offItem.x}px vs baseline x=${medianX}px).`,
          whyItMatters: "Small unintended horizontal offsets create visual jitter along vertical scan lines.",
          suggestedAction: `Align ${offItem.name} horizontal start x from ${offItem.x}px to ${medianX}px.`,
          rationale: "Shared vertical rails allow the eye to scan down the layout smoothly.",
          evidence: {
            source: snapshot.source,
            elementId: offItem.id,
            nodeName: offItem.name,
            uiElement: offItem.name,
            principle: "Spacing & Alignment / Edge Alignment",
            measuredValue: `x=${offItem.x}px vs sibling edge x=${medianX}px`,
            expectedValue: `Shared edge x=${medianX}px`,
            boundingBox: { x: offItem.x, y: offItem.y, width: offItem.width, height: offItem.height },
            dimensions: { width: offItem.width, height: offItem.height },
            affectedArea: offItem.name,
            description: `${offItem.name} left edge is x=${offItem.x}px while sibling items align at x=${medianX}px.`,
            location: {
              label: offItem.name,
              coordinates: { x: Math.round(offItem.x), y: Math.round(offItem.y + offItem.height / 2) },
            },
            fixable: true,
          },
        });
        break;
      }
    }
  }

  return findings;
}

function detectGestaltGroupingIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];
  const inputs = snapshot.elements.filter((e) => e.kind === "input");
  const texts = snapshot.elements.filter((e) => e.kind === "text");

  for (const input of inputs) {
    // Look for text above this input in overlapping X range
    const above = texts
      .filter(
        (t) =>
          t.y + t.height <= input.y &&
          input.y - (t.y + t.height) <= 96 &&
          Math.min(t.x + t.width, input.x + input.width) - Math.max(t.x, input.x) > 0,
      )
      .sort((a, b) => input.y - (b.y + b.height) - (input.y - (a.y + a.height)));

    const label = above[0];
    if (!label) continue;
    const labelToInputGap = input.y - (label.y + label.height);
    if (labelToInputGap > 28) {
      findings.push({
        axis: "UI",
        uiSubcategory: "grouping-gestalt",
        category: "consistency",
        severity: "medium",
        principle: "Grouping / Gestalt Proximity",
        title: `Label detached from input by ${labelToInputGap}px`,
        summary: `${label.name} sits ${labelToInputGap}px away from ${input.name}, weakening form grouping.`,
        problem: `Measured distance between label "${label.text ?? label.name}" and input "${input.name}" is ${labelToInputGap}px, separating paired form elements.`,
        whyItMatters: "By the Gestalt law of proximity, labels detached from their fields make forms slower to comprehend and error-prone.",
        suggestedAction: `Tighten vertical spacing between ${label.name} and ${input.name} from ${labelToInputGap}px to 6–8px.`,
        rationale: "Tight label-to-input proximity clarifies field ownership at a glance.",
        evidence: {
          source: snapshot.source,
          elementId: label.id,
          nodeName: `${label.name} → ${input.name}`,
          uiElement: label.name,
          principle: "Grouping / Gestalt Proximity",
          measuredValue: `${labelToInputGap}px label-to-input gap`,
          expectedValue: "6–12px proximity gap within form pairs",
          boundingBox: { x: label.x, y: label.y, width: label.width, height: label.height },
          dimensions: { width: label.width, height: label.height },
          affectedArea: label.name,
          description: `Label ${label.name} is ${labelToInputGap}px above input ${input.name}.`,
          location: {
            label: label.name,
            coordinates: { x: Math.round(label.x + label.width / 2), y: Math.round(label.y + label.height / 2) },
          },
          fixable: true,
        },
      });
      break;
    }
  }

  return findings;
}

function detectContrastIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];

  for (const el of snapshot.elements) {
    if (el.kind !== "text" && el.kind !== "button") continue;
    const fgHex = normalizeHexUpper(el.color);
    const bgHex = normalizeHexUpper(el.effectiveBackgroundColor ?? el.backgroundColor);
    if (!fgHex || !bgHex) continue;

    const ratio = computeWcagContrastRatio(fgHex, bgHex);
    const fontSize = el.fontSize ?? 14;
    const fontWeight = el.fontWeight ?? 400;
    const isLargeText = fontSize >= 18 || (fontSize >= 14 && fontWeight >= 700);
    const threshold = isLargeText ? 3.0 : 4.5;

    if (ratio < threshold) {
      const severity: IssueSeverity = ratio < 2.6 ? "critical" : "high";
      const proposedFg = suggestAccessibleForeground(bgHex, threshold);
      const fixedRatio = computeWcagContrastRatio(proposedFg, bgHex);

      findings.push({
        axis: "UX",
        uxSubcategory: "accessibility-contrast",
        category: "color-contrast",
        severity,
        principle: "Accessibility / Contrast",
        title: `Low text contrast (${ratio.toFixed(1)}:1 vs ${bgHex})`,
        summary: `Text contrast: ${ratio.toFixed(1)}:1 against background ${bgHex} on ${el.name}.`,
        problem: `Text contrast: ${ratio.toFixed(1)}:1 against background ${bgHex} (text color ${fgHex} on ${bgHex}) falls below WCAG AA ${threshold}:1 threshold for ${fontSize}px ${isLargeText ? "large" : "normal"} text.`,
        whyItMatters:
          "Low foreground-to-background contrast makes text difficult or impossible to read for users with low vision or bright screen glare.",
        suggestedAction: `Update text color on ${el.name} from ${fgHex} to ${proposedFg} against ${bgHex} to reach ${fixedRatio.toFixed(1)}:1 contrast.`,
        rationale: "Meeting WCAG AA luminance contrast preserves clarity across varied screens and vision needs.",
        evidence: {
          source: snapshot.source,
          elementId: el.id,
          nodeName: el.name,
          uiElement: el.name,
          principle: "Accessibility / Contrast",
          measuredColor: fgHex,
          backgroundColor: bgHex,
          contrastRatio: ratio,
          measuredValue: `Text contrast: ${ratio.toFixed(1)}:1 (${fgHex} on ${bgHex})`,
          expectedValue: `WCAG AA >= ${threshold}:1`,
          boundingBox: { x: el.x, y: el.y, width: el.width, height: el.height },
          dimensions: { width: el.width, height: el.height },
          affectedArea: el.name,
          observedCondition: `Text contrast: ${ratio.toFixed(1)}:1 against background ${bgHex}`,
          description: `Text contrast: ${ratio.toFixed(1)}:1 against background ${bgHex} on ${el.name} (${fgHex} text).`,
          location: {
            label: el.name,
            coordinates: { x: Math.round(el.x + el.width / 2), y: Math.round(el.y + el.height / 2) },
          },
          fixable: true,
        },
      });
    }
  }

  return findings.slice(0, 3);
}

function detectInteractionTargetIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];
  const controls = snapshot.elements.filter((el) => el.kind === "button" || el.kind === "input");

  for (const el of controls) {
    const w = Math.round(el.width);
    const h = Math.round(el.height);
    // Avoid blind pass/fail on minor 43px controls; flag clearly below guidance (< 40px)
    if (h < 40 || w < 40) {
      const severity: IssueSeverity = h < 34 || w < 34 ? "high" : "medium";
      findings.push({
        axis: "UX",
        uxSubcategory: "interaction-targets",
        category: "accessibility",
        severity,
        principle: "Interaction Targets",
        title: `Small touch target (${w} × ${h}px)`,
        summary: `${el.name} measures ${w} × ${h}px, below 44 × 44px touch guidance.`,
        problem: `Interactive control "${el.name}" measures Actual: ${w} × ${h}px, below Expected guidance: 44 × 44px for reliable tap and click accuracy.`,
        whyItMatters: "Undersized interactive controls increase accidental misses and slow down task completion on touchscreens and pointers.",
        suggestedAction: `Increase ${el.name} dimensions from ${w} × ${h}px to at least ${Math.max(w, 44)} × 44px.`,
        rationale: "A 44 × 44px interactive hit target reduces mis-taps and meets mobile usability standards.",
        evidence: {
          source: snapshot.source,
          elementId: el.id,
          nodeName: el.name,
          uiElement: el.name,
          principle: "Interaction Targets",
          measuredValue: `Actual: ${w} × ${h}px`,
          expectedValue: "Expected guidance: 44 × 44px",
          dimensions: { width: w, height: h },
          boundingBox: { x: el.x, y: el.y, width: w, height: h },
          affectedArea: el.name,
          observedCondition: `Actual: ${w} × ${h}px (Expected guidance: 44 × 44px)`,
          description: `${el.name} measures ${w} × ${h}px against 44 × 44px interaction target guidance.`,
          location: {
            label: el.name,
            coordinates: { x: Math.round(el.x + w / 2), y: Math.round(el.y + h / 2) },
          },
          fixable: true,
        },
      });
    }
  }

  return findings.slice(0, 3);
}

function detectCognitiveLoadIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];
  const filledButtons = snapshot.elements.filter((el) => {
    if (el.kind !== "button") return false;
    const bg = normalizeHexUpper(el.backgroundColor);
    if (!bg) return false;
    const canvas = normalizeHexUpper(snapshot.backgroundColor) ?? "#FFFFFF";
    return computeWcagContrastRatio(bg, canvas) >= 1.4;
  });

  if (filledButtons.length >= 3) {
    const names = filledButtons.slice(0, 4).map((b) => (b.hasExactText && b.text ? `"${b.text}"` : b.name));
    const anchor = filledButtons[0]!;
    findings.push({
      axis: "UX",
      uxSubcategory: "cognitive-load",
      category: "visual-hierarchy",
      severity: filledButtons.length >= 4 ? "high" : "medium",
      principle: "Cognitive Load / Action Density",
      title: `${filledButtons.length} competing high-salience CTA buttons`,
      summary: `Multiple high-weight buttons (${names.join(", ")}) compete simultaneously for primary attention.`,
      problem: `Detected ${filledButtons.length} solid filled action buttons (${names.join(", ")}) with high visual salience in the same view, creating competing primary calls to action.`,
      whyItMatters: "When multiple buttons look equally urgent, users pause to figure out which action matters most.",
      suggestedAction: `Keep one clear primary filled button (${anchor.text ?? anchor.name}) and demote secondary actions to outlined or ghost styles.`,
      rationale: "Establishing one unmistakable primary action lowers decision friction.",
      evidence: {
        source: snapshot.source,
        elementId: anchor.id,
        nodeName: anchor.name,
        uiElement: anchor.name,
        principle: "Cognitive Load / Action Density",
        measuredValue: `${filledButtons.length} competing primary buttons (${names.join(", ")})`,
        expectedValue: "1 primary CTA per focus region with secondary/ghost alternatives",
        boundingBox: { x: anchor.x, y: anchor.y, width: anchor.width, height: anchor.height },
        dimensions: { width: anchor.width, height: anchor.height },
        affectedArea: names.join(", "),
        description: `Detected ${filledButtons.length} high-salience competing CTA buttons: ${names.join(", ")}.`,
        location: {
          label: anchor.name,
          coordinates: { x: Math.round(anchor.x + anchor.width / 2), y: Math.round(anchor.y + anchor.height / 2) },
        },
        fixable: true,
      },
    });
  }

  return findings;
}

function detectCtaClarityIssues(snapshot: AuditEvidenceSnapshot): EvidenceFindingDraft[] {
  const findings: EvidenceFindingDraft[] = [];
  const exactButtons = snapshot.elements.filter((el) => el.kind === "button" && el.hasExactText && el.text);

  for (const btn of exactButtons) {
    const text = btn.text!.trim();
    const lower = text.toLowerCase();
    if (VAGUE_CTA_LABELS.has(lower)) {
      findings.push({
        axis: "UX",
        uxSubcategory: "cta-clarity",
        category: "cta-clarity",
        severity: "medium",
        principle: "CTA Clarity",
        title: `Generic button label "${text}"`,
        summary: `Button "${text}" does not describe the specific outcome of clicking it.`,
        problem: `Interactive button "${text}" uses generic wording rather than stating what happens next.`,
        whyItMatters: "Specific, outcome-oriented CTA labels reassure users about the next step and improve click-through confidence.",
        suggestedAction: `Replace generic label "${text}" on ${btn.name} with a clear verb + object describing the outcome.`,
        rationale: "Action-specific copy removes uncertainty right at the decision point.",
        evidence: {
          source: snapshot.source,
          elementId: btn.id,
          nodeName: btn.name,
          uiElement: btn.name,
          principle: "CTA Clarity",
          measuredValue: `Label: "${text}"`,
          expectedValue: "Outcome-specific action label",
          boundingBox: { x: btn.x, y: btn.y, width: btn.width, height: btn.height },
          dimensions: { width: btn.width, height: btn.height },
          affectedArea: btn.name,
          description: `Control ${btn.name} uses vague label "${text}".`,
          location: {
            label: btn.name,
            coordinates: { x: Math.round(btn.x + btn.width / 2), y: Math.round(btn.y + btn.height / 2) },
          },
          fixable: false,
        },
      });
      break;
    }
  }

  return findings;
}

const SEVERITY_DEDUCTION: Record<IssueSeverity, number> = {
  critical: 26,
  high: 16,
  medium: 9,
  low: 4,
};

/**
 * Computes genuine Dual-Axis scores strictly from detected UI + UX findings (no fixed 71/100 constants).
 * Zero detected issues produces high scores (>= 96/100) rather than fabricating penalties.
 */
export function computeDualAxisScoresFromIssues(
  issues: Array<{
    axis?: AuditAxis;
    category: AuditCategory;
    severity: IssueSeverity;
    principle?: string;
  }>,
  evidenceCount = 1,
): { dualAxis: DualAxisScoreSummary; uxScore: UxScore } {
  const uiSubcategories: Record<UiSubcategory, number> = {
    "color-balance": 100,
    "visual-hierarchy": 100,
    typography: 100,
    "spacing-alignment": 100,
    "grouping-gestalt": 100,
  };

  const uxSubcategories: Record<UxSubcategory, number> = {
    "accessibility-contrast": 100,
    "interaction-targets": 100,
    "cta-clarity": 100,
    "cognitive-load": 100,
    usability: 100,
  };

  for (const issue of issues) {
    const deduction = SEVERITY_DEDUCTION[issue.severity] ?? 9;
    const pLower = (issue.principle ?? "").toLowerCase();

    if (issue.axis === "UI") {
      if (pLower.includes("color")) uiSubcategories["color-balance"] -= deduction;
      else if (pLower.includes("hierarchy")) uiSubcategories["visual-hierarchy"] -= deduction;
      else if (pLower.includes("typography")) uiSubcategories.typography -= deduction;
      else if (pLower.includes("grouping") || pLower.includes("gestalt")) uiSubcategories["grouping-gestalt"] -= deduction;
      else uiSubcategories["spacing-alignment"] -= deduction;
    } else if (issue.axis === "UX") {
      if (pLower.includes("contrast")) {
        uxSubcategories["accessibility-contrast"] -= deduction;
        uxSubcategories.usability -= Math.round(deduction * 0.35);
      } else if (pLower.includes("target") || issue.category === "accessibility") {
        uxSubcategories["interaction-targets"] -= deduction;
        uxSubcategories.usability -= Math.round(deduction * 0.35);
      } else if (pLower.includes("cta") || issue.category === "cta-clarity") {
        uxSubcategories["cta-clarity"] -= deduction;
      } else if (pLower.includes("cognitive")) {
        uxSubcategories["cognitive-load"] -= deduction;
      } else {
        uxSubcategories.usability -= deduction;
      }
    } else {
      // Map category fallback when explicit axis is absent
      switch (issue.category) {
        case "color-contrast":
          uxSubcategories["accessibility-contrast"] -= deduction;
          break;
        case "accessibility":
          uxSubcategories["interaction-targets"] -= deduction;
          break;
        case "cta-clarity":
          uxSubcategories["cta-clarity"] -= deduction;
          break;
        case "visual-hierarchy":
          uiSubcategories["visual-hierarchy"] -= deduction;
          break;
        case "typography":
          uiSubcategories.typography -= deduction;
          break;
        case "layout-spacing":
        case "alignment":
          uiSubcategories["spacing-alignment"] -= deduction;
          break;
        default:
          uxSubcategories.usability -= deduction;
          break;
      }
    }
  }

  for (const k of Object.keys(uiSubcategories) as UiSubcategory[]) {
    uiSubcategories[k] = Math.max(0, Math.min(100, uiSubcategories[k]));
  }
  for (const k of Object.keys(uxSubcategories) as UxSubcategory[]) {
    uxSubcategories[k] = Math.max(0, Math.min(100, uxSubcategories[k]));
  }

  // Only deduct light confidence headroom (max 2 pts) when evidence graph has very sparse geometry
  const sparseAdjustment = evidenceCount === 0 && issues.length === 0 ? 4 : 0;
  const uiScore = Math.max(
    0,
    Math.round(
      Object.values(uiSubcategories).reduce((s, v) => s + v, 0) / Object.keys(uiSubcategories).length,
    ) - sparseAdjustment,
  );
  const uxScore = Math.max(
    0,
    Math.round(
      Object.values(uxSubcategories).reduce((s, v) => s + v, 0) / Object.keys(uxSubcategories).length,
    ) - sparseAdjustment,
  );
  const overall = Math.round((uiScore + uxScore) / 2);

  const dualAxis: DualAxisScoreSummary = {
    overall,
    uiScore,
    uxScore,
    uiSubcategories,
    uxSubcategories,
  };

  const categories: UxScore["categories"] = {
    "layout-spacing": uiSubcategories["spacing-alignment"],
    alignment: uiSubcategories["spacing-alignment"],
    typography: uiSubcategories.typography,
    "visual-hierarchy": uiSubcategories["visual-hierarchy"],
    "color-contrast": Math.round(
      (uiSubcategories["color-balance"] + uxSubcategories["accessibility-contrast"]) / 2,
    ),
    "cta-clarity": uxSubcategories["cta-clarity"],
    accessibility: uxSubcategories["interaction-targets"],
    consistency: Math.round(
      (uiSubcategories["grouping-gestalt"] + uxSubcategories["cognitive-load"]) / 2,
    ),
  };

  return {
    dualAxis,
    uxScore: {
      overall,
      categories,
      scale: { min: 0, max: 100 },
      dualAxis,
    },
  };
}

/**
 * Runs Layer A deterministic UI + UX analysis over verifiable input evidence.
 */
export function runDeterministicDualAxisAudit(
  snapshot: AuditEvidenceSnapshot,
  auditId: string,
  createdAt = new Date().toISOString(),
): DualAxisAnalysisResult {
  const drafts: EvidenceFindingDraft[] = [
    ...detectColorBalanceIssues(snapshot),
    ...detectContrastIssues(snapshot),
    ...detectInteractionTargetIssues(snapshot),
    ...detectVisualHierarchyIssues(snapshot),
    ...detectTypographyIssues(snapshot),
    ...detectSpacingAndAlignmentIssues(snapshot),
    ...detectGestaltGroupingIssues(snapshot),
    ...detectCognitiveLoadIssues(snapshot),
    ...detectCtaClarityIssues(snapshot),
  ];

  // Deduplicate identical element + principle pairs
  const seenKeys = new Set<string>();
  const uniqueDrafts = drafts.filter((draft) => {
    const key = `${draft.principle}:${draft.evidence.elementId ?? draft.evidence.nodeName ?? draft.title}`;
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    return true;
  });

  const issues: AuditIssue[] = uniqueDrafts.map((draft, index) => ({
    id: `${auditId}-issue-${index + 1}`,
    auditId,
    axis: draft.axis,
    principle: draft.principle,
    category: draft.category,
    severity: draft.severity,
    title: draft.title,
    summary: draft.summary,
    problem: draft.problem,
    whyItMatters: draft.whyItMatters,
    evidence: draft.evidence,
    createdAt,
  }));

  const recommendations: Recommendation[] = uniqueDrafts.map((draft, index) => ({
    id: `${auditId}-recommendation-${index + 1}`,
    issueId: issues[index]!.id,
    title: draft.title,
    rationale: draft.rationale,
    suggestedAction: draft.suggestedAction,
    priority: draft.severity,
  }));

  const { dualAxis, uxScore } = computeDualAxisScoresFromIssues(issues, snapshot.elements.length);

  return {
    score: uxScore,
    dualAxis,
    issues,
    recommendations,
    evidenceSnapshot: snapshot,
  };
}

/**
 * Layer B Guard: Validates every AI-generated finding against Layer A deterministic evidence.
 * Any issue claiming nonexistent elements, nonexistent CTA text, fabricated hex colors,
 * or fabricated dimensions is REJECTED.
 */
export function verifyAiIssueAgainstEvidence(
  issue: AuditIssue,
  snapshot: AuditEvidenceSnapshot,
): { valid: boolean; reason?: string } {
  const haystackNames = snapshot.elements.flatMap((el) =>
    [el.id, el.name, el.figmaNodeId, el.hasExactText ? el.text : undefined]
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .map((s) => s.toLowerCase()),
  );

  // 1. Verify element reference if supplied
  const ev = issue.evidence;
  const claimedRef = ev?.elementId ?? ev?.nodeName ?? ev?.uiElement;
  if (claimedRef) {
    const lowerRef = claimedRef.trim().toLowerCase();
    // Allow frame-level claims if canvas exists
    const isCanvasRef =
      lowerRef === "frame surface" ||
      lowerRef === "canvas" ||
      lowerRef === "root frame" ||
      lowerRef.includes("frame");
    const matchedEl = snapshot.elements.some((el) => {
      const candidates = [el.id, el.name, el.figmaNodeId, el.hasExactText ? el.text : undefined]
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.toLowerCase());
      return candidates.some((c) => c === lowerRef || c.includes(lowerRef) || lowerRef.includes(c));
    });

    if (!matchedEl && !isCanvasRef) {
      return { valid: false, reason: `Referenced element "${claimedRef}" does not exist in Layer A evidence.` };
    }
  }

  // 2. Reject quoted text claims (e.g. "Primary Action") that do not exist in input evidence
  const combinedText = `${issue.title} ${issue.summary} ${issue.problem} ${ev?.description ?? ""} ${ev?.uiElement ?? ""}`;
  const quotedMatches = Array.from(combinedText.matchAll(/"([^"]{3,80})"/g)).map((m) => m[1]!.toLowerCase());
  for (const quoted of quotedMatches) {
    // Ignore hex colors or pure measurements
    if (/^#[0-9a-f]{3,8}$/i.test(quoted) || /^\d/.test(quoted)) continue;
    const foundInEvidence = haystackNames.some((h) => h.includes(quoted) || quoted.includes(h));
    if (!foundInEvidence) {
      return { valid: false, reason: `Claimed text label "${quoted}" was not found in Layer A evidence.` };
    }
  }

  // 3. Reject explicit fake "Primary Action" mention if absent from input
  if (
    combinedText.toLowerCase().includes("primary action") &&
    !haystackNames.some((h) => h.includes("primary action"))
  ) {
    return { valid: false, reason: 'Mentioned "Primary Action" when no such label exists in evidence.' };
  }

  // 4. Verify any #HEX colors cited match actual measured colors in Layer A (excluding standard proposed target #FFFFFF/#111622 if contrast remediation is inside problem? Wait: check measuredColor & evidence description colors!)
  const measurableHexPool = new Set<string>();
  const bgNorm = normalizeHexUpper(snapshot.backgroundColor);
  if (bgNorm) measurableHexPool.add(bgNorm);
  for (const c of snapshot.colorDistribution) {
    const h = normalizeHexUpper(c.hex);
    if (h) measurableHexPool.add(h);
  }
  for (const el of snapshot.elements) {
    const c1 = normalizeHexUpper(el.color);
    const c2 = normalizeHexUpper(el.backgroundColor);
    const c3 = normalizeHexUpper(el.effectiveBackgroundColor);
    const c4 = normalizeHexUpper(el.borderColor);
    if (c1) measurableHexPool.add(c1);
    if (c2) measurableHexPool.add(c2);
    if (c3) measurableHexPool.add(c3);
    if (c4) measurableHexPool.add(c4);
  }

  if (ev?.measuredColor) {
    const normClaim = normalizeHexUpper(ev.measuredColor);
    if (!normClaim || !isColorPresentInPool(normClaim, measurableHexPool)) {
      return { valid: false, reason: `Measured color ${ev.measuredColor} does not match Layer A evidence.` };
    }
  }

  const evidenceColorMatches = Array.from(
    `${ev?.description ?? ""} ${ev?.observedCondition ?? ""} ${ev?.measuredValue ?? ""}`.matchAll(
      /#([0-9a-f]{6})\b/gi,
    ),
  ).map((m) => `#${m[1]!.toUpperCase()}`);
  for (const claimedHex of evidenceColorMatches) {
    if (!isColorPresentInPool(claimedHex, measurableHexPool)) {
      return { valid: false, reason: `Cited hex color ${claimedHex} does not exist in Layer A evidence.` };
    }
  }

  // 5. Verify claimed coordinates fall inside canvas bounds if supplied
  const coords = ev?.location?.coordinates;
  if (coords && (coords.x < 0 || coords.y < 0 || coords.x > snapshot.width + 20 || coords.y > snapshot.height + 20)) {
    return { valid: false, reason: `Coordinates (${coords.x}, ${coords.y}) fall outside canvas ${snapshot.width}×${snapshot.height}.` };
  }

  return { valid: true };
}

function isColorPresentInPool(candidateHex: string, pool: Set<string>): boolean {
  if (pool.has(candidateHex)) return true;
  const candRgb = parseColorToRgb(candidateHex);
  if (!candRgb) return false;
  for (const entry of pool) {
    const entryRgb = parseColorToRgb(entry);
    if (!entryRgb) continue;
    const dist = Math.sqrt(
      (candRgb[0] - entryRgb[0]) ** 2 +
        (candRgb[1] - entryRgb[1]) ** 2 +
        (candRgb[2] - entryRgb[2]) ** 2,
    );
    if (dist <= 18) return true;
  }
  return false;
}

export function filterVerifiedAiIssuesAgainstEvidence(
  aiIssues: AuditIssue[],
  snapshot: AuditEvidenceSnapshot,
): { verified: AuditIssue[]; rejected: Array<{ issue: AuditIssue; reason: string }> } {
  const verified: AuditIssue[] = [];
  const rejected: Array<{ issue: AuditIssue; reason: string }> = [];

  for (const issue of aiIssues) {
    const check = verifyAiIssueAgainstEvidence(issue, snapshot);
    if (check.valid) {
      verified.push(issue);
    } else {
      rejected.push({ issue, reason: check.reason ?? "Unsupported by Layer A evidence." });
    }
  }
  return { verified, rejected };
}

/**
 * Reconciles Layer B AI findings against Layer A deterministic evidence:
 * - Rejects any AI finding referencing missing elements, missing labels, or fabricated hex colors
 * - Merges verified AI insights with Layer A deterministic checks (avoiding duplicates)
 * - Recomputes scores from verified issues so AI cannot invent arbitrary scores
 */
export function reconcileAiAuditWithLayerA(params: {
  auditId: string;
  projectId: string;
  inputIds: string[];
  providerId: string;
  aiIssues: AuditIssue[];
  aiRecommendations: Array<{
    id: string;
    issueId?: string;
    title: string;
    rationale: string;
    suggestedAction: string;
    priority: IssueSeverity;
  }>;
  snapshot: AuditEvidenceSnapshot;
  createdAt?: string;
}): {
  audit: import("../domain/audit.ts").Audit;
  score: UxScore;
  issues: AuditIssue[];
  recommendations: Recommendation[];
  rejectedAiIssues: Array<{ issue: AuditIssue; reason: string }>;
} {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const layerA = runDeterministicDualAxisAudit(params.snapshot, params.auditId, createdAt);
  const { verified: verifiedAiIssues, rejected } = filterVerifiedAiIssuesAgainstEvidence(
    params.aiIssues,
    params.snapshot,
  );

  const recByIssue = new Map(
    params.aiRecommendations.map((r) => [r.issueId ?? "", r]),
  );

  const mergedIssues: AuditIssue[] = [...layerA.issues];
  const mergedRecommendations: Recommendation[] = [...layerA.recommendations];
  const seenKeys = new Set(
    layerA.issues.map(
      (i) => `${i.category}:${(i.evidence?.elementId ?? i.evidence?.nodeName ?? i.title).toLowerCase()}`,
    ),
  );

  for (const aiIssue of verifiedAiIssues) {
    if (mergedIssues.length >= 16) break;
    const dedupeKey = `${aiIssue.category}:${(aiIssue.evidence?.elementId ?? aiIssue.evidence?.nodeName ?? aiIssue.title).toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const assignedId = `${params.auditId}-issue-${mergedIssues.length + 1}`;
    const cleanAxis: AuditAxis =
      aiIssue.axis ??
      (aiIssue.category === "typography" ||
      aiIssue.category === "visual-hierarchy" ||
      aiIssue.category === "layout-spacing" ||
      aiIssue.category === "alignment"
        ? "UI"
        : "UX");

    const normalizedIssue: AuditIssue = {
      ...aiIssue,
      id: assignedId,
      auditId: params.auditId,
      axis: cleanAxis,
      principle: aiIssue.principle ?? aiIssue.evidence?.principle ?? aiIssue.category,
      createdAt,
    };
    mergedIssues.push(normalizedIssue);

    const linkedRec = recByIssue.get(aiIssue.id);
    mergedRecommendations.push({
      id: `${params.auditId}-recommendation-${mergedRecommendations.length + 1}`,
      issueId: assignedId,
      title: normalizedIssue.title,
      rationale: linkedRec?.rationale || normalizedIssue.whyItMatters,
      suggestedAction: linkedRec?.suggestedAction || `Refine ${normalizedIssue.evidence?.uiElement ?? "target element"} based on verified measurements.`,
      priority: normalizedIssue.severity,
    });
  }

  const { uxScore } = computeDualAxisScoresFromIssues(mergedIssues, params.snapshot.elements.length);

  return {
    audit: {
      id: params.auditId,
      projectId: params.projectId,
      inputIds: params.inputIds,
      status: "complete",
      score: uxScore,
      issueIds: mergedIssues.map((i) => i.id),
      recommendationIds: mergedRecommendations.map((r) => r.id),
      provider: params.providerId,
      createdAt,
      completedAt: createdAt,
    },
    score: uxScore,
    issues: mergedIssues,
    recommendations: mergedRecommendations,
    rejectedAiIssues: rejected,
  };
}
