import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  BETA_ALLOWED_EVENTS,
  BETA_DEMO_PROJECT_ID,
  EARLY_ACCESS_LABEL,
  EARLY_ACCESS_SUBTITLE,
  GOCARA_APP_VERSION,
  buildSafeDiagnosticContext,
  createBetaErrorRecovery,
  getOnboardingStorageKey,
  isValidBetaEventName,
  sanitizeBetaRoute,
  sanitizeBetaText,
} from "./early-access.ts";
import { BetaService } from "./service.ts";
import {
  GocaraDatabase,
  INITIAL_DATABASE_SCHEMA,
  JsonFileStorageAdapter,
  MemoryStorageAdapter,
  seedDemoData,
} from "../db/index.ts";
import { ProjectService } from "../projects/service.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  createSampleDemoBundle,
  validateApprovedDesign,
} from "../workspace/dual-pane-helpers.ts";
import { generateUxAuditExportBundle } from "../workspace/ux-audit-export.ts";

function createTestBetaService() {
  const db = new GocaraDatabase(
    new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA)),
  );
  return { db, beta: new BetaService(db) };
}

test("Early Access constants and onboarding per-user key formatting", () => {
  assert.equal(GOCARA_APP_VERSION, "0.1.0");
  assert.equal(EARLY_ACCESS_LABEL, "Gocara Early Access");
  assert.equal(EARLY_ACCESS_SUBTITLE, "You're using Gocara Early Access.");
  assert.equal(getOnboardingStorageKey("user-123"), "gocara_early_access_onboarding_v1_user-123");
  assert.equal(getOnboardingStorageKey(null), "gocara_early_access_onboarding_v1_anon");
});

test("sanitizeBetaText and buildSafeDiagnosticContext strip all credential/secret patterns", () => {
  const dirtyText =
    "Figma failed with figd_SecretTokenValue123 and key=sk-ant-1234567890abcdef Bearer eyJhbGciOiJIUzI1NiJ9 password=mySecretPass cookie=sid_999";
  const cleaned = sanitizeBetaText(dirtyText);
  assert.equal(cleaned.includes("figd_SecretTokenValue123"), false);
  assert.equal(cleaned.includes("sk-ant-1234567890abcdef"), false);
  assert.equal(cleaned.includes("eyJhbGciOiJIUzI1NiJ9"), false);
  assert.equal(cleaned.includes("mySecretPass"), false);
  assert.equal(cleaned.includes("sid_999"), false);
  assert.ok(cleaned.includes("[redacted]"));

  const cleanRoute = sanitizeBetaRoute("https://localhost:3000/projects/proj-1?token=secret123&code=abc");
  assert.equal(cleanRoute, "/projects/proj-1");

  const diag = buildSafeDiagnosticContext({
    route: "/projects/proj-1?api_key=12345",
    workflowStep: "validate",
    projectId: "proj-1",
  });
  assert.deepEqual(diag, {
    appVersion: "0.1.0",
    route: "/projects/proj-1",
    workflowStep: "validate",
    projectId: "proj-1",
  });
});

test("BetaService persists feedback and bug reports locally and isolates Demo project ID", async () => {
  const { db, beta } = createTestBetaService();

  const feedback = await beta.submitFeedback({
    type: "bug",
    category: "Website Scan",
    tryingToDo: "Scan example.com desktop",
    message: "Timed out after scroll with Bearer abcdefgh123456",
    rating: 4,
    projectId: "proj-real-1",
    userId: "usr-beta-1",
    route: "/projects/proj-real-1?token=topsecret",
    workflowStep: "audit",
  });

  assert.ok(feedback.id.startsWith("fb-"));
  assert.equal(feedback.status, "recorded-locally");
  assert.equal(feedback.type, "bug");
  assert.equal(feedback.category, "Website Scan");
  assert.equal(feedback.rating, 4);
  assert.equal(feedback.route, "/projects/proj-real-1");
  assert.equal(feedback.message.includes("abcdefgh123456"), false);

  // Demo project feedback must not bind to demo ID
  const demoFeedback = await beta.submitFeedback({
    type: "ux-problem",
    message: "Demo feedback check",
    projectId: BETA_DEMO_PROJECT_ID,
    userId: "usr-beta-1",
    route: "/projects/northstar",
  });
  assert.equal(demoFeedback.projectId, undefined);

  const listed = await beta.listFeedback("usr-beta-1");
  assert.equal(listed.length, 2);

  // Feedback submission also logs local usage event
  const events = await beta.listUsageEvents();
  assert.equal(events.filter((e) => e.event === "feedback_submitted").length, 2);

  // Reject too short feedback
  await assert.rejects(
    async () => beta.submitFeedback({ type: "general", message: "no" }),
    /at least 3 characters/,
  );

  // Ensure DB still intact
  const users = await db.users.list();
  assert.ok(users.length >= 1);
});

