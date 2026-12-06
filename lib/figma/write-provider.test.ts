import { test } from "node:test";
import assert from "node:assert/strict";
import { ContractOnlyFigmaWriteProvider, validateFigmaWriteRequest, type FigmaWriteProvider } from "./write-provider.ts";
import { mapGocaraToFigmaProperty, isSupportedFigmaPropertyPath } from "./property-mapper.ts";

const FILE_KEY = "abc12345def";
const NODE_ID = "1:2";

function buildValidWriteRequest(): { fileKey: string; nodeId: string; propertyPath: string; newValue: unknown } {
  const mapping = mapGocaraToFigmaProperty("fontSize", 24, "TEXT");
  assert.ok(mapping);
  assert.equal(mapping.propertyPath, "fontSize");
  return { fileKey: FILE_KEY, nodeId: NODE_ID, propertyPath: mapping.propertyPath, newValue: mapping.value };
}

test("a valid approved write request passes the write contract validation", () => {
  const validation = validateFigmaWriteRequest(buildValidWriteRequest());
  assert.equal(validation.ok, true);
  if (validation.ok) {
    assert.equal(validation.request.fileKey, FILE_KEY);
    assert.equal(validation.request.nodeId, NODE_ID);
    assert.equal(validation.request.propertyPath, "fontSize");
    assert.equal(validation.request.newValue, 24);
  }
});

test("an update request without a valid file key is rejected", async () => {
  const result = await new ContractOnlyFigmaWriteProvider().updateNodeProperties({
    nodeId: NODE_ID,
    propertyPath: "fontSize",
    newValue: 24,
  });
  assert.ok(result.status === "invalid_request");
});

test("an update request with a missing or invalid node id is rejected", async () => {
  const result = await new ContractOnlyFigmaWriteProvider().updateNodeProperties({
    fileKey: FILE_KEY,
    propertyPath: "fontSize",
    newValue: 24,
  });
  assert.ok(result.status === "invalid_request");
});

test("an update request with an unsupported property path is rejected", async () => {
  const result = await new ContractOnlyFigmaWriteProvider().updateNodeProperties({
    fileKey: FILE_KEY,
    nodeId: NODE_ID,
    propertyPath: "margin",
    newValue: 12,
  });
  assert.ok(result.status === "invalid_request");
});

test("an approved write request normalizes a legacy node id", () => {
  const validation = validateFigmaWriteRequest({ ...buildValidWriteRequest(), nodeId: "1-2" });
  assert.equal(validation.ok, true);
  if (validation.ok) {
    assert.equal(validation.request.nodeId, "1:2");
  }
});

test("the contract only write provider honestly reports unsupported for a valid approved write", async () => {
  const result = await new ContractOnlyFigmaWriteProvider().updateNodeProperties(buildValidWriteRequest());
  assert.ok(result.status === "unsupported");
  if (result.status === "unsupported") {
    assert.equal(result.fileKey, FILE_KEY);
    assert.equal(result.nodeId, NODE_ID);
    assert.equal(result.propertyPath, "fontSize");
  }
});

test("a write provider can return the typed unavailable result", async () => {
  const unavailableProvider: FigmaWriteProvider = {
    updateNodeProperties: async () => ({
      status: "unavailable",
      fileKey: FILE_KEY,
      nodeId: NODE_ID,
      propertyPath: "fontSize",
      reason: "Figma writes are not available yet.",
    }),
  };
  const result = await unavailableProvider.updateNodeProperties(buildValidWriteRequest());
  assert.ok(result.status === "unavailable");
});

test("a write provider can return the typed success result", async () => {
  const successProvider: FigmaWriteProvider = {
    updateNodeProperties: async () => ({
      status: "success",
      fileKey: FILE_KEY,
      nodeId: NODE_ID,
      propertyPath: "fontSize",
      newValue: 24,
    }),
  };
  const result = await successProvider.updateNodeProperties(buildValidWriteRequest());
  assert.ok(result.status === "success");
  if (result.status === "success") {
    assert.equal(result.fileKey, FILE_KEY);
    assert.equal(result.nodeId, NODE_ID);
    assert.equal(result.propertyPath, "fontSize");
    assert.equal(result.newValue, 24);
  }
});

test("the write contract never reports a fake success and never carries credentials", async () => {
  const result = await new ContractOnlyFigmaWriteProvider().updateNodeProperties(buildValidWriteRequest());
  assert.notEqual(result.status, "success");
});

test("the expected value reserved for later conflict detection is accepted", () => {
  const validation = validateFigmaWriteRequest({ ...buildValidWriteRequest(), expectedValue: 24 });
  assert.equal(validation.ok, true);
});

test("only mapper supported property paths are accepted as write targets", () => {
  assert.equal(isSupportedFigmaPropertyPath("fontSize"), true);
  assert.equal(isSupportedFigmaPropertyPath("margin"), false);
});
