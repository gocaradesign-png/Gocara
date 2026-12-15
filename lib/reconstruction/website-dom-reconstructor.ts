import type {
  Alignment,
  CapturedWebsiteHtmlSnapshot,
  EditableElement,
  EditorDocument,
  ElementType,
} from "../domain/editor.ts";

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
  backdropColor?: string;
  parentId?: string;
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
  capturedHtmlSnapshot?: CapturedWebsiteHtmlSnapshot;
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

function linearToSrgbByte(linear: number): number {
  const clamped = Math.max(0, Math.min(1, linear));
  const srgb =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

function oklabToHex(L: number, a: number, b: number): string {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = linearToSrgbByte(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = linearToSrgbByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = linearToSrgbByte(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);

  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(bl)}`;
}

/**
 * Normalizes CSS colors (rgb/rgba/hex/oklch/oklab/named) into safe hex strings or "transparent".
 */
export function normalizeCssColorToHex(raw: string | undefined, fallback: string): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return fallback;
  if (trimmed === "transparent" || trimmed === "none" || trimmed === "rgba(0, 0, 0, 0)") {
    return "transparent";
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{8}$/i.test(trimmed)) {
    const alpha = parseInt(trimmed.slice(7, 9), 16) / 255;
    return alpha <= 0.05 ? "transparent" : trimmed.slice(0, 7);
  }
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed.split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^#[0-9a-f]{4}$/i.test(trimmed)) {
    const [, r, g, b, a] = trimmed.split("");
    const alpha = parseInt(`${a}${a}`, 16) / 255;
    return alpha <= 0.05 ? "transparent" : `#${r}${r}${g}${g}${b}${b}`;
  }
  if (trimmed in NAMED_COLORS) return NAMED_COLORS[trimmed];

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
    if (Number.isFinite(alpha) && alpha <= 0.05) return "transparent";
    return `#${toHexByte(Number(rgbMatch[1]))}${toHexByte(Number(rgbMatch[2]))}${toHexByte(Number(rgbMatch[3]))}`;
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
    if (Number.isFinite(alpha) && alpha <= 0.05) return "transparent";
    return `#${toHexByte(Number(rgbSpaceMatch[1]))}${toHexByte(Number(rgbSpaceMatch[2]))}${toHexByte(Number(rgbSpaceMatch[3]))}`;
  }

  const oklchMatch = trimmed.match(
    /^oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?(?:\s*\/\s*([\d.]+%?))?\s*\)$/,
  );
  if (oklchMatch) {
    const rawL = oklchMatch[1]!;
    const L = rawL.endsWith("%") ? parseFloat(rawL) / 100 : parseFloat(rawL);
    const C = parseFloat(oklchMatch[2]!);
    const H = (parseFloat(oklchMatch[3]!) * Math.PI) / 180;
    const rawAlpha = oklchMatch[4];
    const alpha = rawAlpha
      ? rawAlpha.endsWith("%")
        ? parseFloat(rawAlpha) / 100
        : parseFloat(rawAlpha)
      : 1;
    if (alpha <= 0.05) return "transparent";
    if (Number.isFinite(L) && Number.isFinite(C) && Number.isFinite(H)) {
      return oklabToHex(L, C * Math.cos(H), C * Math.sin(H));
    }
  }

  const oklabMatch = trimmed.match(
    /^oklab\(\s*([+-]?[\d.]+%?)\s+([+-]?[\d.]+)\s+([+-]?[\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/,
  );
  if (oklabMatch) {
    const rawL = oklabMatch[1]!;
    const L = rawL.endsWith("%") ? parseFloat(rawL) / 100 : parseFloat(rawL);
    const a = parseFloat(oklabMatch[2]!);
    const b = parseFloat(oklabMatch[3]!);
    const rawAlpha = oklabMatch[4];
    const alpha = rawAlpha
      ? rawAlpha.endsWith("%")
        ? parseFloat(rawAlpha) / 100
        : parseFloat(rawAlpha)
      : 1;
    if (alpha <= 0.05) return "transparent";
    if (Number.isFinite(L) && Number.isFinite(a) && Number.isFinite(b)) {
      return oklabToHex(L, a, b);
    }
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
  const elementBackdrops: Record<string, string> = {};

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
    if (raw.backdropColor) {
      const hexBackdrop = normalizeCssColorToHex(raw.backdropColor, "");
      if (hexBackdrop && hexBackdrop !== "transparent") {
        elementBackdrops[id] = hexBackdrop;
      }
    } else if (raw.parentId) {
      const rawById = new Map(snapshot.elements.map((item) => [item.id, item]));
      const visited = new Set<string>([raw.id]);
      let curParentId: string | undefined = raw.parentId;
      while (curParentId && !visited.has(curParentId)) {
        visited.add(curParentId);
        const ancestor = rawById.get(curParentId);
        if (!ancestor) break;
        const ancestorBg = normalizeCssColorToHex(ancestor.backgroundColor, "");
        if (ancestorBg && ancestorBg !== "transparent") {
          elementBackdrops[id] = ancestorBg;
          break;
        }
        curParentId = ancestor.parentId;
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

function sanitizeClassTokens(value: string | undefined): string | undefined {
  if (!value || typeof value !== "string") return undefined;
  const cleaned = value.replace(/[^a-zA-Z0-9_:\-/\[\]\s.]/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
  return cleaned || undefined;
}

function sanitizeInlineStyleAttr(value: string | undefined): string | undefined {
  if (!value || typeof value !== "string") return undefined;
  const cleaned = value
    .replace(/<\/?style/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/vbscript:/gi, "")
    .replace(/url\(\s*['"]?(?:javascript:|vbscript:|data:text\/html)[^)]*\)/gi, "none")
    .trim()
    .slice(0, 4000);
  return cleaned || undefined;
}

function sanitizeCapturedCss(value: string | undefined): string {
  if (!value || typeof value !== "string") return "";
  return value
    .replace(/<\/style/gi, "")
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/@import\b[^;]+;/gi, "")
    .replace(/expression\s*\(/gi, "/*blocked*/(")
    .replace(/-moz-binding\s*:[^;}]+;?/gi, "")
    .replace(/behavior\s*:[^;}]+;?/gi, "")
    .slice(0, 650_000);
}

function sanitizeCapturedBodyHtml(value: string | undefined): string {
  if (!value || typeof value !== "string") return "";
  return value
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "")
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, "")
    .replace(/<(?:object|embed|meta)\b[^>]*>/gi, "")
    .replace(/<\/(?:object|embed)>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src|poster|xlink:href)\s*=\s*(['"])\s*(?:javascript:|vbscript:|data:text\/html)[^'"]*\2/gi, '$1="#"')
    .slice(0, 950_000);
}

function sanitizeCapturedWebsiteSnapshot(
  raw: CapturedWebsiteHtmlSnapshot | undefined,
): CapturedWebsiteHtmlSnapshot | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const bodyHtml = sanitizeCapturedBodyHtml(raw.bodyHtml);
  if (!bodyHtml.trim()) return undefined;
  const cssText = sanitizeCapturedCss(raw.cssText);
  const htmlClass = sanitizeClassTokens(raw.htmlClass);
  const bodyClass = sanitizeClassTokens(raw.bodyClass);
  const htmlStyle = sanitizeInlineStyleAttr(raw.htmlStyle);
  const bodyStyle = sanitizeInlineStyleAttr(raw.bodyStyle);

  return {
    ...(htmlClass ? { htmlClass } : {}),
    ...(bodyClass ? { bodyClass } : {}),
    ...(htmlStyle ? { htmlStyle } : {}),
    ...(bodyStyle ? { bodyStyle } : {}),
    cssText,
    bodyHtml,
  };
}

  const safeTitle = sanitizeVisibleText(snapshot.title, 140);
  const capturedWebsiteSnapshot = sanitizeCapturedWebsiteSnapshot(snapshot.capturedHtmlSnapshot);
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
      ...(Object.keys(elementBackdrops).length > 0 ? { elementBackdrops } : {}),
      ...(capturedWebsiteSnapshot ? { capturedWebsiteSnapshot } : {}),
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
