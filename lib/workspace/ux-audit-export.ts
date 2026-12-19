import type {
  EditorDocument,
  EditorDocumentSource,
} from "../domain/editor.ts";
import type {
  DesignArtifactSnapshot,
  DesignValidationReport,
} from "./dual-pane-helpers.ts";

export const UX_AUDIT_EXPORT_FORMATS = [
  "html-css",
  "react-css",
  "react-tailwind",
  "nextjs-ts",
  "flutter-dart",
  "android-xml",
] as const;

export type UxAuditExportFormat = (typeof UX_AUDIT_EXPORT_FORMATS)[number];

export interface UxAuditExportFormatMeta {
  id: UxAuditExportFormat;
  label: string;
  description: string;
  fileNames: string[];
}

export const UX_AUDIT_EXPORT_FORMAT_OPTIONS: UxAuditExportFormatMeta[] = [
  {
    id: "html-css",
    label: "HTML + CSS",
    description: "For standard HTML/CSS projects.",
    fileNames: ["index.html", "styles.css"],
  },
  {
    id: "react-css",
    label: "React + CSS",
    description: "For React projects using regular CSS.",
    fileNames: ["Screen.tsx", "Screen.css"],
  },
  {
    id: "react-tailwind",
    label: "React + Tailwind CSS",
    description: "For React projects using Tailwind CSS.",
    fileNames: ["Page.tsx"],
  },
  {
    id: "nextjs-ts",
    label: "Next.js + TypeScript",
    description: "For Next.js App Router projects using TSX and CSS.",
    fileNames: ["app/page.tsx", "app/globals.css"],
  },
  {
    id: "flutter-dart",
    label: "Flutter + Dart",
    description: "For Flutter applications.",
    fileNames: ["lib/main.dart"],
  },
  {
    id: "android-xml",
    label: "Android XML",
    description: "For Android layouts.",
    fileNames: ["activity_main.xml", "colors.xml", "dimens.xml"],
  },
];

export interface UxAuditExportFile {
  path: string;
  language: "html" | "css" | "tsx" | "dart" | "xml";
  label: string;
  content: string;
}

export interface UxAuditExportResult {
  allowed: boolean;
  reason?: string;
  format: UxAuditExportFormat;
  formatLabel: string;
  source?: EditorDocumentSource;
  validatedIndicator?: "Generated from validated design";
  snapshotId?: string;
  revision?: number;
  files: UxAuditExportFile[];
  limitations: string[];
}

interface NormalizedButtonSpec {
  id: string;
  classKey: string;
  text: string;
  backgroundColor: string;
  color: string;
  height: number;
  width: number;
  padding: number;
  borderRadius: number;
  fontSize: number;
  fontWeight: number;
}

interface NormalizedTextSpec {
  id: string;
  classKey: string;
  tag: "h1" | "h2" | "p";
  text: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  alignment: "left" | "center" | "right";
}

interface NormalizedContainerSpec {
  id: string;
  text: string;
  backgroundColor: string;
  color: string;
  padding: number;
  borderRadius: number;
}

interface NormalizedInputSpec {
  id: string;
  text: string;
  height: number;
  borderRadius: number;
  backgroundColor: string;
  color: string;
}

interface NormalizedImageSpec {
  id: string;
  text: string;
  height: number;
  borderRadius: number;
}

interface NormalizedDesignSpec {
  componentName: string;
  title: string;
  source: EditorDocumentSource;
  surfaceBg: string;
  isLightSurface: boolean;
  defaultInk: string;
  mutedBorder: string;
  cardBg: string;
  cardPadding: number;
  cardRadius: number;
  navBar?: NormalizedContainerSpec;
  texts: NormalizedTextSpec[];
  inputs: NormalizedInputSpec[];
  images: NormalizedImageSpec[];
  buttons: NormalizedButtonSpec[];
  extraContainers: NormalizedContainerSpec[];
  limitations: string[];
}

function normalizeHex(value: string | undefined, fallback: string, warnings: string[], label: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return (
      "#" +
      trimmed
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
        .toLowerCase()
    );
  }
  if (/^#[0-9a-f]{8}$/i.test(trimmed)) return trimmed.slice(0, 7).toLowerCase();
  if (trimmed.toLowerCase() === "transparent") return fallback;
  warnings.push(`Normalized non-hex ${label} "${trimmed}" to ${fallback}.`);
  return fallback;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 >= 0.55;
}

function clampDim(value: number | undefined, fallback: number, min: number, max: number, warnings: string[], label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  if (value < min || value > max) {
    const clamped = Math.max(min, Math.min(max, Math.round(value)));
    warnings.push(`Clamped out-of-range ${label} (${value}) to ${clamped}px.`);
    return clamped;
  }
  return Math.round(value);
}

