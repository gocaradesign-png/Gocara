import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildFigmaBridgeMutationManifest,
  getFigmaDeepLink,
  getFigmaWebLink,
  formatMutationSummary,
} from "./bridge-mutation-builder.ts";
import {
  createFigmaSyncSession,
  getFigmaSyncSession,
  clearAllSyncSessions,
} from "./sync-session.ts";
import type { EditorDocument } from "../domain/editor.ts";

test("buildFigmaBridgeMutationManifest detects property diffs accurately", () => {
  const initialDoc: EditorDocument = {
    id: "doc-1",
    width: 1280,
    height: 800,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "btn-submit",
        type: "button",
        text: "Submit",
        x: 40,
        y: 40,
        width: 120,
        height: 40,
        fontSize: 14,
        fontWeight: 400,
        color: "#ffffff",
        backgroundColor: "#236249",
        borderRadius: 4,
        padding: 8,
        margin: 0,
        figmaNodeId: "10:20",
      },
      {
        id: "heading-title",
        type: "text",
        text: "Welcome",
        x: 40,
        y: 10,
        width: 300,
        height: 30,
        fontSize: 20,
        fontWeight: 600,
        color: "#333333",
        figmaNodeId: "10:21",
      },
    ],
  };

  const modifiedDoc: EditorDocument = {
    id: "doc-1",
    width: 1280,
    height: 800,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "btn-submit",
        type: "button",
        text: "Confirm & Continue", // content change
        x: 40,
        y: 40,
        width: 160, // geometry change
        height: 48, // geometry change
        fontSize: 16, // typography change
        fontWeight: 600, // typography change
        color: "#f8faf8", // color change
        backgroundColor: "#1b4d3a", // color change
        borderRadius: 8, // geometry change
        padding: 14, // layout change
        margin: 12, // layout change
        figmaNodeId: "10:20",
      },
      {
        id: "heading-title",
        type: "text",
        text: "Welcome to Gocara", // content change
        x: 40,
        y: 10,
        width: 300,
        height: 30,
        fontSize: 24, // typography change
        fontWeight: 700, // typography change
        color: "#0f172a", // color change
        figmaNodeId: "10:21",
      },
    ],
  };

  const manifest = buildFigmaBridgeMutationManifest({
    initialDocument: initialDoc,
    modifiedDocument: modifiedDoc,
    fileKey: "a1b2c3d4e5f6",
    rootNodeId: "10:0",
  });

  assert.equal(manifest.version, "1.0.0");
  assert.equal(manifest.fileKey, "a1b2c3d4e5f6");
  assert.equal(manifest.rootNodeId, "10:0");

  // Summary counts check
  assert.equal(manifest.summary.contentFixes, 2); // 2 text updates
  assert.equal(manifest.summary.typographyFixes, 4); // 2 fontSize + 2 fontWeight
  assert.equal(manifest.summary.colorFixes, 3); // 2 for button (color, bg) + 1 for heading
  assert.equal(manifest.summary.layoutFixes, 2); // padding + margin
  assert.equal(manifest.summary.geometryFixes, 3); // width + height + borderRadius
  assert.equal(manifest.totalMutations, 14);

  // Target node verification
  const buttonMutations = manifest.mutations.filter((m) => m.nodeId === "10:20");
  assert.equal(buttonMutations.length, 10);
  assert.ok(buttonMutations.some((m) => m.property === "text" && m.newValue === "Confirm & Continue"));
  assert.ok(buttonMutations.some((m) => m.property === "padding" && m.newValue === 14));
  assert.ok(buttonMutations.some((m) => m.property === "backgroundColor" && m.newValue === "#1b4d3a"));
  assert.ok(buttonMutations.some((m) => m.property === "fontSize" && m.newValue === 16));

  const headingMutations = manifest.mutations.filter((m) => m.nodeId === "10:21");
  assert.equal(headingMutations.length, 4);
  assert.ok(headingMutations.some((m) => m.property === "text" && m.newValue === "Welcome to Gocara"));
  assert.ok(headingMutations.some((m) => m.property === "color" && m.newValue === "#0f172a"));

  // Summary text helper
  const formattedSummary = formatMutationSummary(manifest.summary);
  assert.ok(formattedSummary.includes("2 layout fixes"));
  assert.ok(formattedSummary.includes("3 color fixes"));
  assert.ok(formattedSummary.includes("4 typography adjustments"));
  assert.ok(formattedSummary.includes("2 content changes"));
  assert.ok(formattedSummary.includes("3 geometry fixes"));
});

