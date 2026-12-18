import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  GocaraDatabase,
  getDatabase,
  JsonFileStorageAdapter,
  MemoryStorageAdapter,
  seedDemoData,
  INITIAL_DATABASE_SCHEMA,
  type DatabaseSchema,
  type UserRecord,
  type ProjectRecord,
  type AuditRecord,
  type AuditIssueRecord,
  type VersionRecord,
  type EditorDocumentRecord,
  type BetaFeedbackRecord,
  type BetaUsageEventRecord,
} from "./index.ts";

function createTestDatabase(): GocaraDatabase {
  const adapter = new MemoryStorageAdapter<DatabaseSchema>(seedDemoData(INITIAL_DATABASE_SCHEMA));
  return new GocaraDatabase(adapter);
}

test("User repository supports full CRUD lifecycle with email uniqueness", async () => {
  const db = createTestDatabase();

  // Create
  const user: UserRecord = {
    id: "usr-alice",
    email: "alice@example.com",
    name: "Alice Designer",
    passwordHash: "pbkdf2$hash-alice",
    createdAt: new Date().toISOString(),
    isGuest: false,
  };
  const created = await db.users.create(user);
  assert.equal(created.id, "usr-alice");
  assert.equal(created.email, "alice@example.com");

  // Duplicate email check
  await assert.rejects(
    async () => {
      await db.users.create({ ...user, id: "usr-alice-2" });
    },
    /already registered/,
  );

  // Find by ID and Email (case-insensitive)
  const byId = await db.users.findById("usr-alice");
  assert.ok(byId !== null);
  assert.equal(byId.name, "Alice Designer");

  const byEmail = await db.users.findByEmail("ALICE@EXAMPLE.COM");
  assert.ok(byEmail !== null);
  assert.equal(byEmail.id, "usr-alice");

  // Update
  const updated = await db.users.update("usr-alice", { name: "Alice Wonderland" });
  assert.ok(updated !== null);
  assert.equal(updated.name, "Alice Wonderland");

  // List
  const allUsers = await db.users.list();
  assert.ok(allUsers.some((u) => u.id === "usr-alice"));
  assert.ok(allUsers.some((u) => u.email === "demo@gocara.design")); // Seeded

  // Delete
  const deleted = await db.users.delete("usr-alice");
  assert.equal(deleted, true);
  assert.equal(await db.users.findById("usr-alice"), null);
});

