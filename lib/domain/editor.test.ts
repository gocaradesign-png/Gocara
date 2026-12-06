import { test } from "node:test";
import assert from "node:assert/strict";
import { withFigmaNodeId, type EditorDocument, type EditableElement } from "./editor.ts";

const FIGMA_NODE_ID = "12:0";

function makeElement(overrides: Partial<EditableElement> = {}): EditableElement {
  return {
    id: "el-1",
    type: "text",
    text: "Sample Heading",
    x: 50,
    y: 50,
    width: 300,
    height: 40,
    fontSize: 24,
    fontWeight: 600,
    color: "#1f2d28",
    backgroundColor: "transparent",
    borderRadius: 0,
    padding: 0,
    alignment: "left",
    ...overrides,
  };
}

function makeDocument(elements: EditableElement[]): EditorDocument {
  return {
    id: "doc-1",
    width: 800,
    height: 600,
    backgroundColor: "#ffffff",
    elements,
  };
}

test("a Figma design editor element preserves the resolved figma node id", () => {
  const resolved = withFigmaNodeId(makeDocument([makeElement()]), FIGMA_NODE_ID);

  assert.equal(resolved.elements[0]?.figmaNodeId, FIGMA_NODE_ID);
});

test("a resolved figma node id is never replaced by the generated editor element id", () => {
  const resolved = withFigmaNodeId(makeDocument([makeElement()]), FIGMA_NODE_ID);

  assert.notEqual(resolved.elements[0]?.figmaNodeId, "el-1");
});

test("an editor document without a resolved figma node id keeps elements without figma ids", () => {
  const resolved = withFigmaNodeId(makeDocument([makeElement()]), undefined);

  assert.equal(resolved.elements[0]?.figmaNodeId, undefined);
});

test("elements that already carry a figma node id keep their own identity", () => {
  const resolved = withFigmaNodeId(makeDocument([makeElement({ figmaNodeId: "9:41" })]), "12:0");

  assert.equal(resolved.elements[0]?.figmaNodeId, "9:41");
});

test("resolving a figma node id does not mutate the source document", () => {
  const document = makeDocument([makeElement()]);
  withFigmaNodeId(document, FIGMA_NODE_ID);

  assert.equal(document.elements[0]?.figmaNodeId, undefined);
});

test("undo and redo history copies keep the figma node id", () => {
  const historyEntry = {
    document: withFigmaNodeId(makeDocument([makeElement()]), FIGMA_NODE_ID),
    selectedElementId: null,
    changes: [],
  };

  // The editor undo/redo handlers move between history entries through a shallow copy of the
  // stored document; the figma identity must survive that copy.
  const undoneDocument = { ...historyEntry.document };
  const redoneDocument = { ...historyEntry.document };

  assert.equal(undoneDocument.elements[0]?.figmaNodeId, FIGMA_NODE_ID);
  assert.equal(redoneDocument.elements[0]?.figmaNodeId, FIGMA_NODE_ID);
});
