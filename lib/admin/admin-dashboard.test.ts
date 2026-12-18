import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { BetaService } from "../beta/service.ts";
import {
  GocaraDatabase,
  INITIAL_DATABASE_SCHEMA,
  MemoryStorageAdapter,
  seedDemoData,
} from "../db/index.ts";
import {
  ADMIN_ACTIVE_WINDOW_MS,
  recordAppVisit,
  recordUserHeartbeat,
  recordUserLoginActivity,
  recordUserLogoutActivity,
} from "../analytics/tracking.ts";
import { evaluateAdminRouteAccess } from "../auth/admin.ts";
import { AuthService } from "../auth/service.ts";
import { InMemoryUserStore } from "../auth/store.ts";
import {
  buildUserActivityCsv,
  getAdminActivity,
  getAdminDashboardSnapshot,
  getAdminFeedback,
  getAdminOverview,
  getAdminSuggestions,
  getAdminUserActivity,
  getAdminUsers,
  loadProtectedAdminDashboard,
  toSafeAdminUser,
} from "./service.ts";

const OWNER_GOOGLE_SUB = "108888888888888888888";
const OTHER_GOOGLE_SUB = "209999999999999999999";

function withEnv<T>(name: string, value: string | undefined, fn: () => Promise<T>): Promise<T> {
  const previous = process.env[name];
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
  return fn().finally(() => {
    if (previous === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = previous;
    }
  });
}

async function createSeededTestEnv() {
  const db = new GocaraDatabase(new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA)));
  await db.init();

  const userStore = new InMemoryUserStore(db.users);
  const auth = new AuthService(userStore);

  const ownerLogin = await auth.signInWithVerifiedOAuth({
    email: "gocara.design@gmail.com",
    name: "Gocara Owner",
    provider: "google",
    providerAccountId: OWNER_GOOGLE_SUB,
  });
  const nonOwnerGoogle = await auth.signInWithVerifiedOAuth({
    email: "someone.else@gmail.com",
    name: "Other User",
    provider: "google",
    providerAccountId: OTHER_GOOGLE_SUB,
  });
  const passwordUser = await auth.signUp({
    email: "designer@example.com",
    password: "StrongPassword123!",
    name: "Designer Example",
  });

  assert.equal(ownerLogin.status, "authenticated");
  assert.equal(nonOwnerGoogle.status, "authenticated");
  assert.equal(passwordUser.status, "authenticated");
  if (
    ownerLogin.status !== "authenticated" ||
    nonOwnerGoogle.status !== "authenticated" ||
    passwordUser.status !== "authenticated"
  ) {
    throw new Error("Unexpected test auth failure");
  }

  const ownerSession = (await auth.verifySession(ownerLogin.sessionToken))!;
  const nonOwnerSession = (await auth.verifySession(nonOwnerGoogle.sessionToken))!;
  const passwordSession = (await auth.verifySession(passwordUser.sessionToken))!;

  const nowMs = Date.parse("2026-12-18T10:00:00.000Z");

  // Record session login & heartbeat for owner (within 5-min window -> Online),
  // login + older activity for nonOwner (> 5-min window -> Offline),
  // login + explicit logout for passwordUser (even within 5-min -> Offline!)
  await recordUserLoginActivity(ownerSession, db, nowMs - 2 * 60_000);
  await recordUserHeartbeat(ownerSession, db, nowMs - 60_000);

  await recordUserLoginActivity(nonOwnerSession, db, nowMs - 20 * 60_000);
  await recordUserHeartbeat(nonOwnerSession, db, nowMs - ADMIN_ACTIVE_WINDOW_MS - 30_000);

  await recordUserLoginActivity(passwordSession, db, nowMs - 3 * 60_000);
  await recordUserLogoutActivity(passwordSession, db, nowMs - 60_000);

  // Record visits: two refreshes by same visitor inside 30-min window = 1 visit;
  // another visitor = 2nd visit; /admin visit must NOT count!
  await recordAppVisit({ visitorKey: "vis-1", path: "/", nowMs: nowMs - 4 * 60_000 }, db);
  await recordAppVisit({ visitorKey: "vis-1", path: "/home", nowMs: nowMs - 3 * 60_000 }, db);
  await recordAppVisit({ visitorKey: "vis-2", path: "/guide", nowMs: nowMs - 2 * 60_000 }, db);
  await recordAppVisit({ visitorKey: "vis-admin", path: "/admin", nowMs }, db);

  // Create real audits + design inputs across Website URL, Figma, and Image Upload
  const projectA = await db.projects.create({
    id: "proj-real-1",
    name: "SaaS Landing",
    initial: "S",
    type: "WEBSITE",
    status: "In progress",
    updated: "Just now",
    tone: "mint",
    ownerId: passwordSession.user.id,
    createdAt: "2026-12-18T08:00:00.000Z",
    updatedAt: "2026-12-18T09:50:00.000Z",
  });

  await db.designInputs.create({
    id: "inp-web-1",
    projectId: projectA.id,
    kind: "website",
    status: "ready",
    source: "website-capture",
    createdAt: "2026-12-18T09:50:00.000Z",
  });
  await db.audits.create({
    id: "aud-web-1",
    projectId: projectA.id,
    inputIds: ["inp-web-1"],
    inputSource: "website-capture",
    userId: passwordSession.user.id,
    status: "complete",
    issueIds: ["i1"],
    recommendationIds: ["r1"],
    createdAt: "2026-12-18T09:50:00.000Z", // Today
  });

  await db.audits.create({
    id: "aud-fig-1",
    projectId: projectA.id,
    inputIds: [],
    inputSource: "figma-capture",
    userId: nonOwnerSession.user.id,
    status: "complete",
    issueIds: [],
    recommendationIds: [],
    createdAt: "2026-12-15T10:00:00.000Z", // Within Week
  });

  await db.audits.create({
    id: "aud-img-1",
    projectId: projectA.id,
    inputIds: [],
    inputSource: "uploaded-screenshot",
    userId: passwordSession.user.id,
    status: "complete",
    issueIds: [],
    recommendationIds: [],
    createdAt: "2026-12-01T10:00:00.000Z", // Within Month
  });

  return { db, ownerSession, nonOwnerSession, passwordSession, nowMs };
}

