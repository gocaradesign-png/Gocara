import test from "node:test";
import assert from "node:assert/strict";
import { GocaraDatabase } from "../db/database.ts";
import { MemoryStorageAdapter } from "../db/adapters/memory-adapter.ts";
import { INITIAL_DATABASE_SCHEMA } from "../db/schema.ts";
import { hydrateProjectPersistedAudit } from "./audit-hydration.ts";
import type { FigmaExtractedFrameData } from "../domain/index.ts";

function buildSampleFrame(name: string): FigmaExtractedFrameData {
  return {
    fileKey: "file-moneygo",
    fileName: "MoneyGo Mobile",
    pageName: "Auth",
    rootNodeId: "12:34",
    rootNodeName: name,
    width: 390,
    height: 844,
    backgroundColor: "#FFFFFF",
    nodes: [
      {
        nodeId: "12:34",
        nodeName: name,
        nodeType: "FRAME",
        fills: ["#FFFFFF"],
        strokes: [],
        x: 0,
        y: 0,
        width: 390,
        height: 844,
        depth: 0,
      },
    ],
  };
}

async function createSeededDb() {
  const db = new GocaraDatabase(
    new MemoryStorageAdapter(structuredClone(INITIAL_DATABASE_SCHEMA)),
  );
  await db.init();

  await db.projects.create({
    id: "proj-moneygo",
    name: "MoneyGo",
    initial: "M",
    type: "MOBILE APP",
    status: "In progress",
    updated: "Today",
    tone: "lilac",
    ownerId: "user-1",
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
  });

  // Unrelated multi-MB historical input that must NOT be queried during ?auditId= hydration
  await db.designInputs.create({
    id: "inp-older-large",
    projectId: "proj-moneygo",
    kind: "figma",
    status: "ready",
    createdAt: "2026-12-23T00:00:00.000Z",
    source: "figma-capture",
    figma: {
      fileKey: "file-moneygo",
      nodeId: "1:1",
      connectionState: "connected",
      source: "figma-plugin",
      rootNodeName: "Huge Old Frame",
      figmaFrame: buildSampleFrame("Huge Old Frame"),
      imageDataUrl: `data:image/png;base64,${"A".repeat(4096)}`,
    },
  });

  await db.designInputs.create({
    id: "inp-target",
    projectId: "proj-moneygo",
    kind: "figma",
    status: "ready",
    createdAt: "2026-12-24T01:00:00.000Z",
    source: "figma-capture",
    figma: {
      fileKey: "file-moneygo",
      nodeId: "12:34",
      connectionState: "connected",
      source: "figma-plugin",
      rootNodeName: "MoneyGo Login",
      figmaFrame: buildSampleFrame("MoneyGo Login"),
      imageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    },
  });

  await db.audits.create({
    id: "audit-target",
    projectId: "proj-moneygo",
    inputIds: ["inp-target"],
    inputSource: "figma-capture",
    userId: "user-1",
    status: "complete",
    score: {
      overall: 82,
      categories: {},
      scale: { min: 0, max: 100 },
    },
    issueIds: ["issue-1"],
    recommendationIds: [],
    provider: "deterministic-evidence",
    createdAt: "2026-12-24T01:00:01.000Z",
    completedAt: "2026-12-24T01:00:02.000Z",
  });

  await db.audits.saveIssues([
    {
      id: "issue-1",
      auditId: "audit-target",
      category: "color-contrast",
      severity: "medium",
      title: "Low button contrast",
      summary: "Primary CTA contrast can be improved.",
      problem: "Foreground contrast is below 4.5:1.",
      whyItMatters: "Low contrast makes primary actions harder to read.",
      createdAt: "2026-12-24T01:00:01.000Z",
    },
  ]);

  return db;
}