test("buildFigmaBridgeMutationManifest handles elements without changes gracefully", () => {
  const doc: EditorDocument = {
    id: "doc-clean",
    width: 800,
    height: 600,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "txt-1",
        type: "text",
        text: "Unchanged",
        x: 0,
        y: 0,
        width: 100,
        height: 20,
        figmaNodeId: "1:1",
      },
    ],
  };

  const manifest = buildFigmaBridgeMutationManifest({
    initialDocument: doc,
    modifiedDocument: doc,
  });

  assert.equal(manifest.totalMutations, 0);
  assert.equal(manifest.mutations.length, 0);
  assert.equal(manifest.summary.totalFixes, 0);
  assert.equal(formatMutationSummary(manifest.summary), "No pending changes");
});

test("getFigmaDeepLink and getFigmaWebLink format URLs accurately", () => {
  assert.equal(
    getFigmaDeepLink("xyz123FileKey", "10:20"),
    "figma://file/xyz123FileKey?node-id=10%3A20",
  );
  assert.equal(
    getFigmaDeepLink("xyz123FileKey"),
    "figma://file/xyz123FileKey",
  );
  assert.equal(getFigmaDeepLink(""), null);

  assert.equal(
    getFigmaWebLink("xyz123FileKey", "10:20"),
    "https://www.figma.com/design/xyz123FileKey?node-id=10%3A20",
  );
  assert.equal(getFigmaWebLink(""), null);
});

test("Figma Sync Session lifecycle: creation, retrieval by 6-char code, and cleanup", () => {
  clearAllSyncSessions();

  const manifest = buildFigmaBridgeMutationManifest({
    modifiedDocument: {
      id: "doc-test",
      width: 100,
      height: 100,
      backgroundColor: "#fff",
      elements: [
        {
          id: "el-1",
          type: "text",
          text: "Updated",
          x: 0,
          y: 0,
          width: 50,
          height: 20,
          figmaNodeId: "5:5",
        },
      ],
    },
    fileKey: "mockFileKey123",
    rootNodeId: "5:0",
  });

  const session = createFigmaSyncSession(manifest, {
    projectId: "proj-123",
    fileKey: "mockFileKey123",
    rootNodeId: "5:0",
    ttlMinutes: 15,
  });

  // Verify 6-character code format
  assert.equal(session.code.length, 6);
  assert.match(session.code, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
  assert.equal(session.projectId, "proj-123");
  assert.equal(session.fileKey, "mockFileKey123");
  assert.equal(session.deepLinkUrl, "figma://file/mockFileKey123?node-id=5%3A0");
  assert.equal(session.manifest.totalMutations, 1);

  // Retrieve session
  const retrieved = getFigmaSyncSession(session.code);
  assert.ok(retrieved);
  assert.equal(retrieved.code, session.code);
  assert.equal(retrieved.manifest.mutations[0]?.newValue, "Updated");

  // Case-insensitive retrieval
  const lowerRetrieved = getFigmaSyncSession(session.code.toLowerCase());
  assert.ok(lowerRetrieved);
  assert.equal(lowerRetrieved.code, session.code);

  // Non-existent code returns null
  assert.equal(getFigmaSyncSession("ZZZZZZ"), null);
});
