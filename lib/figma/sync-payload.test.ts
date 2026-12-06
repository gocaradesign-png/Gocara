import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateSyncPayloadRequestBody,
  processSyncPayloadRequest,
  processGetSyncPayload,
  isValidEditorDocument,
} from "./sync-payload-schema.ts";
import { clearAllSyncSessions } from "./sync-session.ts";

test("isValidEditorDocument validates EditorDocument structure", () => {
  assert.equal(isValidEditorDocument(null), false);
  assert.equal(isValidEditorDocument("not an object"), false);
  assert.equal(isValidEditorDocument({ id: "1" }), false);
  assert.equal(
    isValidEditorDocument({
      id: "doc-1",
      elements: [],
      width: 100,
      height: 100,
    }),
    true,
  );
});

test("validateSyncPayloadRequestBody rejects invalid payloads", () => {
  const nullResult = validateSyncPayloadRequestBody(null);
  assert.equal(nullResult.ok, false);
  if (!nullResult.ok) assert.equal(nullResult.status, 400);

  const missingDocResult = validateSyncPayloadRequestBody({ projectId: "proj-1" });
  assert.equal(missingDocResult.ok, false);
  if (!missingDocResult.ok) {
    assert.equal(missingDocResult.status, 400);
    assert.ok(missingDocResult.error.includes("valid modified EditorDocument"));
  }
});

test("processSyncPayloadRequest processes valid payloads and registers sync session", () => {
  clearAllSyncSessions();

  const body = {
    projectId: "proj-test",
    fileKey: "figmaFile123",
    nodeId: "10:20",
    initialDocument: {
      id: "doc-init",
      width: 1280,
      height: 800,
      backgroundColor: "#ffffff",
      elements: [
        {
          id: "btn",
          type: "button",
          text: "Old",
          x: 0,
          y: 0,
          width: 100,
          height: 40,
          figmaNodeId: "10:20",
        },
      ],
    },
    modifiedDocument: {
      id: "doc-mod",
      width: 1280,
      height: 800,
      backgroundColor: "#ffffff",
      elements: [
        {
          id: "btn",
          type: "button",
          text: "New Label",
          x: 0,
          y: 0,
          width: 120,
          height: 44,
          padding: 12,
          color: "#111111",
          figmaNodeId: "10:20",
        },
      ],
    },
  };

  const result = processSyncPayloadRequest(body);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.status, 200);
    assert.equal(result.session.code.length, 6);
    assert.equal(result.session.fileKey, "figmaFile123");
    assert.equal(result.session.manifest.totalMutations, 5); // text, width, height, padding, color

    // Test processGetSyncPayload with the generated code
    const getResult = processGetSyncPayload(result.session.code);
    assert.equal(getResult.ok, true);
    if (getResult.ok) {
      assert.equal(getResult.status, 200);
      assert.equal(getResult.session.code, result.session.code);
      assert.equal(getResult.session.fileKey, "figmaFile123");
    }
  }
});

test("processGetSyncPayload rejects missing or unknown codes", () => {
  const missingResult = processGetSyncPayload(null);
  assert.equal(missingResult.ok, false);
  if (!missingResult.ok) assert.equal(missingResult.status, 400);

  const unknownResult = processGetSyncPayload("NONEXISTENT");
  assert.equal(unknownResult.ok, false);
  if (!unknownResult.ok) assert.equal(unknownResult.status, 404);
});
