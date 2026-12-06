import { test } from "node:test";
import assert from "node:assert/strict";
import type { EditorDocument } from "../domain/editor.ts";
import { generateCss, generateHtml, generateReact } from "./generators.ts";
import {
  extractColorTokens,
  extractSpacingTokens,
  extractTypographyTokens,
  generateDeveloperHandoffSpec,
  summarizeElements,
} from "./bundle.ts";
import { EditorHandoffProvider } from "./provider.ts";
import { validateReactOutput } from "./react-generator.ts";
import { getHandoffProvider } from "./registry.ts";
import {
  isHandoffRequestSizeAllowed,
  isHandoffTarget,
  MAX_HANDOFF_REQUEST_BYTES,
  validateHandoffRequest,
} from "./validation.ts";

const validDocument: EditorDocument = {
  id: "doc-northstar",
  width: 800,
  height: 600,
  backgroundColor: "#ffffff",
  sourceDesignInputId: "local-screenshot-123",
  elements: [{
    id: "heading",
    type: "text",
    text: "Hello",
    x: 10,
    y: 20,
    width: 300,
    height: 40,
  }],
};

const validRequest = {
  projectId: "northstar",
  designInputId: "local-screenshot-123",
  target: "html" as const,
  document: validDocument,
};

test("HTML, CSS, React, and Spec are supported handoff contract targets", () => {
  assert.equal(isHandoffTarget("html"), true);
  assert.equal(isHandoffTarget("css"), true);
  assert.equal(isHandoffTarget("react"), true);
  assert.equal(isHandoffTarget("spec"), true);
  assert.equal(isHandoffTarget("svg"), false);
});

test("malformed requests, missing documents, and invalid targets are rejected", () => {
  assert.equal(validateHandoffRequest(null).ok, false);
  assert.equal(validateHandoffRequest({ ...validRequest, document: undefined }).ok, false);
  assert.equal(validateHandoffRequest({ ...validRequest, target: "svg" as unknown as "html" }).ok, false);
});

test("invalid editor documents and design-input linkage are rejected", () => {
  assert.equal(validateHandoffRequest({
    ...validRequest,
    document: { ...validRequest.document, width: 0 },
  }).ok, false);
  assert.equal(validateHandoffRequest({
    ...validRequest,
    designInputId: "different-input",
  }).ok, false);
});

test("handoff requests accept a valid editor document and target", () => {
  const validation = validateHandoffRequest(validRequest);

  assert.equal(validation.ok, true);
  if (validation.ok) {
    assert.equal(validation.request.target, "html");
    assert.equal(validation.request.document.elements[0]?.text, "Hello");
  }
});

test("HTML generation safely represents editor elements and escapes text content", () => {
  const document: EditorDocument = {
    ...validRequest.document,
    elements: [{
      ...validRequest.document.elements[0],
      type: "text",
      text: `<script>alert("x") & 'y'</script>`,
    }, {
      ...validRequest.document.elements[0],
      id: "action",
      type: "button",
      text: "Save",
    }, {
      ...validRequest.document.elements[0],
      id: "visual",
      type: "image",
      text: "Image placeholder",
    }],
  };
  const html = generateHtml(document);

  assert.match(html, /<p class="gocara-element-1">&lt;script&gt;alert\(&quot;x&quot;\) &amp; &#39;y&#39;&lt;\/script&gt;<\/p>/);
  assert.match(html, /<button type="button" class="gocara-element-2">Save<\/button>/);
  assert.match(html, /<div class="gocara-element-3">Image placeholder<\/div>/);
  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("onclick"), false);
});

test("HTML output is deterministic and preserves editor element order", () => {
  const document: EditorDocument = {
    ...validRequest.document,
    elements: [
      { ...validRequest.document.elements[0], text: "First" },
      { ...validRequest.document.elements[0], id: "second", text: "Second" },
    ],
  };
  const first = generateHtml(document);
  const second = generateHtml(document);

  assert.equal(first, second);
  assert.ok(first.indexOf("First") < first.indexOf("Second"));
  assert.ok(first.indexOf('class="gocara-element-1"') < first.indexOf('class="gocara-element-2"'));
});

