import type { Alignment, EditableElement, EditorDocument, ElementType } from "../domain/editor.ts";

export type ExtractedElementRole =
  | "nav"
  | "hero"
  | "heading"
  | "paragraph"
  | "cta"
  | "card"
  | "form"
  | "footer"
  | "image"
  | "control"
  | "section";

export interface RawExtractedDomElement {
  id: string;
  tag: string;
  role: ExtractedElementRole;
  type: ElementType;
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  backgroundColor?: string;
  borderRadius?: number;
  padding?: number;
  borderColor?: string;
  alignment?: Alignment;
}

export interface RawExtractedDomSnapshot {
  url: string;
  title?: string;
  viewportWidth: number;
  viewportHeight: number;
  scrollHeight: number;
  backgroundColor: string;
  elements: RawExtractedDomElement[];
}

export interface WebsiteDomReconstructionResult {
  supported: boolean;
  source: "website-dom" | "website-raster";
  confidence: number;
  document?: EditorDocument;
  reason?: string;
}

const NAMED_COLORS: Record<string, string> = {
  white: "#ffffff",
  black: "#000000",
  red: "#ef4444",
  green: "#22c55e",
  blue: "#3b82f6",
  gray: "#64748b",
  grey: "#64748b",
  slate: "#475569",
};

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

/**
 * Normalizes CSS colors (rgb/rgba/hex/named) into safe hex strings or "transparent".
 */
export function normalizeCssColorToHex(raw: string | undefined, fallback: string): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return fallback;
  if (trimmed === "transparent" || trimmed === "rgba(0, 0, 0, 0)") {
    return "transparent";
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed.split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (trimmed in NAMED_COLORS) return NAMED_COLORS[trimmed];

  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/);
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if (alpha <= 0.05) return "transparent";
    return `#${toHexByte(Number(rgbMatch[1]))}${toHexByte(Number(rgbMatch[2]))}${toHexByte(Number(rgbMatch[3]))}`;
  }

  return fallback;
}

function sanitizeVisibleText(value: string | undefined, maxLen = 240): string | undefined {
  if (!value || typeof value !== "string") return undefined;
  const cleaned = value
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : undefined;
}

function clampFinite(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizeDomId(rawId: string, index: number): string {
  const safe = rawId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  return safe || `dom-el-${index + 1}`;
}

/**
 * Converts a safe, static Chromium-extracted DOM & computed-style snapshot
 * into a canonical editable EditorDocument (`source: "website-dom"`).
 * Falls back honestly to `"website-raster"` when fewer than 2 structured elements exist.
 */
export function reconstructEditorDocumentFromDom(
  snapshot: RawExtractedDomSnapshot | null | undefined,
  options: { projectId: string; designInputId?: string },
): WebsiteDomReconstructionResult {
  if (!snapshot || !Array.isArray(snapshot.elements)) {
    return {
      supported: false,
      source: "website-raster",
      confidence: 0,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }

  const width = clampFinite(snapshot.viewportWidth, 280, 3840, 1440);
  const height = clampFinite(Math.max(snapshot.viewportHeight || 0, snapshot.scrollHeight || 0), 320, 18000, 900);
  const normalizedBg = normalizeCssColorToHex(snapshot.backgroundColor, "#ffffff");
  const rootBg = normalizedBg === "transparent" ? "#ffffff" : normalizedBg;

  const seenIds = new Set<string>();
  const elements: EditableElement[] = [];
  const elementRoles: Record<string, string> = {};
  const borderColors: Record<string, string> = {};
  const sourceTags: Record<string, string> = {};

  for (let idx = 0; idx < snapshot.elements.length && elements.length < 60; idx += 1) {
    const raw = snapshot.elements[idx];
    if (!raw || raw.width < 12 || raw.height < 12) continue;

    const cleanText = sanitizeVisibleText(raw.text, 240);
    if ((raw.type === "text" || raw.type === "button") && !cleanText) {
      continue;
    }

    let id = sanitizeDomId(raw.id, idx);
    while (seenIds.has(id)) {
      id = `${id}_${idx}`;
    }
    seenIds.add(id);

    const alignment: Alignment =
      raw.alignment === "center" || raw.alignment === "right" ? raw.alignment : "left";

    const element: EditableElement = {
      id,
      type: raw.type,
      ...(cleanText ? { text: cleanText } : raw.type === "input" ? { text: "Email or input field" } : raw.type === "image" ? { text: "Image media block" } : {}),
      x: clampFinite(raw.x, 0, width, 0),
      y: clampFinite(raw.y, 0, height, 0),
      width: clampFinite(raw.width, 16, width, 200),
      height: clampFinite(raw.height, 16, 1200, 40),
      ...(raw.fontSize !== undefined ? { fontSize: clampFinite(raw.fontSize, 11, 72, 16) } : {}),
      ...(raw.fontWeight !== undefined ? { fontWeight: clampFinite(raw.fontWeight, 300, 900, 400) } : {}),
      ...(raw.color ? { color: normalizeCssColorToHex(raw.color, "#111622") } : {}),
      ...(raw.backgroundColor ? { backgroundColor: normalizeCssColorToHex(raw.backgroundColor, "transparent") } : {}),
      ...(raw.borderRadius !== undefined ? { borderRadius: clampFinite(raw.borderRadius, 0, 64, 8) } : {}),
      ...(raw.padding !== undefined ? { padding: clampFinite(raw.padding, 0, 64, 12) } : {}),
      alignment,
    };

    elements.push(element);
    elementRoles[id] = raw.role;
    sourceTags[id] = raw.tag.toLowerCase().slice(0, 24);
    if (raw.borderColor) {
      const hexBorder = normalizeCssColorToHex(raw.borderColor, "");
      if (hexBorder && hexBorder !== "transparent") {
        borderColors[id] = hexBorder;
      }
    }
  }

  const interactiveOrTextCount = elements.filter(
    (el) => el.type === "text" || el.type === "button" || el.type === "input",
  ).length;

  if (elements.length < 2 || interactiveOrTextCount < 1) {
    return {
      supported: false,
      source: "website-raster",
      confidence: 0.15,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }

  const safeTitle = sanitizeVisibleText(snapshot.title, 140);
  const hasCta = elements.some((el) => el.type === "button");
  const hasNav = Object.values(elementRoles).includes("nav");
  const confidence = Math.min(0.95, Number((0.55 + Math.min(0.25, elements.length * 0.025) + (hasCta ? 0.08 : 0) + (hasNav ? 0.05 : 0)).toFixed(2)));

  const safeProj = options.projectId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32) || "project";
  const document: EditorDocument = {
    id: `doc-web-${safeProj}-${Date.now()}`,
    width,
    height,
    backgroundColor: rootBg,
    source: "website-dom",
    ...(options.designInputId ? { sourceDesignInputId: options.designInputId } : {}),
    reconstruction: {
      source: "website-dom",
      confidence,
      extractedElementCount: elements.length,
      method: "playwright-computed-dom",
      ...(safeTitle ? { pageTitle: safeTitle } : {}),
      pageUrl: snapshot.url,
      elementRoles,
      borderColors,
      sourceTags,
    },
    elements,
  };

  return {
    supported: true,
    source: "website-dom",
    confidence,
    document,
  };
}