test("hydrateProjectPersistedAudit loads only requested audit and linked input without calling designInputs.findByProjectId", async () => {
  const db = await createSeededDb();
  const findInputCalls: string[] = [];
  const origFindInputById = db.designInputs.findById.bind(db.designInputs);

  db.designInputs.findByProjectId = async () => {
    throw new Error("designInputs.findByProjectId must NOT be called during audit hydration");
  };
  db.audits.findByProjectId = async () => {
    throw new Error("audits.findByProjectId must NOT be called when requestedAuditId is provided");
  };
  db.designInputs.findById = async (id: string) => {
    findInputCalls.push(id);
    return origFindInputById(id);
  };

  const result = await hydrateProjectPersistedAudit(db, {
    projectId: "proj-moneygo",
    requestedAuditId: "audit-target",
  });

  assert.equal(result.status, "hydrated");
  if (result.status !== "hydrated") return;
  assert.deepEqual(findInputCalls, ["inp-target"]);
  assert.equal(result.audit.auditId, "audit-target");
  assert.equal(result.audit.inputId, "inp-target");
  assert.equal(result.audit.sourceLabel, "Figma · MoneyGo Login");
  assert.equal(result.audit.imageDataUrl, "data:image/png;base64,iVBORw0KGgo=");
  assert.equal(result.audit.issues.length, 1);
  assert.equal(result.audit.score?.overall, 82);
});

test("hydrateProjectPersistedAudit returns error instead of silent fallback when explicit auditId is missing or belongs to another project", async () => {
  const db = await createSeededDb();

  const missingResult = await hydrateProjectPersistedAudit(db, {
    projectId: "proj-moneygo",
    requestedAuditId: "audit-does-not-exist",
  });
  assert.equal(missingResult.status, "error");
  if (missingResult.status === "error") {
    assert.ok(!missingResult.message.includes("audit-does-not-exist"));
    assert.ok(!missingResult.message.includes("proj-moneygo"));
  }

  const wrongProjectResult = await hydrateProjectPersistedAudit(db, {
    projectId: "proj-other",
    requestedAuditId: "audit-target",
  });
  assert.equal(wrongProjectResult.status, "error");
});

test("hydrateProjectPersistedAudit returns error when explicit auditId has missing or incomplete plugin design input", async () => {
  const db = await createSeededDb();
  await db.audits.create({
    id: "audit-missing-input",
    projectId: "proj-moneygo",
    inputIds: ["inp-deleted"],
    inputSource: "figma-capture",
    userId: "user-1",
    status: "complete",
    issueIds: [],
    recommendationIds: [],
    createdAt: "2026-12-24T01:05:00.000Z",
  });

  const result = await hydrateProjectPersistedAudit(db, {
    projectId: "proj-moneygo",
    requestedAuditId: "audit-missing-input",
  });
  assert.equal(result.status, "error");
  if (result.status === "error") {
    assert.ok(!result.message.includes("inp-deleted"));
  }
});

test("hydrateProjectPersistedAudit surfaces safe error when repository throws during explicit auditId hydration", async () => {
  const db = await createSeededDb();
  db.audits.findById = async () => {
    throw new Error("postgresql://user:secret@host/db connection reset at pg.ts:42");
  };

  const result = await hydrateProjectPersistedAudit(db, {
    projectId: "proj-moneygo",
    requestedAuditId: "audit-target",
  });

  assert.equal(result.status, "error");
  if (result.status === "error") {
    assert.ok(!result.message.includes("postgresql://"));
    assert.ok(!result.message.includes("secret"));
    assert.ok(!result.message.includes("pg.ts"));
    assert.ok(!result.message.includes("audit-target"));
  }
});

test("hydrateProjectPersistedAudit resolves latest audit without calling designInputs.findByProjectId when auditId is omitted", async () => {
  const db = await createSeededDb();
  db.designInputs.findByProjectId = async () => {
    throw new Error("designInputs.findByProjectId must NOT be called");
  };

  const result = await hydrateProjectPersistedAudit(db, {
    projectId: "proj-moneygo",
  });

  assert.equal(result.status, "hydrated");
  if (result.status !== "hydrated") return;
  assert.equal(result.audit.auditId, "audit-target");
  assert.equal(result.audit.inputId, "inp-target");
});