test("CSS maps supported document and element properties using stable class names", () => {
  const document: EditorDocument = {
    ...validRequest.document,
    elements: [
      {
        ...validRequest.document.elements[0],
        fontSize: 18,
        fontWeight: 600,
        color: "#123456",
        backgroundColor: "#ffffff",
        borderRadius: 4,
        padding: 8,
        margin: 2,
        alignment: "center",
      },
      {
        ...validRequest.document.elements[0],
        id: "second",
        x: 25,
        y: 30,
        width: 120,
        height: 50,
      },
    ],
  };
  const css = generateCss(document);

  assert.match(css, /\.gocara-document \{[\s\S]*width: 800px;[\s\S]*background-color: #ffffff;/);
  assert.match(css, /\.gocara-element-1 \{[\s\S]*left: 10px;[\s\S]*top: 20px;[\s\S]*margin: 2px;[\s\S]*padding: 8px;[\s\S]*border-radius: 4px;[\s\S]*font-size: 18px;[\s\S]*font-weight: 600;[\s\S]*color: #123456;[\s\S]*text-align: center;[\s\S]*background-color: #ffffff;/);
  assert.match(css, /\.gocara-element-2 \{[\s\S]*left: 25px;[\s\S]*top: 30px;[\s\S]*width: 120px;[\s\S]*height: 50px;/);
  assert.equal(css, generateCss(document));
});

test("generated HTML and CSS reference matching deterministic classes", () => {
  const html = generateHtml(validRequest.document);
  const css = generateCss(validRequest.document);

  assert.match(html, /class="gocara-element-1"/);
  assert.match(css, /\.gocara-element-1 \{/);
});

test("the provider rejects invalid documents instead of generating unsafe styles", async () => {
  const result = await new EditorHandoffProvider().generateHandoff({
    ...validRequest,
    document: {
      ...validRequest.document,
      backgroundColor: "red; background-image: url(javascript:alert(1))",
    },
  });

  assert.equal(result.status, "invalid_request");
});

test("the provider generates HTML, CSS, and React handoffs", async () => {
  const provider = new EditorHandoffProvider();
  const html = await provider.generateHandoff(validRequest);
  const css = await provider.generateHandoff({ ...validRequest, target: "css" });
  const react = await provider.generateHandoff({ ...validRequest, target: "react" });

  assert.equal(html.status, "generated");
  if (html.status === "generated") {
    assert.equal(html.target, "html");
    assert.equal(html.mimeType, "text/html");
    assert.match(html.code, /class="gocara-element-1"/);
  }
  assert.equal(css.status, "generated");
  if (css.status === "generated") {
    assert.equal(css.target, "css");
    assert.equal(css.mimeType, "text/css");
    assert.match(css.code, /\.gocara-element-1 \{/);
  }
  assert.equal(react.status, "generated");
  if (react.status === "generated") {
    assert.equal(react.target, "react");
    assert.equal(react.mimeType, "text/typescript");
    assert.match(react.code, /export default function GocaraDesign\(\)/);
    assert.match(react.code, /className="gocara-element-1"/);
  }
});

test("the registry resolves the deterministic editor handoff provider", () => {
  const selection = getHandoffProvider();

  assert.equal(selection.state, "available");
  assert.equal(selection.provider.id, "editor-handoff");
});

test("request size validation enforces the API byte limit", () => {
  assert.equal(isHandoffRequestSizeAllowed(0), true);
  assert.equal(isHandoffRequestSizeAllowed(MAX_HANDOFF_REQUEST_BYTES), true);
  assert.equal(isHandoffRequestSizeAllowed(MAX_HANDOFF_REQUEST_BYTES + 1), false);
  assert.equal(isHandoffRequestSizeAllowed(-1), false);
});

test("basic React generation produces a valid component structure", () => {
  const reactCode = generateReact(validDocument);

  assert.match(reactCode, /export default function GocaraDesign\(\) \{/);
  assert.match(reactCode, /return \(/);
  assert.match(reactCode, /<div className="gocara-document">/);
  assert.match(reactCode, /<p className="gocara-element-1">Hello<\/p>/);
  assert.match(reactCode, /<\/div>/);
});

test("React generation preserves multiple elements in order with stable class names", () => {
  const multiElementDocument: EditorDocument = {
    ...validDocument,
    elements: [
      { ...validDocument.elements[0], id: "el-1", type: "text", text: "First Item" },
      { ...validDocument.elements[0], id: "el-2", type: "button", text: "Second Button" },
      { ...validDocument.elements[0], id: "el-3", type: "container", text: "Third Box" },
      { ...validDocument.elements[0], id: "el-4", type: "input", text: "Fourth Field" },
      { ...validDocument.elements[0], id: "el-5", type: "image", text: "Fifth Placeholder" },
    ],
  };
  const reactCode = generateReact(multiElementDocument);

  const idx1 = reactCode.indexOf('className="gocara-element-1"');
  const idx2 = reactCode.indexOf('className="gocara-element-2"');
  const idx3 = reactCode.indexOf('className="gocara-element-3"');
  const idx4 = reactCode.indexOf('className="gocara-element-4"');
  const idx5 = reactCode.indexOf('className="gocara-element-5"');

  assert.ok(idx1 !== -1 && idx2 !== -1 && idx3 !== -1 && idx4 !== -1 && idx5 !== -1);
  assert.ok(idx1 < idx2 && idx2 < idx3 && idx3 < idx4 && idx4 < idx5);
});

test("React generation safely escapes text content and special characters", () => {
  const documentWithSpecialChars: EditorDocument = {
    ...validDocument,
    elements: [
      {
        ...validDocument.elements[0],
        type: "text",
        text: `<script>alert("x") & 'y'</script>`,
      },
      {
        ...validDocument.elements[0],
        id: "curlies",
        type: "text",
        text: "{sample_curly} & 'apostrophe' \"quotes\"",
      },
      {
        ...validDocument.elements[0],
        id: "multiline",
        type: "text",
        text: "Line 1\nLine 2\r\nLine 3",
      },
    ],
  };
  const reactCode = generateReact(documentWithSpecialChars);

  assert.match(reactCode, /<p className="gocara-element-1">&lt;script&gt;alert\(&quot;x&quot;\) &amp; &#39;y&#39;&lt;\/script&gt;<\/p>/);
  assert.match(reactCode, /<p className="gocara-element-2">&#123;sample_curly&#125; &amp; &#39;apostrophe&#39; &quot;quotes&quot;<\/p>/);
  assert.match(reactCode, /<p className="gocara-element-3">Line 1&#10;Line 2&#10;Line 3<\/p>/);
  assert.equal(reactCode.includes("<script>"), false);
  assert.equal(reactCode.includes("onclick"), false);
});

test("button mapping renders a safe button element with type=button", () => {
  const buttonDoc: EditorDocument = {
    ...validDocument,
    elements: [{
      ...validDocument.elements[0],
      type: "button",
      text: "Submit Form",
    }],
  };
  const reactCode = generateReact(buttonDoc);

  assert.match(reactCode, /<button type="button" className="gocara-element-1">Submit Form<\/button>/);
});

test("input mapping renders a safe read-only input element", () => {
  const inputDoc: EditorDocument = {
    ...validDocument,
    elements: [
      {
        ...validDocument.elements[0],
        id: "input-with-val",
        type: "input",
        text: "Initial Search",
      },
      {
        ...validDocument.elements[0],
        id: "input-empty",
        type: "input",
        text: "",
      },
    ],
  };
  const reactCode = generateReact(inputDoc);

  assert.match(reactCode, /<input type="text" className="gocara-element-1" defaultValue="Initial Search" readOnly \/>/);
  assert.match(reactCode, /<input type="text" className="gocara-element-2" readOnly \/>/);
});

test("image elements without a source are safely handled without fabricating URLs", () => {
  const imageDoc: EditorDocument = {
    ...validDocument,
    elements: [{
      ...validDocument.elements[0],
      type: "image",
      text: "Image graphic placeholder",
    }],
  };
  const reactCode = generateReact(imageDoc);

  assert.match(reactCode, /<div className="gocara-element-1">Image graphic placeholder<\/div>/);
  assert.equal(reactCode.includes("<img"), false);
  assert.equal(reactCode.includes("src="), false);
  assert.equal(reactCode.includes("http"), false);
});

test("React output is deterministic", () => {
  const doc: EditorDocument = {
    ...validDocument,
    elements: [
      { ...validDocument.elements[0], id: "a", text: "Alpha" },
      { ...validDocument.elements[0], id: "b", type: "button", text: "Beta" },
    ],
  };
  const first = generateReact(doc);
  const second = generateReact(doc);

  assert.equal(first, second);
});

test("generated React and CSS reference matching deterministic classes", () => {
  const reactCode = generateReact(validDocument);
  const cssCode = generateCss(validDocument);

  assert.match(reactCode, /className="gocara-element-1"/);
  assert.match(reactCode, /className="gocara-document"/);
  assert.match(cssCode, /\.gocara-element-1 \{/);
  assert.match(cssCode, /\.gocara-document \{/);
});

test("dangerous construct rejection rejects unsafe or malformed React output", () => {
  assert.equal(validateReactOutput("").ok, false);
  assert.equal(validateReactOutput("  ").ok, false);
  assert.equal(validateReactOutput(null).ok, false);
  assert.equal(validateReactOutput("const bad = true;").ok, false);

  const missingFunc = '<div className="gocara-document"><p>Hi</p></div>';
  assert.equal(validateReactOutput(missingFunc).ok, false);

  const missingDoc = 'export default function GocaraDesign() { return (<div><p>Hi</p></div>); }';
  assert.equal(validateReactOutput(missingDoc).ok, false);

  const withDangerousHtml = `
export default function GocaraDesign() {
  return (
    <div className="gocara-document" dangerouslySetInnerHTML={{ __html: "<script>bad</script>" }} />
  );
}`;
  assert.equal(validateReactOutput(withDangerousHtml).ok, false);

  const withScriptTag = `
export default function GocaraDesign() {
  return (
    <div className="gocara-document">
      <script>alert(1)</script>
    </div>
  );
}`;
  assert.equal(validateReactOutput(withScriptTag).ok, false);

  const withEventHandler = `
export default function GocaraDesign() {
  return (
    <div className="gocara-document">
      <button onClick={() => alert(1)}>Click</button>
    </div>
  );
}`;
  assert.equal(validateReactOutput(withEventHandler).ok, false);

  const withJavascriptUrl = `
export default function GocaraDesign() {
  return (
    <div className="gocara-document">
      <a href="javascript:alert(1)">Link</a>
    </div>
  );
}`;
  assert.equal(validateReactOutput(withJavascriptUrl).ok, false);

  const withEval = `
export default function GocaraDesign() {
  eval("alert(1)");
  return (
    <div className="gocara-document">
      <p>Test</p>
    </div>
  );
}`;
  assert.equal(validateReactOutput(withEval).ok, false);
});

test("design tokens extraction deterministically identifies colors, typography, and spacing", () => {
  const doc: EditorDocument = {
    id: "doc-styled",
    width: 1200,
    height: 800,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "btn-primary",
        type: "button",
        text: "Submit",
        x: 24,
        y: 48,
        width: 160,
        height: 48,
        backgroundColor: "#0066cc",
        color: "#ffffff",
        fontSize: 16,
        fontWeight: 700,
        margin: 8,
        padding: 12,
        borderRadius: 4,
      },
      {
        id: "text-subtitle",
        type: "text",
        text: "Please review your input",
        x: 24,
        y: 112,
        width: 320,
        height: 24,
        color: "#333333",
        fontSize: 14,
        fontWeight: 400,
      },
    ],
  };

  const colors = extractColorTokens(doc);
  assert.ok(colors.some((c) => c.hex.toLowerCase() === "#ffffff" && c.roles.includes("background")));
  assert.ok(colors.some((c) => c.hex.toLowerCase() === "#0066cc"));
  assert.ok(colors.some((c) => c.hex.toLowerCase() === "#333333" && c.roles.includes("text")));

  const typography = extractTypographyTokens(doc.elements);
  assert.ok(typography.rules.some((t) => t.fontSize === 16 && t.fontWeight === 700));
  assert.ok(typography.rules.some((t) => t.fontSize === 14 && t.fontWeight === 400));
  assert.ok(typography.fontSizes.includes(14));
  assert.ok(typography.fontSizes.includes(16));

  const spacing = extractSpacingTokens(doc.elements);
  assert.ok(spacing.margins.includes(8));
  assert.ok(spacing.paddings.includes(12));
  assert.ok(spacing.radii.includes(4));

  const inventory = summarizeElements(doc.elements);
  assert.equal(inventory.length, 2);
  assert.equal(inventory[0]?.type, "button");
  assert.equal(inventory[0]?.className, "gocara-element-1");
  assert.equal(inventory[1]?.type, "text");
  assert.equal(inventory[1]?.className, "gocara-element-2");
});

test("developer handoff specification includes tokens, elements, findings, changes, and code", () => {
  const doc: EditorDocument = {
    id: "doc-handoff",
    width: 1024,
    height: 768,
    backgroundColor: "#f8f9fa",
    elements: [
      {
        id: "header",
        type: "text",
        text: "Checkout Flow",
        x: 32,
        y: 32,
        width: 400,
        height: 40,
        color: "#111827",
        fontSize: 24,
        fontWeight: 700,
      },
    ],
  };

  const mockFinding = {
    id: "ux-1",
    auditId: "audit-1",
    title: "Low contrast on CTA button",
    category: "accessibility" as const,
    severity: "high" as const,
    summary: "Contrast is below WCAG standard",
    problem: "The button text is hard to read",
    whyItMatters: "Impairs usability for visually impaired users",
    recommendation: "Increase contrast ratio to at least 4.5:1",
    createdAt: "2026-11-10T00:00:00.000Z",
  };

  const mockChange = {
    elementId: "header",
    property: "fontSize",
    previousValue: 18,
    newValue: 24,
    timestamp: "2026-11-10T00:00:00.000Z",
  };

  const spec = generateDeveloperHandoffSpec(doc, {
    auditIssues: [mockFinding],
    editorChanges: [mockChange],
  });

  assert.equal(spec.schemaVersion, "1.0.0");
  assert.equal(spec.canvas.width, 1024);
  assert.equal(spec.canvas.height, 768);
  assert.equal(spec.canvas.backgroundColor, "#f8f9fa");

  // Tokens
  assert.ok(spec.tokens.colors.length >= 1);
  assert.ok(spec.tokens.typography.fontSizes.length >= 1);
  assert.ok(Array.isArray(spec.tokens.spacing.margins));

  // Elements
  assert.equal(spec.elements.length, 1);
  assert.equal(spec.elements[0]?.className, "gocara-element-1");
  assert.equal(spec.elements[0]?.type, "text");

  // UX findings
  assert.equal(spec.uxFindings.length, 1);
  assert.equal(spec.uxFindings[0]?.id, "ux-1");
  assert.equal(spec.uxFindings[0]?.severity, "high");

  // Approved changes
  assert.equal(spec.approvedChanges.length, 1);
  assert.equal(spec.approvedChanges[0]?.property, "fontSize");
  assert.equal(spec.approvedChanges[0]?.newValue, 24);

  // Generated code
  assert.match(spec.code.html, /<p class="gocara-element-1">/);
  assert.match(spec.code.css, /\.gocara-element-1 \{/);
  assert.match(spec.code.react, /export default function GocaraDesign\(\)/);
});

test("EditorHandoffProvider generates valid spec bundle when target is spec", async () => {
  const provider = new EditorHandoffProvider();
  const result = await provider.generateHandoff({
    projectId: "proj-1",
    designInputId: "local-screenshot-123",
    target: "spec",
    document: validDocument,
  });

  assert.equal(result.status, "generated");
  assert.equal(result.mimeType, "application/json");
  assert.ok(result.code.length > 0);

  const parsed = JSON.parse(result.code);
  assert.equal(parsed.schemaVersion, "1.0.0");
  assert.equal(parsed.canvas.width, 800);
  assert.equal(parsed.canvas.height, 600);
  assert.ok(Array.isArray(parsed.tokens.colors));
  assert.ok(Array.isArray(parsed.elements));
  assert.ok(parsed.code.html.includes("<p class=\"gocara-element-1\">"));
  assert.ok(parsed.code.react.includes("export default function GocaraDesign"));
});

test("developer handoff spec generation is deterministic", () => {
  const specA = generateDeveloperHandoffSpec(validDocument, { timestamp: "2026-11-10T00:00:00.000Z" });
  const specB = generateDeveloperHandoffSpec(validDocument, { timestamp: "2026-11-10T00:00:00.000Z" });

  assert.deepEqual(specA, specB);
  assert.equal(JSON.stringify(specA), JSON.stringify(specB));
});