describe("Gocara Corporate Admin Dashboard & API", () => {
  it("computes real KPIs, period audits, visit deduplication, active-now window, and input split excluding demo user", async () => {
    const { db, ownerSession, nowMs } = await createSeededTestEnv();

    await withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, async () => {
      assert.deepEqual(evaluateAdminRouteAccess("/admin", ownerSession), { allowed: true });

      const result = await loadProtectedAdminDashboard({
        getSessionFn: async () => ownerSession,
        db,
        nowMs,
      });

      assert.equal(result.status, "authorized");
      if (result.status !== "authorized") return;

      const { overview, userActivity } = result.snapshot;

      // Demo user excluded: 3 real registered users
      assert.equal(overview.totalSignups, 3);
      assert.equal(userActivity.some((u) => u.email === "demo@gocara.design"), false);

      // Only ownerSession is within 5-minute window and not logged out
      assert.equal(overview.activeNow, 1);

      // 2 unique visit windows (refresh on vis-1 deduplicated, /admin ignored)
      assert.equal(overview.totalVisits, 2);

      // Period counts on real audits
      assert.deepEqual(overview.auditsRun, {
        today: 1,
        week: 2,
        month: 3,
        all: 3,
      });

      // Input Type Split (1 Website URL, 1 Figma, 1 Image Upload)
      assert.equal(overview.inputTypeSplit.total, 3);
      assert.equal(overview.inputTypeSplit.websiteUrl.count, 1);
      assert.equal(overview.inputTypeSplit.figma.count, 1);
      assert.equal(overview.inputTypeSplit.imageUpload.count, 1);
      assert.equal(overview.inputTypeSplit.websiteUrl.percentage, 33);

      // Per-user session & audit attribution
      const ownerRow = userActivity.find((r) => r.email === "gocara.design@gmail.com");
      const nonOwnerRow = userActivity.find((r) => r.email === "someone.else@gmail.com");
      const passwordRow = userActivity.find((r) => r.email === "designer@example.com");

      assert.equal(ownerRow?.status, "online");
      assert.equal(ownerRow?.lastActiveOrLogoutTime, null);
      assert.equal(nonOwnerRow?.status, "offline");
      assert.ok(nonOwnerRow?.lastActiveOrLogoutTime !== null);
      assert.equal(nonOwnerRow?.auditsRun, 1);
      assert.deepEqual(nonOwnerRow?.inputsUsed, ["Figma"]);

      // Explicit logout marks user Offline even within 5-min window
      assert.equal(passwordRow?.status, "offline");
      assert.equal(passwordRow?.auditsRun, 2);
      assert.deepEqual(passwordRow?.inputsUsed, ["Website URL", "Image Upload"]);

      // Safe CSV generation
      const csv = buildUserActivityCsv(userActivity);
      assert.ok(csv.includes("User Name,User Email,Status,Login Time,Logout / Last Active,Audits Run,Input Used"));
      assert.ok(csv.includes("Active now"));
      assert.ok(csv.includes("Website URL; Image Upload"));
    });
  });

  it("shows empty zero states honestly when no real users, visits, or inputs exist", async () => {
    const emptyDb = new GocaraDatabase(new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA)));
    const snapshot = await getAdminDashboardSnapshot(emptyDb);

    assert.equal(snapshot.overview.totalSignups, 0);
    assert.equal(snapshot.overview.activeNow, 0);
    assert.equal(snapshot.overview.totalVisits, 0);
    assert.deepEqual(snapshot.overview.auditsRun, { today: 0, week: 0, month: 0, all: 0 });
    assert.equal(snapshot.overview.inputTypeSplit.total, 0);
    assert.deepEqual(snapshot.userActivity, []);
  });

  it("blocks non-admin and unauthenticated users from /admin before querying database", async () => {
    const { db, nonOwnerSession, passwordSession } = await createSeededTestEnv();

    await withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, async () => {
      assert.deepEqual(evaluateAdminRouteAccess("/admin", null), {
        allowed: false,
        action: "redirect-login",
        status: 302,
      });
      const unauthResult = await loadProtectedAdminDashboard({
        getSessionFn: async () => null,
        db,
      });
      assert.equal(unauthResult.status, "unauthenticated");

      assert.equal(evaluateAdminRouteAccess("/admin", nonOwnerSession).allowed, false);
      const wrongGoogleResult = await loadProtectedAdminDashboard({
        getSessionFn: async () => nonOwnerSession,
        db,
      });
      assert.equal(wrongGoogleResult.status, "forbidden");

      assert.equal(evaluateAdminRouteAccess("/admin", passwordSession).allowed, false);
      const passwordResult = await loadProtectedAdminDashboard({
        getSessionFn: async () => passwordSession,
        db,
      });
      assert.equal(passwordResult.status, "forbidden");
    });
  });

  it("rejects non-admin users across all /api/admin/* endpoints", async () => {
    const { nonOwnerSession, passwordSession } = await createSeededTestEnv();
    const endpoints = [
      "/api/admin/overview",
      "/api/admin/users",
      "/api/admin/audits",
    ];

    await withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, async () => {
      for (const endpoint of endpoints) {
        const unauthDecision = evaluateAdminRouteAccess(endpoint, null);
        assert.equal(unauthDecision.allowed, false);
        if (!unauthDecision.allowed) assert.equal(unauthDecision.status, 401);

        const wrongGoogleDecision = evaluateAdminRouteAccess(endpoint, nonOwnerSession);
        assert.equal(wrongGoogleDecision.allowed, false);
        if (!wrongGoogleDecision.allowed) assert.equal(wrongGoogleDecision.status, 403);

        const passwordDecision = evaluateAdminRouteAccess(endpoint, passwordSession);
        assert.equal(passwordDecision.allowed, false);
        if (!passwordDecision.allowed) assert.equal(passwordDecision.status, 403);
      }
    });
  });

  it("never returns passwordHash, tokens, secrets, or sensitive auth fields from user/admin queries", async () => {
    const { db, nowMs } = await createSeededTestEnv();

    const rawUser = await db.users.findByEmail("designer@example.com");
    assert.ok(rawUser !== null && rawUser.passwordHash.startsWith("pbkdf2$"));

    const safeSingle = toSafeAdminUser(rawUser);
    assert.deepEqual(Object.keys(safeSingle).sort(), ["createdAt", "email", "id", "name"]);

    const [overview, usersRes, activityRes, snapshot] = await Promise.all([
      getAdminOverview(db, nowMs),
      getAdminUsers(db, nowMs),
      getAdminUserActivity(db, nowMs),
      getAdminDashboardSnapshot(db, nowMs),
    ]);

    for (const u of usersRes.users) {
      assert.deepEqual(Object.keys(u).sort(), ["createdAt", "email", "id", "name"]);
    }

    const serialized = JSON.stringify({
      overview,
      usersRes,
      activityRes,
      snapshot,
    });

    assert.equal(serialized.includes("passwordHash"), false);
    assert.equal(serialized.includes("pbkdf2$"), false);
    assert.equal(serialized.includes("sessionId"), false);
    assert.equal(serialized.includes("sessionToken"), false);
    assert.equal(serialized.includes("googleSub"), false);
    assert.equal(serialized.includes("GOCARA_ADMIN_GOOGLE_SUB"), false);
  });

  it("reads feedback, suggestions, and activity through repositories without direct db.adapter access", async () => {
    const { db, passwordSession } = await createSeededTestEnv();
    const beta = new BetaService(db);

    await beta.submitFeedback({
      type: "bug",
      category: "Export",
      message: "PNG crop feels tight on mobile preview",
      rating: 4,
      userId: passwordSession.user.id,
      route: "/projects/proj-1",
    });

    await beta.submitFeedback({
      type: "feature-request",
      category: "Workflow",
      message: "Add keyboard shortcut to toggle annotations",
      rating: 5,
      userId: passwordSession.user.id,
      route: "/projects/proj-1",
    });

    const guardedDb = {
      init: () => db.init(),
      users: db.users,
      beta: db.beta,
      get adapter() {
        throw new Error("Direct adapter access is forbidden in admin beta queries");
      },
    } as unknown as GocaraDatabase;

    const [feedbackRes, suggestionsRes, activityRes] = await Promise.all([
      getAdminFeedback(guardedDb),
      getAdminSuggestions(guardedDb),
      getAdminActivity(guardedDb, 15),
    ]);

    assert.equal(feedbackRes.total, 1);
    assert.equal(feedbackRes.feedback[0]?.type, "bug");
    assert.equal(feedbackRes.feedback[0]?.userEmail, "designer@example.com");
    assert.equal(feedbackRes.feedback[0]?.userName, "Designer Example");

    assert.equal(suggestionsRes.total, 1);
    assert.equal(suggestionsRes.suggestions[0]?.type, "feature-request");
    assert.equal(suggestionsRes.suggestions[0]?.userEmail, "designer@example.com");

    assert.equal(activityRes.total, 5);
    assert.equal(activityRes.activity.filter((a) => a.kind === "user").length, 3);
    assert.equal(activityRes.activity.filter((a) => a.kind === "feedback").length, 1);
    assert.equal(activityRes.activity.filter((a) => a.kind === "suggestion").length, 1);

    const serialized = JSON.stringify({ feedbackRes, suggestionsRes, activityRes });
    assert.equal(serialized.includes("passwordHash"), false);
    assert.equal(serialized.includes("pbkdf2$"), false);

    const source = await fs.readFile(path.resolve("lib/admin/service.ts"), "utf8");
    assert.equal(source.includes(".adapter."), false);
  });
});
