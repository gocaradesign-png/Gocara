import { test } from "node:test";
import assert from "node:assert/strict";
import { ContractOnlyExportProvider } from "./provider.ts";
import { isExportFormat, validateExportRequest } from "./validation.ts";

const validRequest = {
  projectId: "northstar",
  designInputId: "local-screenshot-123",
  format: "png",
  document: {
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
  },
};

test("PNG, JPG, and PDF are supported export contract formats", () => {
  assert.equal(isExportFormat("png"), true);
  assert.equal(isExportFormat("jpg"), true);
  assert.equal(isExportFormat("pdf"), true);
});

test("unknown export formats are rejected", () => {
  assert.equal(isExportFormat("svg"), false);
  assert.equal(isExportFormat(null), false);
});

test("a valid export request validates its project, input, format, and editor design", () => {
  const validation = validateExportRequest(validRequest);

  assert.equal(validation.ok, true);
  if (validation.ok) {
    assert.equal(validation.request.projectId, "northstar");
    assert.equal(validation.request.designInputId, "local-screenshot-123");
    assert.equal(validation.request.format, "png");
    assert.equal(validation.request.document.elements.length, 1);
  }
});

test("invalid formats and mismatched design inputs are rejected", () => {
  assert.equal(validateExportRequest({ ...validRequest, format: "svg" }).ok, false);
  assert.equal(validateExportRequest({
    ...validRequest,
    designInputId: "another-input",
  }).ok, false);
});

test("the contract-only provider rejects invalid requests", async () => {
  const result = await new ContractOnlyExportProvider().exportDesign({
    ...validRequest,
    projectId: "../other-project",
  });

  assert.equal(result.status, "invalid_request");
});

test("the contract-only provider truthfully reports unsupported without a fake file", async () => {
  const result = await new ContractOnlyExportProvider().exportDesign(validRequest);

  assert.equal(result.status, "unsupported");
  if (result.status === "unsupported") {
    assert.equal(result.format, "png");
    assert.equal("fileName" in result, false);
    assert.equal("downloadUrl" in result, false);
  }
});

test("API export request validation rejects unexpected fields", () => {
  const validation = validateExportRequest({ ...validRequest, accessToken: "secret" });

  assert.equal(validation.ok, false);
});
