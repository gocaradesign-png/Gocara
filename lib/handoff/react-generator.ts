import type { EditableElement, EditorDocument } from "@/lib/domain";

export function escapeJsxText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("{", "&#123;")
    .replaceAll("}", "&#125;")
    .replaceAll("\r\n", "&#10;")
    .replaceAll("\r", "&#10;")
    .replaceAll("\n", "&#10;");
}

function reactElement(element: EditableElement, index: number): string {
  const className = `gocara-element-${index + 1}`;
  if (element.type === "input") {
    const valueAttr = element.text !== undefined && element.text.length > 0
      ? ` defaultValue="${escapeJsxText(element.text)}"`
      : "";
    return `      <input type="text" className="${className}"${valueAttr} readOnly />`;
  }

  const tag = element.type === "text"
    ? "p"
    : element.type === "button"
      ? "button"
      : "div";
  const typeAttr = tag === "button" ? ' type="button"' : "";
  const text = escapeJsxText(element.text ?? "");
  return `      <${tag}${typeAttr} className="${className}">${text}</${tag}>`;
}

export function generateReact(document: EditorDocument): string {
  const elements = document.elements.map(reactElement);
  return [
    "export default function GocaraDesign() {",
    "  return (",
    '    <div className="gocara-document">',
    ...elements,
    "    </div>",
    "  );",
    "}",
  ].join("\n");
}

export function validateReactOutput(code: unknown): { ok: true; code: string } | { ok: false; reason: string } {
  if (typeof code !== "string" || code.trim().length === 0) {
    return { ok: false, reason: "The generated React code is empty." };
  }

  if (!code.includes("export default function GocaraDesign()")) {
    return { ok: false, reason: "The generated code does not contain a valid React component function." };
  }

  if (!code.includes("return (") || !code.includes('className="gocara-document"')) {
    return { ok: false, reason: "The generated code does not return expected JSX output." };
  }

  const dangerousPatterns: [RegExp, string][] = [
    [/dangerouslySetInnerHTML/i, "dangerouslySetInnerHTML is forbidden"],
    [/<script\b/i, "script tags are forbidden"],
    [/<\/script>/i, "closing script tags are forbidden"],
    [/\bon[a-z]+\s*=/i, "inline event handlers are forbidden"],
    [/\bon[A-Z][a-zA-Z]*\s*=/i, "event handler attributes are forbidden"],
    [/javascript:/i, "javascript: URLs are forbidden"],
    [/\beval\s*\(/i, "eval is forbidden"],
    [/\bFunction\s*\(/i, "Function constructor is forbidden"],
  ];

  for (const [pattern, description] of dangerousPatterns) {
    if (pattern.test(code)) {
      return { ok: false, reason: `Unsafe construct detected: ${description}.` };
    }
  }

  return { ok: true, code };
}