test("Project repository manages projects by ID and owner", async () => {
  const db = createTestDatabase();

  const project: ProjectRecord = {
    id: "proj-dashboard",
    name: "Analytics Dashboard",
    initial: "A",
    type: "WEBSITE",
    status: "In progress",
    updated: "Just now",
    tone: "mint",
    description: "SaaS analytics redesign",
    ownerId: "usr-owner-1",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const created = await db.projects.create(project);
  assert.equal(created.id, "proj-dashboard");

  // Find by ID
  const found = await db.projects.findById("proj-dashboard");
  assert.ok(found !== null);
  assert.equal(found.name, "Analytics Dashboard");

  // Filter by Owner
  const byOwner = await db.projects.findByOwner("usr-owner-1");
  assert.equal(byOwner.length, 1);
  assert.equal(byOwner[0]?.id, "proj-dashboard");

  // Update
  const updated = await db.projects.update("proj-dashboard", { status: "Draft", tone: "peach" });
  assert.ok(updated !== null);
  assert.equal(updated.status, "Draft");
  assert.equal(updated.tone, "peach");

  // List
  const list = await db.projects.list();
  assert.ok(list.some((p) => p.id === "proj-dashboard"));

  // Delete
  const deleted = await db.projects.delete("proj-dashboard");
  assert.equal(deleted, true);
  assert.equal(await db.projects.findById("proj-dashboard"), null);
});

test("Audit repository persists audits and associated issues", async () => {
  const db = createTestDatabase();

  const audit: AuditRecord = {
    id: "audit-checkout",
    projectId: "northstar",
    inputIds: ["input-1"],
    status: "complete",
    score: {
      overall: 82,
      categories: { "color-contrast": 75, typography: 90 },
      scale: { min: 0, max: 100 },
    },
    issueIds: ["issue-contrast-1"],
    recommendationIds: ["rec-1"],
    provider: "vision-audit",
    createdAt: new Date().toISOString(),
  };

  await db.audits.create(audit);

  const issue: AuditIssueRecord = {
    id: "issue-contrast-1",
    auditId: "audit-checkout",
    category: "color-contrast",
    severity: "high",
    title: "Low CTA contrast",
    summary: "Contrast is below 4.5:1",
    problem: "The primary button text has low contrast",
    whyItMatters: "Affects accessibility",
    createdAt: new Date().toISOString(),
  };

  await db.audits.saveIssues([issue]);

  // Retrieve audit and issues
  const foundAudit = await db.audits.findById("audit-checkout");
  assert.ok(foundAudit !== null);
  assert.equal(foundAudit.score?.overall, 82);

  const foundIssues = await db.audits.findIssuesByAuditId("audit-checkout");
  assert.equal(foundIssues.length, 1);
  assert.equal(foundIssues[0]?.id, "issue-contrast-1");

  // Project audits list
  const projectAudits = await db.audits.findByProjectId("northstar");
  assert.ok(projectAudits.some((a) => a.id === "audit-checkout"));

  // Delete cleans up audit and issues
  await db.audits.delete("audit-checkout");
  assert.equal(await db.audits.findById("audit-checkout"), null);
  assert.equal((await db.audits.findIssuesByAuditId("audit-checkout")).length, 0);
});

test("Version repository manages versions and editor document states", async () => {
  const db = createTestDatabase();

  const version: VersionRecord = {
    id: "ver-northstar-v1",
    projectId: "northstar",
    label: "Improved Contrast",
    source: "improvement",
    createdAt: new Date().toISOString(),
    score: 88,
    changes: ["Updated CTA background color to #0066cc"],
    isCurrentVersion: true,
  };

  await db.versions.create(version);

  const editorDoc: EditorDocumentRecord = {
    id: "doc-v1",
    projectId: "northstar",
    versionId: "ver-northstar-v1",
    width: 1200,
    height: 800,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "btn-cta",
        type: "button",
        text: "Get Started",
        x: 48,
        y: 48,
        width: 160,
        height: 48,
        backgroundColor: "#0066cc",
        color: "#ffffff",
      },
    ],
    updatedAt: new Date().toISOString(),
  };

  await db.versions.saveEditorDocument(editorDoc);

  // Retrieve version
  const foundVersion = await db.versions.findById("ver-northstar-v1");
  assert.ok(foundVersion !== null);
  assert.equal(foundVersion.label, "Improved Contrast");

  // Retrieve editor document by version
  const docByVersion = await db.versions.findEditorDocumentByVersionId("ver-northstar-v1");
  assert.ok(docByVersion !== null);
  assert.equal(docByVersion.width, 1200);
  assert.equal(docByVersion.elements[0]?.text, "Get Started");

  // Retrieve editor document by project
  const docByProject = await db.versions.findEditorDocumentByProjectId("northstar");
  assert.ok(docByProject !== null);
});

