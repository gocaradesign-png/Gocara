import test from "node:test";
import assert from "node:assert/strict";
import { computeScoreDelta, VersionService } from "./version-service.ts";
import { StorageVersionRepository } from "../db/repositories/version-repository.ts";
import { JsonFileStorageAdapter } from "../db/adapters/json-file-adapter.ts";
import { INITIAL_DATABASE_SCHEMA } from "../db/schema.ts";
import type { EditorDocument } from "../domain/editor.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { unlinkSync, existsSync } from "node:fs";

test("computeScoreDelta calculates score differences, direction, and formatted labels", () => {
  const improved = computeScoreDelta(86, 72);
  assert.deepEqual(improved, { delta: 14, label: "+14", direction: "improved" });

  const regressed = computeScoreDelta(70, 85);
  assert.deepEqual(regressed, { delta: -15, label: "-15", direction: "regressed" });

  const unchanged = computeScoreDelta(80, 80);
  assert.deepEqual(unchanged, { delta: 0, label: "0", direction: "unchanged" });

  assert.equal(computeScoreDelta(undefined, 72), null);
  assert.equal(computeScoreDelta(80, null), null);
  assert.equal(computeScoreDelta(undefined, undefined), null);
});

test("VersionService saves version snapshots, computes progressive score deltas, and restores past state", async () => {
  const testDbFile = join(tmpdir(), `test-version-db-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);
  const adapter = new JsonFileStorageAdapter(testDbFile, INITIAL_DATABASE_SCHEMA);
  const repo = new StorageVersionRepository(adapter);
  const service = new VersionService(repo);

  try {
    const doc1: EditorDocument = {
      id: "doc-v1",
      width: 1280,
      height: 800,
      backgroundColor: "#ffffff",
      elements: [
        { id: "text-1", type: "text", text: "Original Heading", x: 40, y: 40, width: 300, height: 40 },
      ],
    };

    // Save Version 1 (Baseline: score 72)
    const v1 = await service.saveVersionSnapshot({
      projectId: "proj-1",
      label: "Baseline Design",
      editorDocument: doc1,
      score: 72,
      issueCount: 5,
    });

    assert.equal(v1.label, "Baseline Design");
    assert.equal(v1.score, 72);
    assert.equal(v1.scoreDelta, null); // No previous version
    assert.equal(v1.isCurrentVersion, true);

    const doc2: EditorDocument = {
      id: "doc-v2",
      width: 1280,
      height: 800,
      backgroundColor: "#ffffff",
      elements: [
        { id: "text-1", type: "text", text: "Improved High-Contrast Heading", x: 40, y: 40, width: 350, height: 40, color: "#111827" },
        { id: "btn-1", type: "button", text: "Get Started", x: 40, y: 100, width: 140, height: 44, backgroundColor: "#236249" },
      ],
    };

    // Save Version 2 (Improved: score 86)
    const v2 = await service.saveVersionSnapshot({
      projectId: "proj-1",
      label: "Contrast & CTA Improvement",
      editorDocument: doc2,
      score: 86,
      issueCount: 2,
      changes: ["color: #666 -> #111827", "added button: Get Started"],
    });

    assert.equal(v2.label, "Contrast & CTA Improvement");
    assert.equal(v2.score, 86);
    assert.equal(v2.scoreDelta, 14); // 86 - 72 = +14
    assert.equal(v2.isCurrentVersion, true);

    // Save Version 3 (Minor regression: score 82)
    const doc3: EditorDocument = {
      ...doc2,
      elements: [...doc2.elements, { id: "text-extra", type: "text", text: "Extra banner", x: 40, y: 160, width: 200, height: 30 }],
    };
    const v3 = await service.saveVersionSnapshot({
      projectId: "proj-1",
      label: "Added Promo Banner",
      editorDocument: doc3,
      score: 82,
      issueCount: 3,
    });
    assert.equal(v3.scoreDelta, -4); // 82 - 86 = -4

    // Retrieve all versions for the project (ordered newest first)
    const allVersions = await service.getVersions("proj-1");
    assert.equal(allVersions.length, 3);
    assert.equal(allVersions[0]?.id, v3.id);
    assert.equal(allVersions[0]?.scoreDelta, -4);
    assert.equal(allVersions[1]?.id, v2.id);
    assert.equal(allVersions[1]?.scoreDelta, 14);
    assert.equal(allVersions[2]?.id, v1.id);
    assert.equal(allVersions[2]?.scoreDelta, null);

    // Verify associated documents were loaded
    assert.equal(allVersions[1]?.editorDocument?.elements.length, 2);

    // Restore Version 1
    const restored = await service.restoreVersion("proj-1", v1.id);
    assert.equal(restored.version.id, v1.id);
    assert.equal(restored.version.isCurrentVersion, true);
    assert.equal(restored.editorDocument.elements[0]?.text, "Original Heading");

    // Verify v1 is now current and others are not
    const versionsAfterRestore = await service.getVersions("proj-1");
    const v1Updated = versionsAfterRestore.find((v) => v.id === v1.id);
    const v2Updated = versionsAfterRestore.find((v) => v.id === v2.id);
    assert.equal(v1Updated?.isCurrentVersion, true);
    assert.equal(v2Updated?.isCurrentVersion, false);
  } finally {
    if (existsSync(testDbFile)) {
      unlinkSync(testDbFile);
    }
  }
});

test("VersionService validates inputs", async () => {
  const testDbFile = join(tmpdir(), `test-version-db-val-${Date.now()}.json`);
  const adapter = new JsonFileStorageAdapter(testDbFile, INITIAL_DATABASE_SCHEMA);
  const repo = new StorageVersionRepository(adapter);
  const service = new VersionService(repo);

  try {
    await assert.rejects(
      async () => {
        await service.saveVersionSnapshot({
          projectId: "",
          label: "Valid Name",
          editorDocument: { id: "doc", width: 100, height: 100, backgroundColor: "#fff", elements: [] },
        });
      },
      /projectId is required/,
    );

    await assert.rejects(
      async () => {
        await service.saveVersionSnapshot({
          projectId: "proj-1",
          label: "",
          editorDocument: { id: "doc", width: 100, height: 100, backgroundColor: "#fff", elements: [] },
        });
      },
      /label must be between 1 and 100 characters/,
    );
  } finally {
    if (existsSync(testDbFile)) {
      unlinkSync(testDbFile);
    }
  }
});