function toSafeComponentName(title: string): string {
  const clean = title
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");
  return clean && /^[A-Za-z]/.test(clean) ? clean : "ApprovedUxScreen";
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeDartString(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("$", "\\$")
    .replaceAll("\n", " ");
}

function toDartColor(hex: string): string {
  return `Color(0xFF${hex.replace("#", "").toUpperCase()})`;
}

function tailHexClass(prefix: "bg" | "text", hex: string): string {
  return `${prefix}-[${hex}]`;
}

function extractNormalizedDesignSpec(
  document: EditorDocument,
  componentTitle: string,
  format: UxAuditExportFormat,
): NormalizedDesignSpec {
  const warnings: string[] = [];
  const source: EditorDocumentSource = document.source ?? "manual";
  const surfaceBg = normalizeHex(document.backgroundColor, "#ffffff", warnings, "document background");
  const isLightSurface = isLightHex(surfaceBg);
  const defaultInk = isLightSurface ? "#111622" : "#f8fafc";
  const mutedBorder = isLightSurface ? "#e6e3da" : "#334155";
  const defaultCardBg = isLightSurface ? "#f8faf8" : "#1e293b";

  const nonRoot = document.elements.filter((el) => el.id !== "figma-root-frame");
  const roles = document.reconstruction?.elementRoles ?? {};
  const containers = nonRoot.filter((el) => el.type === "container");
  const navEl = containers.find((el) => roles[el.id] === "nav");
  const contentContainers = containers.filter((el) => el.id !== navEl?.id);
  const primaryContainer = contentContainers[0];

  const cardBg = normalizeHex(primaryContainer?.backgroundColor, defaultCardBg, warnings, "card background");
  const cardPadding = clampDim(primaryContainer?.padding, 24, 0, 128, warnings, "card padding");
  const cardRadius = clampDim(primaryContainer?.borderRadius, 12, 0, 64, warnings, "card border radius");

  const texts: NormalizedTextSpec[] = nonRoot
    .filter((el) => el.type === "text")
    .slice(0, 8)
    .map((el, idx) => {
      const fontSize = clampDim(el.fontSize, idx === 0 ? 28 : 16, 10, 96, warnings, `text[${idx}].fontSize`);
      const rawWeight = el.fontWeight ?? (fontSize >= 24 ? 700 : 400);
      const fontWeight = Math.min(900, Math.max(100, Math.round(rawWeight / 100) * 100));
      const color = normalizeHex(el.color, defaultInk, warnings, `text[${idx}].color`);
      const alignment: "left" | "center" | "right" =
        el.alignment === "center" || el.alignment === "right" ? el.alignment : "left";
      return {
        id: el.id,
        classKey: `gc-text-${idx + 1}`,
        tag: idx === 0 && fontSize >= 24 ? "h1" : fontSize >= 22 ? "h2" : "p",
        text: el.text?.trim() || "Section Content",
        fontSize,
        fontWeight,
        color,
        alignment,
      };
    });

  const inputs: NormalizedInputSpec[] = nonRoot
    .filter((el) => el.type === "input")
    .slice(0, 4)
    .map((el, idx) => ({
      id: el.id,
      text: el.text?.trim() || "Enter value",
      height: clampDim(el.height, 42, 32, 96, warnings, `input[${idx}].height`),
      borderRadius: clampDim(el.borderRadius, 8, 0, 32, warnings, `input[${idx}].borderRadius`),
      backgroundColor: normalizeHex(el.backgroundColor, "#ffffff", warnings, `input[${idx}].bg`),
      color: normalizeHex(el.color, "#111622", warnings, `input[${idx}].color`),
    }));

  const images: NormalizedImageSpec[] = nonRoot
    .filter((el) => el.type === "image")
    .slice(0, 4)
    .map((el, idx) => ({
      id: el.id,
      text: el.text?.trim() || `Media Container ${idx + 1}`,
      height: clampDim(el.height, 140, 48, 600, warnings, `image[${idx}].height`),
      borderRadius: clampDim(el.borderRadius, 12, 0, 48, warnings, `image[${idx}].borderRadius`),
    }));

  const rawButtons = nonRoot.filter((el) => el.type === "button");
  const buttons: NormalizedButtonSpec[] = rawButtons.slice(0, 6).map((el, idx) => ({
    id: el.id,
    classKey: `gc-btn-${idx + 1}`,
    text: el.text?.trim() || "Continue",
    backgroundColor: normalizeHex(el.backgroundColor, "#111622", warnings, `button[${idx}].bg`),
    color: normalizeHex(el.color, "#ffffff", warnings, `button[${idx}].color`),
    height: clampDim(el.height, 44, 24, 120, warnings, `button[${idx}].height`),
    width: clampDim(el.width, 180, 64, 800, warnings, `button[${idx}].width`),
    padding: clampDim(el.padding, 12, 4, 64, warnings, `button[${idx}].padding`),
    borderRadius: clampDim(el.borderRadius, 10, 0, 48, warnings, `button[${idx}].radius`),
    fontSize: clampDim(el.fontSize, 15, 11, 48, warnings, `button[${idx}].fontSize`),
    fontWeight: Math.min(900, Math.max(400, Math.round((el.fontWeight ?? 600) / 100) * 100)),
  }));

  const extraContainers: NormalizedContainerSpec[] = contentContainers.slice(1, 5).map((el, idx) => ({
    id: el.id,
    text: el.text?.trim() || `Content Section ${idx + 2}`,
    backgroundColor: normalizeHex(el.backgroundColor, defaultCardBg, warnings, `container[${idx}].bg`),
    color: normalizeHex(el.color, defaultInk, warnings, `container[${idx}].color`),
    padding: clampDim(el.padding, 20, 0, 128, warnings, `container[${idx}].padding`),
    borderRadius: clampDim(el.borderRadius, 12, 0, 48, warnings, `container[${idx}].radius`),
  }));

  const navBar: NormalizedContainerSpec | undefined = navEl
    ? {
        id: navEl.id,
        text: navEl.text?.trim() || componentTitle,
        backgroundColor: normalizeHex(navEl.backgroundColor, surfaceBg, warnings, "nav.bg"),
        color: normalizeHex(navEl.color, defaultInk, warnings, "nav.color"),
        padding: clampDim(navEl.padding, 14, 0, 64, warnings, "nav.padding"),
        borderRadius: clampDim(navEl.borderRadius, 10, 0, 32, warnings, "nav.radius"),
      }
    : undefined;

  const limitations: string[] = [];
  if (
    source === "screenshot-reconstruction" ||
    source === "website-raster" ||
    format === "flutter-dart" ||
    format === "android-xml"
  ) {
    limitations.push("Some implementation details were inferred from the available design representation.");
  }
  if (source === "screenshot-reconstruction") {
    limitations.push(
      "Screenshot inputs export from reconstructed visual blocks rather than guaranteed OCR text or original source files.",
    );
  }
  if (source === "website-raster") {
    limitations.push(
      "Website raster fallback does not contain extracted DOM structure; layout tokens were derived from the captured frame.",
    );
  }
  if (source === "website-dom") {
    limitations.push(
      "Generated from the validated website DOM reconstruction. Integrate these files into your codebase; Gocara does not alter live production sites directly.",
    );
  }
  for (const w of warnings.slice(0, 3)) {
    limitations.push(w);
  }

  return {
    componentName: toSafeComponentName(componentTitle),
    title: componentTitle.trim() || "Approved UX Design",
    source,
    surfaceBg,
    isLightSurface,
    defaultInk,
    mutedBorder,
    cardBg,
    cardPadding,
    cardRadius,
    navBar,
    texts,
    inputs,
    images,
    buttons,
    extraContainers,
    limitations,
  };
}

function buildSharedCss(spec: NormalizedDesignSpec): string {
  const lines: string[] = [
    `:root {`,
    `  --gc-surface-bg: ${spec.surfaceBg};`,
    `  --gc-ink: ${spec.defaultInk};`,
    `  --gc-border: ${spec.mutedBorder};`,
    `  --gc-card-bg: ${spec.cardBg};`,
    `  --gc-card-padding: ${spec.cardPadding}px;`,
    `  --gc-card-radius: ${spec.cardRadius}px;`,
    `}`,
    ``,
    `.gc-screen {`,
    `  margin: 0 auto;`,
    `  max-width: 960px;`,
    `  min-height: 100%;`,
    `  padding: 32px 24px;`,
    `  background-color: var(--gc-surface-bg);`,
    `  color: var(--gc-ink);`,
    `  font-family: Inter, system-ui, -apple-system, sans-serif;`,
    `  display: flex;`,
    `  flex-direction: column;`,
    `  gap: 20px;`,
    `  box-sizing: border-box;`,
    `}`,
  ];

  if (spec.navBar) {
    lines.push(
      ``,
      `.gc-nav {`,
      `  display: flex;`,
      `  align-items: center;`,
      `  justify-content: space-between;`,
      `  padding: ${spec.navBar.padding}px 18px;`,
      `  border-radius: ${spec.navBar.borderRadius}px;`,
      `  background-color: ${spec.navBar.backgroundColor};`,
      `  color: ${spec.navBar.color};`,
      `  border: 1px solid var(--gc-border);`,
      `  font-size: 14px;`,
      `  font-weight: 600;`,
      `}`,
    );
  }

  lines.push(
    ``,
    `.gc-stack {`,
    `  display: flex;`,
    `  flex-direction: column;`,
    `  gap: 10px;`,
    `}`,
  );

  for (const txt of spec.texts) {
    lines.push(
      ``,
      `.${txt.classKey} {`,
      `  margin: 0;`,
      `  font-size: ${txt.fontSize}px;`,
      `  font-weight: ${txt.fontWeight};`,
      `  line-height: ${txt.fontSize >= 24 ? "1.2" : "1.55"};`,
      `  color: ${txt.color};`,
      `  text-align: ${txt.alignment};`,
      `}`,
    );
  }

  if (spec.inputs.length > 0) {
    lines.push(
      ``,
      `.gc-form-grid {`,
      `  display: grid;`,
      `  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));`,
      `  gap: 12px;`,
      `}`,
      `.gc-input {`,
      `  min-height: ${spec.inputs[0]!.height}px;`,
      `  padding: 10px 14px;`,
      `  border-radius: ${spec.inputs[0]!.borderRadius}px;`,
      `  border: 1px solid var(--gc-border);`,
      `  background-color: ${spec.inputs[0]!.backgroundColor};`,
      `  color: ${spec.inputs[0]!.color};`,
      `  font-size: 14px;`,
      `}`,
    );
  }

  if (spec.images.length > 0) {
    lines.push(
      ``,
      `.gc-media-grid {`,
      `  display: grid;`,
      `  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));`,
      `  gap: 14px;`,
      `}`,
      `.gc-media-box {`,
      `  min-height: ${spec.images[0]!.height}px;`,
      `  border-radius: ${spec.images[0]!.borderRadius}px;`,
      `  border: 1px dashed var(--gc-border);`,
      `  display: flex;`,
      `  align-items: center;`,
      `  justify-content: center;`,
      `  padding: 16px;`,
      `  font-size: 13px;`,
      `}`,
    );
  }

  lines.push(
    ``,
    `.gc-card {`,
    `  background-color: var(--gc-card-bg);`,
    `  border: 1px solid var(--gc-border);`,
    `  border-radius: var(--gc-card-radius);`,
    `  padding: var(--gc-card-padding);`,
    `}`,
    ``,
    `.gc-actions {`,
    `  display: flex;`,
    `  flex-wrap: wrap;`,
    `  align-items: center;`,
    `  gap: 12px;`,
    `}`,
    ``,
    `.gc-btn {`,
    `  display: inline-flex;`,
    `  align-items: center;`,
    `  justify-content: center;`,
    `  border: none;`,
    `  cursor: pointer;`,
    `}`,
  );

  for (const btn of spec.buttons) {
    lines.push(
      ``,
      `.${btn.classKey} {`,
      `  min-height: ${btn.height}px;`,
      `  padding: ${btn.padding}px ${Math.max(18, btn.padding + 8)}px;`,
      `  border-radius: ${btn.borderRadius}px;`,
      `  background-color: ${btn.backgroundColor};`,
      `  color: ${btn.color};`,
      `  font-size: ${btn.fontSize}px;`,
      `  font-weight: ${btn.fontWeight};`,
      `}`,
    );
  }

  spec.extraContainers.forEach((c, idx) => {
    lines.push(
      ``,
      `.gc-section-${idx + 2} {`,
      `  background-color: ${c.backgroundColor};`,
      `  color: ${c.color};`,
      `  border: 1px solid var(--gc-border);`,
      `  border-radius: ${c.borderRadius}px;`,
      `  padding: ${c.padding}px;`,
      `  font-size: 14px;`,
      `}`,
    );
  });

  lines.push(
    ``,
    `@media (max-width: 640px) {`,
    `  .gc-screen { padding: 20px 14px; gap: 14px; }`,
    `  .gc-actions { flex-direction: column; align-items: stretch; }`,
    `  .gc-btn { width: 100%; }`,
    `}`,
  );

  return lines.join("\n");
}

function buildMarkupBody(spec: NormalizedDesignSpec, mode: "html" | "jsx", indent = "  "): string {
  const classAttr = mode === "jsx" ? "className" : "class";
  const out: string[] = [];
  out.push(`${indent}<main ${classAttr}="gc-screen">`);
  if (spec.navBar) {
    out.push(`${indent}  <header ${classAttr}="gc-nav">${mode === "jsx" ? escapeHtml(spec.navBar.text) : escapeHtml(spec.navBar.text)}</header>`);
  }
  if (spec.texts.length > 0) {
    out.push(`${indent}  <section ${classAttr}="gc-stack">`);
    for (const t of spec.texts) {
      out.push(`${indent}    <${t.tag} ${classAttr}="${t.classKey}">${escapeHtml(t.text)}</${t.tag}>`);
    }
    out.push(`${indent}  </section>`);
  }
  if (spec.inputs.length > 0) {
    out.push(`${indent}  <section ${classAttr}="gc-form-grid">`);
    for (const inp of spec.inputs) {
      if (mode === "jsx") {
        out.push(`${indent}    <input type="text" readOnly defaultValue="${escapeHtml(inp.text)}" ${classAttr}="gc-input" />`);
      } else {
        out.push(`${indent}    <input type="text" readonly value="${escapeHtml(inp.text)}" ${classAttr}="gc-input" />`);
      }
    }
    out.push(`${indent}  </section>`);
  }
  if (spec.images.length > 0) {
    out.push(`${indent}  <section ${classAttr}="gc-media-grid">`);
    for (const img of spec.images) {
      out.push(`${indent}    <div ${classAttr}="gc-media-box">${escapeHtml(img.text)}</div>`);
    }
    out.push(`${indent}  </section>`);
  }
  out.push(`${indent}  <section ${classAttr}="gc-card">`);
  out.push(`${indent}    <div ${classAttr}="gc-actions">`);
  if (spec.buttons.length > 0) {
    for (const btn of spec.buttons) {
      out.push(`${indent}      <button type="button" ${classAttr}="gc-btn ${btn.classKey}">${escapeHtml(btn.text)}</button>`);
    }
  } else {
    out.push(`${indent}      <button type="button" ${classAttr}="gc-btn">Continue</button>`);
  }
  out.push(`${indent}    </div>`);
  out.push(`${indent}  </section>`);
  spec.extraContainers.forEach((c, idx) => {
    out.push(`${indent}  <section ${classAttr}="gc-section-${idx + 2}">${escapeHtml(c.text)}</section>`);
  });
  out.push(`${indent}</main>`);
  return out.join("\n");
}

function buildTailwindPageTsx(spec: NormalizedDesignSpec, isNextAppRouter: boolean): string {
  const alignMap = { left: "text-left", center: "text-center", right: "text-right" } as const;
  const mainClass = [
    "mx-auto flex min-h-full max-w-4xl flex-col gap-5 rounded-2xl border p-6 sm:p-8",
    `border-[${spec.mutedBorder}]`,
    tailHexClass("bg", spec.surfaceBg),
    tailHexClass("text", spec.defaultInk),
  ].join(" ");

  const cardClass = [
    "border",
    tailHexClass("bg", spec.cardBg),
    `border-[${spec.mutedBorder}]`,
    `p-[${spec.cardPadding}px]`,
    `rounded-[${spec.cardRadius}px]`,
  ].join(" ");

  const lines: string[] = [];
  if (isNextAppRouter) {
    lines.push(
      `import type { Metadata } from "next";`,
      ``,
      `export const metadata: Metadata = {`,
      `  title: "${escapeHtml(spec.title)}",`,
      `};`,
      ``,
    );
  } else {
    lines.push(`import React from "react";`, ``);
  }

  lines.push(`export default function Page() {`, `  return (`, `    <main className="${mainClass}">`);

  if (spec.navBar) {
    lines.push(
      `      <header className="flex items-center justify-between border border-[${spec.mutedBorder}] bg-[${spec.navBar.backgroundColor}] text-[${spec.navBar.color}] p-[${spec.navBar.padding}px] rounded-[${spec.navBar.borderRadius}px] text-sm font-semibold">`,
      `        <span>${escapeHtml(spec.navBar.text)}</span>`,
      `      </header>`,
    );
  }

  if (spec.texts.length > 0) {
    lines.push(`      <section className="flex flex-col gap-2.5">`);
    for (const t of spec.texts) {
      const leading = t.fontSize >= 24 ? "leading-tight" : "leading-relaxed";
      const cls = `m-0 text-[${t.fontSize}px] font-[${t.fontWeight}] ${leading} ${tailHexClass("text", t.color)} ${alignMap[t.alignment]}`;
      lines.push(`        <${t.tag} className="${cls}">${escapeHtml(t.text)}</${t.tag}>`);
    }
    lines.push(`      </section>`);
  }

  if (spec.inputs.length > 0) {
    lines.push(`      <section className="grid gap-3 sm:grid-cols-2">`);
    for (const inp of spec.inputs) {
      lines.push(
        `        <input type="text" readOnly defaultValue="${escapeHtml(inp.text)}" className="min-h-[${inp.height}px] rounded-[${inp.borderRadius}px] border border-[${spec.mutedBorder}] bg-[${inp.backgroundColor}] px-3.5 py-2.5 text-sm text-[${inp.color}]" />`,
      );
    }
    lines.push(`      </section>`);
  }

  if (spec.images.length > 0) {
    lines.push(`      <section className="grid gap-3.5 sm:grid-cols-2">`);
    for (const img of spec.images) {
      lines.push(
        `        <div className="flex min-h-[${img.height}px] items-center justify-center rounded-[${img.borderRadius}px] border border-dashed border-[${spec.mutedBorder}] p-4 text-xs font-medium">${escapeHtml(img.text)}</div>`,
      );
    }
    lines.push(`      </section>`);
  }

  lines.push(`      <section className="${cardClass}">`, `        <div className="flex flex-wrap items-center gap-3">`);
  if (spec.buttons.length > 0) {
    for (const btn of spec.buttons) {
      const btnCls = [
        "inline-flex w-full items-center justify-center transition sm:w-auto",
        `min-h-[${btn.height}px]`,
        `p-[${btn.padding}px]`,
        `px-[${Math.max(18, btn.padding + 8)}px]`,
        `rounded-[${btn.borderRadius}px]`,
        `text-[${btn.fontSize}px]`,
        `font-[${btn.fontWeight}]`,
        tailHexClass("bg", btn.backgroundColor),
        tailHexClass("text", btn.color),
      ].join(" ");
      lines.push(`          <button type="button" className="${btnCls}">`);
      lines.push(`            ${escapeHtml(btn.text)}`);
      lines.push(`          </button>`);
    }
  } else {
    lines.push(
      `          <button type="button" className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-[#111622] px-5 py-2.5 text-sm font-semibold text-[#ffffff]">Continue</button>`,
    );
  }
  lines.push(`        </div>`, `      </section>`);

  for (const extra of spec.extraContainers) {
    lines.push(
      `      <section className="border border-[${spec.mutedBorder}] bg-[${extra.backgroundColor}] text-[${extra.color}] p-[${extra.padding}px] rounded-[${extra.borderRadius}px] text-sm">${escapeHtml(extra.text)}</section>`,
    );
  }

  lines.push(`    </main>`, `  );`, `}`);
  return lines.join("\n");
}

function buildNextGlobalsCss(spec: NormalizedDesignSpec): string {
  return [
    `@import "tailwindcss";`,
    ``,
    `:root {`,
    `  --gc-surface-bg: ${spec.surfaceBg};`,
    `  --gc-ink: ${spec.defaultInk};`,
    `  --gc-card-bg: ${spec.cardBg};`,
    `  --gc-card-padding: ${spec.cardPadding}px;`,
    `  --gc-card-radius: ${spec.cardRadius}px;`,
    `}`,
    ``,
    `body {`,
    `  margin: 0;`,
    `  background-color: var(--gc-surface-bg);`,
    `  color: var(--gc-ink);`,
    `  font-family: Inter, system-ui, -apple-system, sans-serif;`,
    `}`,
  ].join("\n");
}

function buildFlutterMainDart(spec: NormalizedDesignSpec): string {
  const widgetLines: string[] = [];

  if (spec.navBar) {
    widgetLines.push(
      `                  Container(`,
      `                    width: double.infinity,`,
      `                    padding: const EdgeInsets.all(${spec.navBar.padding}.0),`,
      `                    decoration: BoxDecoration(`,
      `                      color: const ${toDartColor(spec.navBar.backgroundColor)},`,
      `                      borderRadius: BorderRadius.circular(${spec.navBar.borderRadius}.0),`,
      `                    ),`,
      `                    child: Text(`,
      `                      "${escapeDartString(spec.navBar.text)}",`,
      `                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: ${toDartColor(spec.navBar.color)}),`,
      `                    ),`,
      `                  ),`,
      `                  const SizedBox(height: 16),`,
    );
  }

  for (const t of spec.texts) {
    const dartAlign =
      t.alignment === "center"
        ? "TextAlign.center"
        : t.alignment === "right"
        ? "TextAlign.right"
        : "TextAlign.left";
    widgetLines.push(
      `                  Text(`,
      `                    "${escapeDartString(t.text)}",`,
      `                    textAlign: ${dartAlign},`,
      `                    style: const TextStyle(`,
      `                      fontSize: ${t.fontSize}.0,`,
      `                      fontWeight: FontWeight.w${t.fontWeight},`,
      `                      color: ${toDartColor(t.color)},`,
      `                    ),`,
      `                  ),`,
      `                  const SizedBox(height: 12),`,
    );
  }

  for (const inp of spec.inputs) {
    widgetLines.push(
      `                  Container(`,
      `                    width: double.infinity,`,
      `                    height: ${inp.height}.0,`,
      `                    padding: const EdgeInsets.symmetric(horizontal: 14),`,
      `                    alignment: Alignment.centerLeft,`,
      `                    decoration: BoxDecoration(`,
      `                      color: const ${toDartColor(inp.backgroundColor)},`,
      `                      borderRadius: BorderRadius.circular(${inp.borderRadius}.0),`,
      `                      border: Border.all(color: const ${toDartColor(spec.mutedBorder)}),`,
      `                    ),`,
      `                    child: Text("${escapeDartString(inp.text)}", style: const TextStyle(color: ${toDartColor(inp.color)}, fontSize: 14)),`,
      `                  ),`,
      `                  const SizedBox(height: 12),`,
    );
  }

  widgetLines.push(
    `                  Container(`,
    `                    width: double.infinity,`,
    `                    padding: const EdgeInsets.all(${spec.cardPadding}.0),`,
    `                    decoration: BoxDecoration(`,
    `                      color: const ${toDartColor(spec.cardBg)},`,
    `                      borderRadius: BorderRadius.circular(${spec.cardRadius}.0),`,
    `                      border: Border.all(color: const ${toDartColor(spec.mutedBorder)}),`,
    `                    ),`,
    `                    child: Wrap(`,
    `                      spacing: 12,`,
    `                      runSpacing: 12,`,
    `                      children: [`,
  );

  for (const btn of spec.buttons) {
    widgetLines.push(
      `                        SizedBox(`,
      `                          height: ${btn.height}.0,`,
      `                          child: ElevatedButton(`,
      `                            onPressed: () {},`,
      `                            style: ElevatedButton.styleFrom(`,
      `                              backgroundColor: const ${toDartColor(btn.backgroundColor)},`,
      `                              foregroundColor: const ${toDartColor(btn.color)},`,
      `                              padding: const EdgeInsets.all(${btn.padding}.0),`,
      `                              shape: RoundedRectangleBorder(`,
      `                                borderRadius: BorderRadius.circular(${btn.borderRadius}.0),`,
      `                              ),`,
      `                            ),`,
      `                            child: Text(`,
      `                              "${escapeDartString(btn.text)}",`,
      `                              style: const TextStyle(fontSize: ${btn.fontSize}.0, fontWeight: FontWeight.w${btn.fontWeight}),`,
      `                            ),`,
      `                          ),`,
      `                        ),`,
    );
  }

  widgetLines.push(
    `                      ],`,
    `                    ),`,
    `                  ),`,
  );

  return [
    `import 'package:flutter/material.dart';`,
    ``,
    `// Generated from validated Gocara design snapshot (${spec.title})`,
    `// Note: Layout hierarchy and styling are mapped to Material widgets cleanly.`,
    `class ${spec.componentName}Page extends StatelessWidget {`,
    `  const ${spec.componentName}Page({super.key});`,
    ``,
    `  @override`,
    `  Widget build(BuildContext context) {`,
    `    return Scaffold(`,
    `      backgroundColor: const ${toDartColor(spec.surfaceBg)},`,
    `      body: SafeArea(`,
    `        child: LayoutBuilder(`,
    `          builder: (context, constraints) {`,
    `            return SingleChildScrollView(`,
    `              padding: const EdgeInsets.all(24.0),`,
    `              child: Center(`,
    `                child: ConstrainedBox(`,
    `                  constraints: const BoxConstraints(maxWidth: 840),`,
    `                  child: Column(`,
    `                    crossAxisAlignment: CrossAxisAlignment.stretch,`,
    `                    children: [`,
    ...widgetLines,
    `                    ],`,
    `                  ),`,
    `                ),`,
    `              ),`,
    `            );`,
    `          },`,
    `        ),`,
    `      ),`,
    `    );`,
    `  }`,
    `}`,
  ].join("\n");
}

function buildAndroidXmlFiles(spec: NormalizedDesignSpec): UxAuditExportFile[] {
  const colorEntries: Array<{ name: string; hex: string }> = [
    { name: "surface_bg", hex: spec.surfaceBg },
    { name: "default_ink", hex: spec.defaultInk },
    { name: "card_bg", hex: spec.cardBg },
  ];
  const dimenEntries: Array<{ name: string; value: string }> = [
    { name: "screen_padding", value: "24dp" },
    { name: "card_padding", value: `${spec.cardPadding}dp` },
    { name: "card_radius", value: `${spec.cardRadius}dp` },
  ];

  const layoutChildren: string[] = [];

  if (spec.navBar) {
    colorEntries.push({ name: "nav_bg", hex: spec.navBar.backgroundColor });
    colorEntries.push({ name: "nav_ink", hex: spec.navBar.color });
    dimenEntries.push({ name: "nav_padding", value: `${spec.navBar.padding}dp` });
    layoutChildren.push(
      `        <TextView`,
      `            android:layout_width="match_parent"`,
      `            android:layout_height="wrap_content"`,
      `            android:background="@color/nav_bg"`,
      `            android:padding="@dimen/nav_padding"`,
      `            android:text="${escapeXml(spec.navBar.text)}"`,
      `            android:textColor="@color/nav_ink"`,
      `            android:textStyle="bold" />`,
    );
  }

  spec.texts.forEach((t, idx) => {
    const colorName = `text_color_${idx + 1}`;
    const sizeName = `text_size_${idx + 1}`;
    colorEntries.push({ name: colorName, hex: t.color });
    dimenEntries.push({ name: sizeName, value: `${t.fontSize}sp` });
    layoutChildren.push(
      `        <TextView`,
      `            android:layout_width="match_parent"`,
      `            android:layout_height="wrap_content"`,
      `            android:layout_marginTop="12dp"`,
      `            android:gravity="${t.alignment === "center" ? "center_horizontal" : t.alignment === "right" ? "end" : "start"}"`,
      `            android:text="${escapeXml(t.text)}"`,
      `            android:textColor="@color/${colorName}"`,
      `            android:textSize="@dimen/${sizeName}"${t.fontWeight >= 600 ? `\n            android:textStyle="bold"` : ""} />`,
    );
  });

  spec.buttons.forEach((btn, idx) => {
    const bgName = `btn_bg_${idx + 1}`;
    const inkName = `btn_ink_${idx + 1}`;
    const hName = `btn_height_${idx + 1}`;
    const padName = `btn_padding_${idx + 1}`;
    const textSizeName = `btn_text_size_${idx + 1}`;
    colorEntries.push({ name: bgName, hex: btn.backgroundColor });
    colorEntries.push({ name: inkName, hex: btn.color });
    dimenEntries.push({ name: hName, value: `${btn.height}dp` });
    dimenEntries.push({ name: padName, value: `${btn.padding}dp` });
    dimenEntries.push({ name: textSizeName, value: `${btn.fontSize}sp` });
    layoutChildren.push(
      `        <Button`,
      `            android:layout_width="wrap_content"`,
      `            android:layout_height="wrap_content"`,
      `            android:minHeight="@dimen/${hName}"`,
      `            android:padding="@dimen/${padName}"`,
      `            android:layout_marginTop="16dp"`,
      `            android:backgroundTint="@color/${bgName}"`,
      `            android:text="${escapeXml(btn.text)}"`,
      `            android:textColor="@color/${inkName}"`,
      `            android:textSize="@dimen/${textSizeName}" />`,
    );
  });

  const activityMainXml = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<ScrollView xmlns:android="http://schemas.android.com/apk/res/android"`,
    `    android:layout_width="match_parent"`,
    `    android:layout_height="match_parent"`,
    `    android:background="@color/surface_bg">`,
    ``,
    `    <LinearLayout`,
    `        android:layout_width="match_parent"`,
    `        android:layout_height="wrap_content"`,
    `        android:orientation="vertical"`,
    `        android:padding="@dimen/screen_padding">`,
    ...layoutChildren,
    `    </LinearLayout>`,
    `</ScrollView>`,
  ].join("\n");

  const colorsXml = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<resources>`,
    ...colorEntries.map((c) => `    <color name="${c.name}">${c.hex.toUpperCase()}</color>`),
    `</resources>`,
  ].join("\n");

  const dimensXml = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<resources>`,
    ...dimenEntries.map((d) => `    <dimen name="${d.name}">${d.value}</dimen>`),
    `</resources>`,
  ].join("\n");

  return [
    { path: "activity_main.xml", language: "xml", label: "Layout XML", content: activityMainXml },
    { path: "colors.xml", language: "xml", label: "Color Resources", content: colorsXml },
    { path: "dimens.xml", language: "xml", label: "Dimension Resources", content: dimensXml },
  ];
}

/**
 * Single canonical UX Audit code-generation engine reading directly from an approved EditorDocument.
 */
export function generateUxAuditExportCode(
  document: EditorDocument,
  format: UxAuditExportFormat,
  componentTitle = "ApprovedUxScreen",
): Omit<UxAuditExportResult, "validatedIndicator" | "snapshotId" | "revision"> {
  const formatMeta =
    UX_AUDIT_EXPORT_FORMAT_OPTIONS.find((opt) => opt.id === format) ??
    UX_AUDIT_EXPORT_FORMAT_OPTIONS[0]!;

  if (!document || !Array.isArray(document.elements)) {
    return {
      allowed: false,
      reason: "Unable to export: design document contains an invalid structure.",
      format,
      formatLabel: formatMeta.label,
      files: [],
      limitations: [],
    };
  }

  const spec = extractNormalizedDesignSpec(document, componentTitle, format);
  let files: UxAuditExportFile[] = [];

  switch (format) {
    case "html-css": {
      const css = buildSharedCss(spec);
      const html = [
        `<!DOCTYPE html>`,
        `<html lang="en">`,
        `<head>`,
        `  <meta charset="utf-8" />`,
        `  <meta name="viewport" content="width=device-width, initial-scale=1" />`,
        `  <title>${escapeHtml(spec.title)}</title>`,
        `  <link rel="stylesheet" href="./styles.css" />`,
        `</head>`,
        `<body>`,
        buildMarkupBody(spec, "html", "  "),
        `</body>`,
        `</html>`,
      ].join("\n");
      files = [
        { path: "index.html", language: "html", label: "HTML", content: html },
        { path: "styles.css", language: "css", label: "CSS", content: css },
      ];
      break;
    }

    case "react-css": {
      const css = buildSharedCss(spec);
      const tsx = [
        `import React from "react";`,
        `import "./Screen.css";`,
        ``,
        `export default function ${spec.componentName}() {`,
        `  return (`,
        buildMarkupBody(spec, "jsx", "    "),
        `  );`,
        `}`,
      ].join("\n");
      files = [
        { path: "Screen.tsx", language: "tsx", label: "React TSX", content: tsx },
        { path: "Screen.css", language: "css", label: "CSS", content: css },
      ];
      break;
    }

    case "react-tailwind": {
      files = [
        {
          path: "Page.tsx",
          language: "tsx",
          label: "React + Tailwind",
          content: buildTailwindPageTsx(spec, false),
        },
      ];
      break;
    }

    case "nextjs-ts": {
      files = [
        {
          path: "app/page.tsx",
          language: "tsx",
          label: "Next.js App Router TSX",
          content: buildTailwindPageTsx(spec, true),
        },
        {
          path: "app/globals.css",
          language: "css",
          label: "Global CSS",
          content: buildNextGlobalsCss(spec),
        },
      ];
      break;
    }

    case "flutter-dart": {
      files = [
        {
          path: "lib/main.dart",
          language: "dart",
          label: "Flutter Widget",
          content: buildFlutterMainDart(spec),
        },
      ];
      break;
    }

    case "android-xml": {
      files = buildAndroidXmlFiles(spec);
      break;
    }
  }

  return {
    allowed: true,
    format,
    formatLabel: formatMeta.label,
    source: spec.source,
    files,
    limitations: spec.limitations,
  };
}

/**
 * Validation-gated entrypoint ensuring UX Audit exports originate strictly from
 * the approvedDesign + validated snapshot state (never draft/original state).
 */
export function generateUxAuditExportBundle(params: {
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  format: UxAuditExportFormat;
  componentTitle?: string;
}): UxAuditExportResult {
  const { approvedDesign, validationReport, format, componentTitle } = params;
  const formatMeta =
    UX_AUDIT_EXPORT_FORMAT_OPTIONS.find((opt) => opt.id === format) ??
    UX_AUDIT_EXPORT_FORMAT_OPTIONS[0]!;

  if (!approvedDesign || !validationReport) {
    return {
      allowed: false,
      reason: "Export unavailable until design validation is complete.",
      format,
      formatLabel: formatMeta.label,
      files: [],
      limitations: [],
    };
  }

  if (
    validationReport.validationFailed ||
    !validationReport.summary.passed ||
    validationReport.approvedSnapshotId !== approvedDesign.id ||
    validationReport.approvedRevision !== approvedDesign.revision
  ) {
    return {
      allowed: false,
      reason: "Export unavailable until the latest approved design is re-validated.",
      format,
      formatLabel: formatMeta.label,
      files: [],
      limitations: [],
    };
  }

  const generated = generateUxAuditExportCode(
    approvedDesign.document,
    format,
    componentTitle ?? approvedDesign.projectName,
  );

  if (!generated.allowed) {
    return {
      ...generated,
      snapshotId: approvedDesign.id,
      revision: approvedDesign.revision,
    };
  }

  return {
    ...generated,
    validatedIndicator: "Generated from validated design",
    snapshotId: approvedDesign.id,
    revision: approvedDesign.revision,
  };
}