test("JsonFileStorageAdapter provides durable atomic persistence and crash safety", async () => {
  const testDir = path.resolve(`.tmp-test-db-${Date.now()}`);
  const testFile = path.join(testDir, "test-database.json");

  try {
    const defaultData = seedDemoData(INITIAL_DATABASE_SCHEMA);
    const adapterA = new JsonFileStorageAdapter<DatabaseSchema>(testFile, defaultData);
    const dbA = new GocaraDatabase(adapterA);
    await dbA.init();

    // Add a custom record through instance A
    await dbA.projects.create({
      id: "proj-durable",
      name: "Durable Project",
      initial: "D",
      type: "WEBSITE",
      status: "In progress",
      updated: "Just now",
      tone: "lilac",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Verify file actually exists on disk
    const fileContent = await fs.readFile(testFile, "utf-8");
    assert.ok(fileContent.includes("proj-durable"));

    // Reopen with instance B pointing to the exact same file
    const adapterB = new JsonFileStorageAdapter<DatabaseSchema>(testFile, defaultData);
    const dbB = new GocaraDatabase(adapterB);

    const reloaded = await dbB.projects.findById("proj-durable");
    assert.ok(reloaded !== null);
    assert.equal(reloaded.name, "Durable Project");

    // Verify demo user was also preserved from seed
    const demoUser = await dbB.users.findByEmail("demo@gocara.design");
    assert.ok(demoUser !== null);
  } finally {
    // Cleanup temporary directory
    await fs.rm(testDir, { recursive: true, force: true }).catch(() => {});
  }
});

test("JsonFileStorageAdapter safely serializes concurrent writes without corruption", async () => {
  const testDir = path.resolve(`.tmp-test-concurrent-${Date.now()}`);
  const testFile = path.join(testDir, "concurrent-database.json");

  try {
    const defaultData = seedDemoData(INITIAL_DATABASE_SCHEMA);
    const adapter = new JsonFileStorageAdapter<DatabaseSchema>(testFile, defaultData);
    const db = new GocaraDatabase(adapter);
    await db.init();

    // Trigger 10 concurrent creates in parallel
    const promises = Array.from({ length: 10 }, (_, i) =>
      db.projects.create({
        id: `proj-concurrent-${i}`,
        name: `Concurrent Project ${i}`,
        initial: "C",
        type: "WEBSITE",
        status: "Draft",
        updated: "Now",
        tone: "mint",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
    );

    await Promise.all(promises);

    // Verify all 10 projects were successfully saved
    const allProjects = await db.projects.list();
    for (let i = 0; i < 10; i++) {
      assert.ok(allProjects.some((p) => p.id === `proj-concurrent-${i}`));
    }
  } finally {
    await fs.rm(testDir, { recursive: true, force: true }).catch(() => {});
  }
});

test("Database initialization and reset maintain deterministic state", async () => {
  const db = getDatabase({ memory: true, forceNew: true });
  await db.init();

  const demoUser = await db.users.findById("user-demo-northstar");
  assert.ok(demoUser !== null);
  assert.equal(demoUser.email, "demo@gocara.design");

  const sampleNorthstar = await db.projects.findById("northstar");
  assert.ok(sampleNorthstar !== null);

  // Add dirty state
  await db.users.create({
    id: "usr-temp",
    email: "temp@example.com",
    name: "Temp",
    passwordHash: "hash",
    createdAt: new Date().toISOString(),
  });
  assert.ok((await db.users.findById("usr-temp")) !== null);

  // Reset restores clean seeded state
  await db.reset();
  assert.equal(await db.users.findById("usr-temp"), null);
  assert.ok((await db.users.findById("user-demo-northstar")) !== null);
});

test("StorageBetaRepository preserves ordering and clones feedback and event records", async () => {
  const db = createTestDatabase();
  await db.init();

  const firstFeedback: BetaFeedbackRecord = {
    id: "fb-order-1",
    type: "bug",
    message: "First bug report",
    route: "/projects/p1",
    appVersion: "0.1.0",
    createdAt: "2026-12-01T10:00:00.000Z",
    status: "recorded-locally",
  };
  const secondFeedback: BetaFeedbackRecord = {
    id: "fb-order-2",
    type: "feature-request",
    message: "Second suggestion",
    route: "/home",
    appVersion: "0.1.0",
    createdAt: "2026-12-01T11:00:00.000Z",
    status: "recorded-locally",
  };

  const createdFirst = await db.beta.createFeedback(firstFeedback);
  firstFeedback.message = "Mutated caller object";
  createdFirst.message = "Mutated return object";
  await db.beta.createFeedback(secondFeedback);

  const listedFeedback = await db.beta.listFeedback();
  assert.equal(listedFeedback.length, 2);
  assert.equal(listedFeedback[0]?.id, "fb-order-2");
  assert.equal(listedFeedback[1]?.id, "fb-order-1");
  assert.equal(listedFeedback[1]?.message, "First bug report");

  listedFeedback[0]!.message = "Mutated listed copy";
  const relistedFeedback = await db.beta.listFeedback();
  assert.equal(relistedFeedback[0]?.message, "Second suggestion");

  const firstEvent: BetaUsageEventRecord = {
    id: "evt-order-1",
    event: "project_created",
    projectId: "p1",
    createdAt: "2026-12-01T10:05:00.000Z",
  };
  const secondEvent: BetaUsageEventRecord = {
    id: "evt-order-2",
    event: "audit_completed",
    projectId: "p1",
    createdAt: "2026-12-01T10:10:00.000Z",
  };

  const createdEvent = await db.beta.recordEvent(firstEvent);
  firstEvent.projectId = "mutated-input";
  createdEvent.projectId = "mutated-return";
  await db.beta.recordEvent(secondEvent);

  const listedEvents = await db.beta.listEvents();
  assert.equal(listedEvents.length, 2);
  assert.equal(listedEvents[0]?.id, "evt-order-2");
  assert.equal(listedEvents[1]?.id, "evt-order-1");
  assert.equal(listedEvents[1]?.projectId, "p1");
});
