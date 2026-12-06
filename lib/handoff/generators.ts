import type { EditableElement, EditorDocument } from "@/lib/domain";
import type { HandoffTarget } from "./types";
import { generateReact } from "./react-generator.ts";
import { generateDeveloperHandoffSpec } from "./bundle.ts";

export { generateReact } from "./react-generator.ts";
export { generateDeveloperHandoffSpec } from "./bundle.ts";

export type GeneratedHandoffTarget = HandoffTarget;

function escapeHtmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function elementTag(element: EditableElement): "p" | "button" | "div" {
  if (element.type === "text") return "p";
  if (element.type === "button") return "button";
  return "div";
}

export function generateHtml(document: EditorDocument): string {
  const elements = document.elements.map((element, index) => {
    const tag = elementTag(element);
    const className = `gocara-element-${index + 1}`;
    const attributes = tag === "button"
      ? ` type="button" class="${className}"`
      : ` class="${className}"`;
    const text = escapeHtmlText(element.text ?? "");
    return `  <${tag}${attributes}>${text}</${tag}>`;
  });

  return [
    `<div class="gocara-document">`,
    ...elements,
    `</div>`,
  ].join("\n");
}

function elementCss(element: EditableElement, index: number): string {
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

  if (element.type === "button") {
    declarations.push("appearance: none", "border: 0");
  }
  if (element.backgroundColor !== undefined && element.backgroundColor !== "transparent") {
    declarations.push(`background-color: ${element.backgroundColor}`);
  }

  return `.gocara-element-${index + 1} {\n${declarations.map((declaration) => `  ${declaration};`).join("\n")}\n}`;
}

export function generateCss(document: EditorDocument): string {
  const rules = [
    `.gocara-document {\n  position: relative;\n  width: ${document.width}px;\n  height: ${document.height}px;\n  overflow: hidden;\n  background-color: ${document.backgroundColor};\n}`,
    ...document.elements.map(elementCss),
  ];
  return rules.join("\n\n");
}

export function generateHandoffCode(target: HandoffTarget, document: EditorDocument): {
  code: string;
  mimeType: string;
} {
  if (target === "html") return { code: generateHtml(document), mimeType: "text/html" };
  if (target === "css") return { code: generateCss(document), mimeType: "text/css" };
  if (target === "react") return { code: generateReact(document), mimeType: "text/typescript" };
  const html = generateHtml(document);
  const css = generateCss(document);
  const react = generateReact(document);
  const spec = generateDeveloperHandoffSpec(document, {
    projectId: document.id,
    designInputId: document.sourceDesignInputId,
    code: { html, css, react },
  });
  return { code: JSON.stringify(spec, null, 2), mimeType: "application/json" };
}
