import type { AuditIssue, EditableElement, EditorChange, EditorDocument } from "@/lib/domain";
import { generateReact } from "./react-generator.ts";

export interface ExtractedColorToken {
  hex: string;
  usageCount: number;
  roles: ("background" | "text" | "fill")[];
}

export interface ExtractedTypographyToken {
  fontSize: number;
  fontWeight: number;
  usageCount: number;
}

export interface DesignTokens {
  colors: ExtractedColorToken[];
  typography: {
    fontFamily: string;
    fontSizes: number[];
    fontWeights: number[];
    rules: ExtractedTypographyToken[];
  };
  spacing: {
    margins: number[];
    paddings: number[];
    radii: number[];
  };
}

export interface HandoffElementSummary {
  index: number;
  id: string;
  type: string;
  className: string;
  text?: string;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  styles: {
    fontSize?: number;
    fontWeight?: number;
    color?: string;
    backgroundColor?: string;
    borderRadius?: number;
    padding?: number;
    margin?: number;
    alignment?: string;
  };
  figmaNodeId?: string;
}

export interface HandoffUxFinding {
  id: string;
  category: string;
  severity: string;
  title: string;
  summary: string;
}

export interface HandoffApprovedChange {
  elementId: string;
  property: string;
  previousValue?: string | number | boolean;
  newValue?: string | number | boolean;
  timestamp?: string;
}

export interface DeveloperHandoffSpec {
  schemaVersion: "1.0.0";
  generatedAt: string;
  project: {
    id: string;
    designInputId: string;
  };
  canvas: {
    width: number;
    height: number;
    backgroundColor: string;
    elementCount: number;
  };
  tokens: DesignTokens;
  elements: HandoffElementSummary[];
  uxFindings: HandoffUxFinding[];
  approvedChanges: HandoffApprovedChange[];
  code: {
    html: string;
    css: string;
    react: string;
  };
}

export interface GenerateDeveloperHandoffOptions {
  projectId?: string;
  designInputId?: string;
  auditIssues?: AuditIssue[];
  editorChanges?: EditorChange[];
  timestamp?: string;
  code?: {
    html?: string;
    css?: string;
    react?: string;
  };
}

export function extractColorTokens(document: EditorDocument): ExtractedColorToken[] {
  const colorMap = new Map<string, { count: number; roles: Set<"background" | "text" | "fill"> }>();

  function recordColor(raw: string | undefined, role: "background" | "text" | "fill") {
    if (!raw || raw.toLowerCase() === "transparent") return;
    const normalized = raw.trim().toLowerCase();
    const existing = colorMap.get(normalized) ?? { count: 0, roles: new Set() };
    existing.count += 1;
    existing.roles.add(role);
    colorMap.set(normalized, existing);
  }

  recordColor(document.backgroundColor, "background");
  for (const element of document.elements) {
    recordColor(element.color, "text");
    recordColor(element.backgroundColor, element.type === "button" ? "fill" : "background");
  }

  return Array.from(colorMap.entries())
    .map(([hex, data]) => ({
      hex,
      usageCount: data.count,
      roles: Array.from(data.roles).sort(),
    }))
    .sort((a, b) => b.usageCount - a.usageCount || a.hex.localeCompare(b.hex));
}

export function extractTypographyTokens(elements: EditableElement[]) {
  const fontSizesSet = new Set<number>();
  const fontWeightsSet = new Set<number>();
  const ruleMap = new Map<string, { fontSize: number; fontWeight: number; count: number }>();

  for (const element of elements) {
    const fontSize = element.fontSize ?? 16;
    const fontWeight = element.fontWeight ?? 400;
    fontSizesSet.add(fontSize);
    fontWeightsSet.add(fontWeight);

    const key = `${fontSize}:${fontWeight}`;
    const existing = ruleMap.get(key) ?? { fontSize, fontWeight, count: 0 };
    existing.count += 1;
    ruleMap.set(key, existing);
  }

  const fontSizes = Array.from(fontSizesSet).sort((a, b) => a - b);
  const fontWeights = Array.from(fontWeightsSet).sort((a, b) => a - b);
  const rules = Array.from(ruleMap.values())
    .map((r) => ({ fontSize: r.fontSize, fontWeight: r.fontWeight, usageCount: r.count }))
    .sort((a, b) => a.fontSize - b.fontSize || a.fontWeight - b.fontWeight);

  return {
    fontFamily: "Arial, sans-serif",
    fontSizes: fontSizes.length ? fontSizes : [16],
    fontWeights: fontWeights.length ? fontWeights : [400],
    rules: rules.length ? rules : [{ fontSize: 16, fontWeight: 400, usageCount: 1 }],
  };
}

export function extractSpacingTokens(elements: EditableElement[]) {
  const marginsSet = new Set<number>();
  const paddingsSet = new Set<number>();
  const radiiSet = new Set<number>();

  for (const element of elements) {
    if (element.margin !== undefined) marginsSet.add(element.margin);
    if (element.padding !== undefined) paddingsSet.add(element.padding);
    if (element.borderRadius !== undefined) radiiSet.add(element.borderRadius);
  }

  if (marginsSet.size === 0) marginsSet.add(0);
  if (paddingsSet.size === 0) paddingsSet.add(0);
  if (radiiSet.size === 0) radiiSet.add(0);

  return {
    margins: Array.from(marginsSet).sort((a, b) => a - b),
    paddings: Array.from(paddingsSet).sort((a, b) => a - b),
    radii: Array.from(radiiSet).sort((a, b) => a - b),
  };
}

