import { test } from "node:test";
import assert from "node:assert/strict";
import { RedesignResponseValidationError, validateRedesignEditorDocument } from "./redesign-response-validator.ts";
import { withFigmaNodeId, type EditorDocument, type EditableElement } from "../domain/editor.ts";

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

test("a Figma editor document validates and preserves the resolved figma node id", () => {
  const validated = validateRedesignEditorDocument(withFigmaNodeId(makeDocument([makeElement()]), FIGMA_NODE_ID));

  assert.equal(validated.elements[0]?.figmaNodeId, FIGMA_NODE_ID);
});

test("an editor document without a figma node id validates with an undefined figma node id", () => {
  const validated = validateRedesignEditorDocument(makeDocument([makeElement()]));

  assert.equal(validated.elements[0]?.figmaNodeId, undefined);
});

test("an editor document with a figma node id the designer cannot resolve is rejected", () => {
  assert.throws(
    () => validateRedesignEditorDocument(makeDocument([makeElement({ figmaNodeId: "" })])),
    RedesignResponseValidationError,
  );
});