test("BetaService persists feedback to JSON file database cleanly", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "gocara-beta-"));
  try {
    const dbPath = path.join(tmpDir, "gocara.json");
    const adapter = new JsonFileStorageAdapter(dbPath, seedDemoData(INITIAL_DATABASE_SCHEMA));
    const db = new GocaraDatabase(adapter);
    const beta = new BetaService(db);

    await beta.submitFeedback({
      type: "feature-request",
      message: "Please add CSV issue export",
      rating: 5,
      userId: "usr-file-1",
      route: "/home",
    });

    const rawJson = await fs.readFile(dbPath, "utf8");
    const parsed = JSON.parse(rawJson);
    assert.equal(parsed.betaFeedbacks.length, 1);
    assert.equal(parsed.betaFeedbacks[0].status, "recorded-locally");
    assert.equal(parsed.betaFeedbacks[0].message, "Please add CSV issue export");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("Beta usage metrics enforce safe event allowlist and reject unsupported events", async () => {
  const { beta } = createTestBetaService();

  for (const allowedEvent of BETA_ALLOWED_EVENTS) {
    assert.equal(isValidBetaEventName(allowedEvent), true);
  }
  assert.equal(isValidBetaEventName("arbitrary_secret_dump"), false);

  const ev = await beta.recordUsageEvent("validation_completed", "proj-real-9");
  assert.equal(ev.event, "validation_completed");
  assert.equal(ev.projectId, "proj-real-9");

  await assert.rejects(
    async () => beta.recordUsageEvent("unknown_event" as never),
    /Unsupported beta metric event/,
  );
});

test("Real new user sees 0 real projects isolated from seeded demo project", async () => {
  const adapter = new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA));
  const db = new GocaraDatabase(adapter);
  const projectService = new ProjectService(db);

  const realUserProjects = await projectService.listProjects({ ownerId: "usr-brand-new-beta-user" });
  assert.equal(realUserProjects.length, 0);

  const created = await projectService.createProject({
    name: "My Real Beta App",
    type: "WEBSITE",
    ownerId: "usr-brand-new-beta-user",
  });
  const afterCreate = await projectService.listProjects({ ownerId: "usr-brand-new-beta-user" });
  assert.equal(afterCreate.length, 1);
  assert.equal(afterCreate[0]?.id, created.id);
  assert.equal(afterCreate.some((p) => p.id === BETA_DEMO_PROJECT_ID), false);
});

test("createBetaErrorRecovery turns raw errors into calm actionable messages without stack traces", () => {
  const timeoutRec = createBetaErrorRecovery(
    "Error: page.goto: Timeout 30000ms exceeded.\n    at Object.capture (playwright.ts:45)",
    "website",
  );
  assert.equal(timeoutRec.title, "Could not scan this website");
  assert.equal(timeoutRec.message, "page.goto: Timeout 30000ms exceeded.");
  assert.equal(timeoutRec.canRetry, true);
  assert.equal(timeoutRec.canChangeUrl, true);
  assert.equal(timeoutRec.message.includes("playwright.ts"), false);

  const unavailableRec = createBetaErrorRecovery(
    "No Chromium capture engine is installed on this server.",
    "website",
  );
  assert.equal(unavailableRec.title, "Website scan failed");
  assert.equal(unavailableRec.message, "No Chromium capture engine is installed on this server.");

  const emptyWebsiteRec = createBetaErrorRecovery("", "website");
  assert.equal(emptyWebsiteRec.message, "The website capture service could not complete this scan.");

  const blockedRec = createBetaErrorRecovery("HTTP 403 Forbidden Cloudflare access denied", "website");
  assert.equal(blockedRec.title, "Website blocked automated access");
  assert.equal(blockedRec.message, "HTTP 403 Forbidden Cloudflare access denied");
  assert.equal(blockedRec.canChangeUrl, true);

  const screenshotRec = createBetaErrorRecovery(
    "Error: Failed to decode image buffer\n    at decodePng (image.ts:12)",
    "screenshot",
  );
  assert.equal(screenshotRec.title, "Could not process this screenshot");
  assert.equal(screenshotRec.message, "Failed to decode image buffer");
  assert.equal(screenshotRec.suggestions[0], "Use a valid PNG, JPG, or WebP image under 8 MB.");
  assert.equal(screenshotRec.canRetry, true);
  assert.equal(screenshotRec.canChangeUrl, false);

  const screenshotSecretRec = createBetaErrorRecovery(
    "bearer super-secret-token-value",
    "screenshot",
  );
  assert.equal(
    screenshotSecretRec.message,
    "Something went wrong while preparing your screenshot for audit.",
  );

  const screenshotEmptyRec = createBetaErrorRecovery("", "screenshot");
  assert.equal(
    screenshotEmptyRec.message,
    "Something went wrong while preparing your screenshot for audit.",
  );

  const figmaRec = createBetaErrorRecovery("Invalid node", "figma");
  assert.equal(figmaRec.title, "Could not load this Figma frame");
  assert.equal(figmaRec.message, "Invalid node");

  const figmaDetailedRec = createBetaErrorRecovery(
    "The Figma API request failed (HTTP 400): Invalid node IDs.\n    at requestJson (provider.ts:240)",
    "figma",
  );
  assert.equal(figmaDetailedRec.title, "Could not load this Figma frame");
  assert.equal(figmaDetailedRec.message, "The Figma API request failed (HTTP 400): Invalid node IDs.");
  assert.equal(figmaDetailedRec.message.includes("provider.ts"), false);

  const figmaEmptyRec = createBetaErrorRecovery("", "figma");
  assert.equal(
    figmaEmptyRec.message,
    "Something went wrong while connecting or reading the Figma selection.",
  );
});