export function summarizeElements(elements: EditableElement[]): HandoffElementSummary[] {
  return elements.map((element, index) => ({
    index: index + 1,
    id: element.id,
    type: element.type,
    className: `gocara-element-${index + 1}`,
    ...(element.text !== undefined ? { text: element.text } : {}),
    bounds: {
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
    },
    styles: {
      ...(element.fontSize !== undefined ? { fontSize: element.fontSize } : {}),
      ...(element.fontWeight !== undefined ? { fontWeight: element.fontWeight } : {}),
      ...(element.color !== undefined ? { color: element.color } : {}),
      ...(element.backgroundColor !== undefined ? { backgroundColor: element.backgroundColor } : {}),
      ...(element.borderRadius !== undefined ? { borderRadius: element.borderRadius } : {}),
      ...(element.padding !== undefined ? { padding: element.padding } : {}),
      ...(element.margin !== undefined ? { margin: element.margin } : {}),
      ...(element.alignment !== undefined ? { alignment: element.alignment } : {}),
    },
    ...(element.figmaNodeId !== undefined ? { figmaNodeId: element.figmaNodeId } : {}),
  }));
}

function fallbackHtml(document: EditorDocument): string {
  const elements = document.elements.map((element, index) => {
    const tag = element.type === "text" ? "p" : element.type === "button" ? "button" : "div";
    const className = `gocara-element-${index + 1}`;
    const attributes = tag === "button" ? ` type="button" class="${className}"` : ` class="${className}"`;
    const text = (element.text ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
    return `  <${tag}${attributes}>${text}</${tag}>`;
  });
  return [`<div class="gocara-document">`, ...elements, `</div>`].join("\n");
}

function fallbackCss(document: EditorDocument): string {
  const rules = [
    `.gocara-document {\n  position: relative;\n  width: ${document.width}px;\n  height: ${document.height}px;\n  overflow: hidden;\n  background-color: ${document.backgroundColor};\n}`,
    ...document.elements.map((element, index) => {
      const declarations = [
        "position: absolute",
        `left: ${element.x}px`,
        `top: ${element.y}px`,
        `width: ${element.width}px`,
        `height: ${element.height}px`,
        "box-sizing: border-box",
        `margin: ${element.margin ?? 0}px`,
        `padding: ${element.padding ?? 0}px`,
        `border-radius: ${element.borderRadius ?? 0}px`,
        `font-family: Arial, sans-serif`,
        `font-size: ${element.fontSize ?? 16}px`,
        `font-weight: ${element.fontWeight ?? 400}`,
        `color: ${element.color ?? "#202822"}`,
        `text-align: ${element.alignment ?? "left"}`,
      ];
      if (element.type === "button") declarations.push("appearance: none", "border: 0");
      if (element.backgroundColor !== undefined && element.backgroundColor !== "transparent") {
        declarations.push(`background-color: ${element.backgroundColor}`);
      }
      return `.gocara-element-${index + 1} {\n${declarations.map((d) => `  ${d};`).join("\n")}\n}`;
    }),
  ];
  return rules.join("\n\n");
}

export function generateDeveloperHandoffSpec(
  document: EditorDocument,
  options?: GenerateDeveloperHandoffOptions,
): DeveloperHandoffSpec {
  const projectId = options?.projectId ?? document.id ?? "current-project";
  const designInputId = options?.designInputId ?? document.sourceDesignInputId ?? "current-input";
  const generatedAt = options?.timestamp ?? new Date().toISOString();

  const colors = extractColorTokens(document);
  const typography = extractTypographyTokens(document.elements);
  const spacing = extractSpacingTokens(document.elements);
  const elements = summarizeElements(document.elements);

  const uxFindings: HandoffUxFinding[] = (options?.auditIssues ?? []).map((issue) => ({
    id: issue.id,
    category: issue.category,
    severity: issue.severity,
    title: issue.title,
    summary: issue.summary,
  }));

  const approvedChanges: HandoffApprovedChange[] = (options?.editorChanges ?? []).map((change) => ({
    elementId: change.elementId,
    property: change.property,
    ...(change.previousValue !== undefined ? { previousValue: change.previousValue } : {}),
    ...(change.newValue !== undefined ? { newValue: change.newValue } : {}),
    ...(change.timestamp ? { timestamp: change.timestamp } : {}),
  }));

  const html = options?.code?.html ?? fallbackHtml(document);
  const css = options?.code?.css ?? fallbackCss(document);
  const react = options?.code?.react ?? generateReact(document);

  return {
    schemaVersion: "1.0.0",
    generatedAt,
    project: {
      id: projectId,
      designInputId,
    },
    canvas: {
      width: document.width,
      height: document.height,
      backgroundColor: document.backgroundColor,
      elementCount: document.elements.length,
    },
    tokens: {
      colors,
      typography,
      spacing,
    },
    elements,
    uxFindings,
    approvedChanges,
    code: {
      html,
      css,
      react,
    },
  };
}
