import { test } from "node:test";
import assert from "node:assert/strict";
import { mapGocaraToFigmaProperty } from "./property-mapper.ts";

test("text maps to the Figma characters property", () => {
  const change = mapGocaraToFigmaProperty("text", "Hello Gocara", "TEXT");

  assert.deepEqual(change, { propertyPath: "characters", value: "Hello Gocara" });
});

test("fontSize maps to the Figma fontSize property", () => {
  const change = mapGocaraToFigmaProperty("fontSize", 24, "TEXT");

  assert.deepEqual(change, { propertyPath: "fontSize", value: 24 });
});

test("fontWeight maps to the Figma fontWeight property", () => {
  const change = mapGocaraToFigmaProperty("fontWeight", 600, "TEXT");

  assert.deepEqual(change, { propertyPath: "fontWeight", value: 600 });
});

test("a valid hex color maps to normalized Figma RGBA", () => {
  const change = mapGocaraToFigmaProperty("color", "#1f2d28", "TEXT");

  assert.deepEqual(change, {
    propertyPath: "fills[0].color",
    value: { r: 0x1f / 255, g: 0x2d / 255, b: 0x28 / 255, a: 1 },
  });
});

test("a hex color with alpha maps to normalized Figma RGBA", () => {
  const change = mapGocaraToFigmaProperty("color", "#1f2d28ff", "TEXT");

  assert.deepEqual(change, {
    propertyPath: "fills[0].color",
    value: { r: 0x1f / 255, g: 0x2d / 255, b: 0x28 / 255, a: 1 },
  });
});

test("an invalid hex color is rejected", () => {
  assert.equal(mapGocaraToFigmaProperty("color", "not-a-color", "TEXT"), null);
});

test("width maps to the Figma width property", () => {
  const change = mapGocaraToFigmaProperty("width", 320, "FRAME");

  assert.deepEqual(change, { propertyPath: "width", value: 320 });
});

test("height maps to the Figma height property", () => {
  const change = mapGocaraToFigmaProperty("height", 240, "FRAME");

  assert.deepEqual(change, { propertyPath: "height", value: 240 });
});

test("borderRadius maps to the Figma cornerRadius property", () => {
  const change = mapGocaraToFigmaProperty("borderRadius", 8, "FRAME");

  assert.deepEqual(change, { propertyPath: "cornerRadius", value: 8 });
});

test("unsupported Gocara properties are rejected", () => {
  assert.equal(mapGocaraToFigmaProperty("margin", 12, "FRAME"), null);
  assert.equal(mapGocaraToFigmaProperty("padding", 12, "FRAME"), null);
  assert.equal(mapGocaraToFigmaProperty("x", 12, "FRAME"), null);
  assert.equal(mapGocaraToFigmaProperty("y", 12, "FRAME"), null);
  assert.equal(mapGocaraToFigmaProperty("alignment", "center", "FRAME"), null);
  assert.equal(mapGocaraToFigmaProperty("backgroundColor", "#ffffff", "FRAME"), null);
  assert.equal(mapGocaraToFigmaProperty("figmaNodeId", "12:0", "FRAME"), null);
});

test("invalid numeric values are rejected", () => {
  assert.equal(mapGocaraToFigmaProperty("fontSize", Number.NaN, "TEXT"), null);
  assert.equal(mapGocaraToFigmaProperty("fontSize", Number.POSITIVE_INFINITY, "TEXT"), null);
  assert.equal(mapGocaraToFigmaProperty("fontSize", -4, "TEXT"), null);
  assert.equal(mapGocaraToFigmaProperty("fontSize", "24", "TEXT"), null);
  assert.equal(mapGocaraToFigmaProperty("fontWeight", 40, "TEXT"), null);
  assert.equal(mapGocaraToFigmaProperty("width", Number.NaN, "FRAME"), null);
  assert.equal(mapGocaraToFigmaProperty("borderRadius", -1, "FRAME"), null);
});

test("invalid text values are rejected", () => {
  assert.equal(mapGocaraToFigmaProperty("text", 42, "TEXT"), null);
  assert.equal(mapGocaraToFigmaProperty("text", null, "TEXT"), null);
});

test("the mapper does not mutate its input", () => {
  const input = { property: "fontSize", value: 24, figmaNodeType: "TEXT" };

  mapGocaraToFigmaProperty(input.property, input.value, input.figmaNodeType);

  assert.deepEqual(input, { property: "fontSize", value: 24, figmaNodeType: "TEXT" });
});

test("node type restrictions behave safely", () => {
  assert.equal(mapGocaraToFigmaProperty("text", "Hello", "FRAME"), null);
  assert.deepEqual(mapGocaraToFigmaProperty("text", "Hello", "TEXT"), { propertyPath: "characters", value: "Hello" });
  assert.deepEqual(mapGocaraToFigmaProperty("text", "Hello", undefined), { propertyPath: "characters", value: "Hello" });
  assert.equal(mapGocaraToFigmaProperty("width", 100, "NOT_A_NODE_TYPE"), null);
});