test("Regression: Demo bundle Apply -> Validate -> Multi-format Export still operates cleanly", () => {
  const demo = createSampleDemoBundle("northstar");
  const initialSnap = createDesignSnapshot(demo.document, "Northstar Studio");
  const applied = applyFixesToDesignSnapshot(
    initialSnap,
    demo.fixes,
    demo.fixes.map((f) => f.id),
  );
  assert.ok(applied.changedCount >= 1);

  const { report } = validateApprovedDesign(
    applied.snapshot,
    demo.baselineScore,
    applied.fixes,
    demo.document,
  );
  assert.ok(report.validatedScore >= demo.baselineScore);

  const reactTw = generateUxAuditExportBundle({
    approvedDesign: applied.snapshot,
    validationReport: report,
    format: "react-tailwind",
    componentTitle: "Northstar Studio",
  });
  assert.equal(reactTw.allowed, true);
  assert.ok(reactTw.files.length >= 1);
});

test("BetaService routes all feedback and event operations through db.beta without direct adapter calls", async () => {
  const realDb = new GocaraDatabase(
    new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA)),
  );
  await realDb.init();

  const repoCalls = {
    createFeedback: 0,
    listFeedback: 0,
    recordEvent: 0,
    listEvents: 0,
  };

  const guardedDb = {
    init: () => realDb.init(),
    get adapter() {
      throw new Error("Direct adapter access is forbidden in BetaService");
    },
    beta: {
      createFeedback: async (record: Parameters<typeof realDb.beta.createFeedback>[0]) => {
        repoCalls.createFeedback += 1;
        return realDb.beta.createFeedback(record);
      },
      listFeedback: async () => {
        repoCalls.listFeedback += 1;
        return realDb.beta.listFeedback();
      },
      recordEvent: async (record: Parameters<typeof realDb.beta.recordEvent>[0]) => {
        repoCalls.recordEvent += 1;
        return realDb.beta.recordEvent(record);
      },
      listEvents: async () => {
        repoCalls.listEvents += 1;
        return realDb.beta.listEvents();
      },
    },
  } as unknown as GocaraDatabase;

  const beta = new BetaService(guardedDb);
  const saved = await beta.submitFeedback({
    type: "bug",
    message: "Repository routing verification",
    userId: "usr-beta-repo",
    route: "/home",
  });
  await beta.recordUsageEvent("audit_completed", "proj-beta-repo");
  const feedbackList = await beta.listFeedback("usr-beta-repo");
  const eventList = await beta.listUsageEvents();

  assert.equal(feedbackList.length, 1);
  assert.equal(feedbackList[0]?.id, saved.id);
  assert.equal(eventList.length, 2);
  assert.deepEqual(repoCalls, {
    createFeedback: 1,
    listFeedback: 1,
    recordEvent: 2,
    listEvents: 1,
  });

  const source = await fs.readFile(path.resolve("lib/beta/service.ts"), "utf8");
  assert.equal(source.includes(".adapter."), false);
});
