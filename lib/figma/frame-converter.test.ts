import test from "node:test";
import assert from "node:assert/strict";
import { convertFigmaFrameToEditorDocument } from "./frame-converter.ts";
import { validateRedesignEditorDocument } from "../ai/redesign-response-validator.ts";

test("convertFigmaFrameToEditorDocument creates a valid EditorDocument from Figma frame metadata", () => {
  const doc = convertFigmaFrameToEditorDocument({
    fileKey: "AbCdEfGh123456",
    nodeId: "10:24",
    name: "Hero Section",
    width: 1440,
    height: 900,
    sourceDesignInputId: "input-figma-hero",
  });

  assert.equal(doc.id, "doc-figma-AbCdEfGh123456-10_24");
  assert.equal(doc.width, 1440);
  assert.equal(doc.height, 900);
  assert.equal(doc.backgroundColor, "#ffffff");
  assert.equal(doc.sourceDesignInputId, "input-figma-hero");
  assert.equal(doc.elements.length, 5);

  for (const element of doc.elements) {
    assert.equal(element.figmaNodeId, "10:24");
  }

  const titleElement = doc.elements.find((el) => el.id === "figma-frame-title");
  assert.ok(titleElement);
  assert.equal(titleElement.text, "Figma: Hero Section");

  // Verify it passes strict domain validation
  const validated = validateRedesignEditorDocument(doc);
  assert.equal(validated.id, doc.id);
  assert.equal(validated.elements.length, 5);
});

test("convertFigmaFrameToEditorDocument falls back safely without a nodeId or name", () => {
  const doc = convertFigmaFrameToEditorDocument({
    fileKey: "FileXYZ789",
  });

  assert.equal(doc.id, "doc-figma-FileXYZ789");
  assert.equal(doc.width, 1280);
  assert.equal(doc.height, 800);
  assert.equal(doc.elements.length, 5);

  for (const element of doc.elements) {
    assert.equal(element.figmaNodeId, undefined);
  }

  const titleElement = doc.elements.find((el) => el.id === "figma-frame-title");
  assert.ok(titleElement);
  assert.equal(titleElement.text, "Figma Design Frame");

  const validated = validateRedesignEditorDocument(doc);
  assert.equal(validated.id, doc.id);
});

test("convertFigmaFrameToEditorDocument clamps invalid and extreme dimensions", () => {
  const docNegative = convertFigmaFrameToEditorDocument({
    fileKey: "FileKey123",
    width: -50,
    height: 0,
  });
  assert.equal(docNegative.width, 1280);
  assert.equal(docNegative.height, 800);

  const docHuge = convertFigmaFrameToEditorDocument({
    fileKey: "FileKey123",
    width: 50000,
    height: 30000,
  });
  assert.equal(docHuge.width, 20000);
  assert.equal(docHuge.height, 20000);

  const docSmall = convertFigmaFrameToEditorDocument({
    fileKey: "FileKey123",
    width: 20,
    height: 10,
  });
  assert.equal(docSmall.width, 100);
  assert.equal(docSmall.height, 100);
});

test("convertFigmaFrameToEditorDocument rejects missing or empty fileKey", () => {
  assert.throws(() => {
    convertFigmaFrameToEditorDocument({
      fileKey: "",
    });
  }, /fileKey is required/);

  assert.throws(() => {
    // @ts-expect-error test invalid argument
    convertFigmaFrameToEditorDocument(null);
  }, /fileKey is required/);
});
