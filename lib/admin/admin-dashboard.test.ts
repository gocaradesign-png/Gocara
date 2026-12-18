import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GocaraDatabase,
  INITIAL_DATABASE_SCHEMA,
  MemoryStorageAdapter,
  seedDemoData,
} from "../db/index.ts";
import { evaluateAdminRouteAccess } from "../auth/admin.ts";
import { AuthService } from "../auth/service.ts";
import { InMemoryUserStore } from "../auth/store.ts";
import { BetaService } from "../beta/service.ts";
import {
  getAdminActivity,
  getAdminDashboardSnapshot,
  getAdminFeedback,
  getAdminOverview,
  getAdminSuggestions,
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
  const beta = new BetaService(db);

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

  // Real feedback + suggestion entries submitted through BetaService
  await beta.submitFeedback({
    type: "bug",
    category: "Figma",
    message: "Frame import timed out once on large workspace file",
    rating: 4,
    userId: passwordUser.user.id,
    userEmail: passwordUser.user.email,
    userName: passwordUser.user.name,
    route: "/projects/demo",
  });

  await beta.submitFeedback({
    type: "feature-request",
    message: "Add bulk export for multiple Figma frames at once",
    userId: nonOwnerGoogle.user.id,
    userEmail: nonOwnerGoogle.user.email,
    userName: nonOwnerGoogle.user.name,
    route: "/home",
  });

  const ownerSession = await auth.verifySession(ownerLogin.sessionToken);
  const nonOwnerSession = await auth.verifySession(nonOwnerGoogle.sessionToken);
  const passwordSession = await auth.verifySession(passwordUser.sessionToken);

  return { db, ownerSession, nonOwnerSession, passwordSession };
}

describe("Gocara Admin Dashboard & API", () => {
  it("allows verified owner admin to access /admin and shows Total Users, New Users, Feedback, Suggestions, and Recent Activity", async () => {
    const { db, ownerSession } = await createSeededTestEnv();
    const fixedNow = Date.now() + 1000;

    await withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, async () => {
      assert.deepEqual(evaluateAdminRouteAccess("/admin", ownerSession), { allowed: true });

      const result = await loadProtectedAdminDashboard({
        getSessionFn: async () => ownerSession,
        db,
        nowMs: fixedNow,
      });

      assert.equal(result.status, "authorized");
      if (result.status !== "authorized") return;

      const { overview, recentUsers, recentFeedback, recentSuggestions, recentActivity } =
        result.snapshot;

      // Demo user (2026-01-01) + 3 newly created accounts = 4 total, 3 new within last 30 days
      assert.equal(overview.totals.totalUsers, 4);
      assert.equal(overview.totals.newUsersLast30Days, 3);
      assert.equal(overview.totals.feedback, 1);
      assert.equal(overview.totals.suggestions, 1);

      // Removed KPIs & fake visitor metrics must NOT appear in admin overview
      assert.equal("projects" in overview.totals, false);
      assert.equal("audits" in overview.totals, false);
      assert.equal("certificates" in overview.totals, false);
      assert.equal("visitorAnalytics" in overview, false);

      assert.ok(recentUsers.some((u) => u.email === "gocara.design@gmail.com"));
      assert.equal(recentFeedback.length, 1);
      assert.equal(recentFeedback[0]?.userEmail, "designer@example.com");
      assert.equal(recentFeedback[0]?.userName, "Designer Example");
      assert.equal(recentFeedback[0]?.status, "recorded-locally");

      assert.equal(recentSuggestions.length, 1);
      assert.equal(recentSuggestions[0]?.type, "feature-request");
      assert.equal(recentSuggestions[0]?.userEmail, "someone.else@gmail.com");

      // Recent activity combines registrations, feedback, and suggestions
      assert.ok(recentActivity.some((a) => a.kind === "user"));
      assert.ok(recentActivity.some((a) => a.kind === "feedback"));
      assert.ok(recentActivity.some((a) => a.kind === "suggestion"));
    });
  });

  it("handles empty feedback, suggestions, and activity cleanly without fake data", async () => {
    const emptyDb = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
    const snapshot = await getAdminDashboardSnapshot(emptyDb);

    assert.equal(snapshot.overview.totals.totalUsers, 1); // seedDemoData creates demo user on init()
    assert.equal(snapshot.overview.totals.feedback, 0);
    assert.equal(snapshot.overview.totals.suggestions, 0);
    assert.deepEqual(snapshot.recentFeedback, []);
    assert.deepEqual(snapshot.recentSuggestions, []);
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
      "/api/admin/feedback",
      "/api/admin/suggestions",
      "/api/admin/activity",
    ];

    await withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, async () => {
      for (const endpoint of endpoints) {
        const unauthDecision = evaluateAdminRouteAccess(endpoint, null);
        assert.equal(unauthDecision.allowed, false);
        if (!unauthDecision.allowed) {
          assert.equal(unauthDecision.status, 401);
        }

        const wrongGoogleDecision = evaluateAdminRouteAccess(endpoint, nonOwnerSession);
        assert.equal(wrongGoogleDecision.allowed, false);
        if (!wrongGoogleDecision.allowed) {
          assert.equal(wrongGoogleDecision.status, 403);
        }

        const passwordDecision = evaluateAdminRouteAccess(endpoint, passwordSession);
        assert.equal(passwordDecision.allowed, false);
        if (!passwordDecision.allowed) {
          assert.equal(passwordDecision.status, 403);
        }
      }
    });
  });

  it("never returns passwordHash, tokens, secrets, or sensitive auth fields from user/admin queries", async () => {
    const { db } = await createSeededTestEnv();

    const rawUser = await db.users.findByEmail("designer@example.com");
    assert.ok(rawUser !== null && rawUser.passwordHash.startsWith("pbkdf2$"));

    const safeSingle = toSafeAdminUser(rawUser);
    assert.deepEqual(Object.keys(safeSingle).sort(), ["createdAt", "email", "id", "name"]);
    assert.equal("passwordHash" in safeSingle, false);

    const [overview, usersRes, feedbackRes, suggestionsRes, activityRes, snapshot] =
      await Promise.all([
        getAdminOverview(db),
        getAdminUsers(db),
        getAdminFeedback(db),
        getAdminSuggestions(db),
        getAdminActivity(db),
        getAdminDashboardSnapshot(db),
      ]);

    for (const u of usersRes.users) {
      assert.deepEqual(Object.keys(u).sort(), ["createdAt", "email", "id", "name"]);
    }

    const serialized = JSON.stringify({
      overview,
      usersRes,
      feedbackRes,
      suggestionsRes,
      activityRes,
      snapshot,
    });

    assert.equal(serialized.includes("passwordHash"), false);
    assert.equal(serialized.includes("pbkdf2$"), false);
    assert.equal(serialized.includes("sessionToken"), false);
    assert.equal(serialized.includes("accessToken"), false);
    assert.equal(serialized.includes("refreshToken"), false);
    assert.equal(serialized.includes("googleSub"), false);
    assert.equal(serialized.includes("GOCARA_ADMIN_GOOGLE_SUB"), false);
  });
});
