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
import {
  getAdminAudits,
  getAdminDashboardSnapshot,
  getAdminOverview,
  getAdminProjects,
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

  const project = await db.projects.create({
    id: "proj-admin-test-1",
    name: "Checkout Flow Audit",
    initial: "C",
    type: "WEBSITE",
    status: "In progress",
    updated: "Just now",
    tone: "mint",
    ownerId: passwordUser.user.id,
    createdAt: "2026-12-18T02:00:00.000Z",
    updatedAt: "2026-12-18T02:30:00.000Z",
  });

  await db.audits.create({
    id: "audit-admin-test-1",
    projectId: project.id,
    inputIds: ["input-1"],
    status: "complete",
    score: {
      overall: 84,
      scale: { min: 0, max: 100 },
      categories: { "color-contrast": 88, typography: 82, "layout-spacing": 80, "visual-hierarchy": 86 },
      dualAxis: {
        overall: 84,
        uiScore: 83,
        uxScore: 85,
        uiSubcategories: {
          "color-balance": 82,
          "visual-hierarchy": 86,
          typography: 82,
          "spacing-alignment": 80,
          "grouping-gestalt": 85,
        },
        uxSubcategories: {
          "accessibility-contrast": 88,
          "interaction-targets": 86,
          "cta-clarity": 84,
          "cognitive-load": 85,
          usability: 82,
        },
      },
    },
    issueIds: ["issue-1", "issue-2"],
    recommendationIds: ["rec-1"],
    provider: "deterministic-evidence",
    createdAt: "2026-12-18T02:15:00.000Z",
    completedAt: "2026-12-18T02:16:00.000Z",
  });

  await db.certificates.create({
    certificateId: "cert-admin-test-1",
    projectId: project.id,
    projectName: project.name,
    auditedUrl: "https://example.com",
    issuedAt: "2026-12-18T02:20:00.000Z",
    validatedAt: "2026-12-18T02:19:00.000Z",
    isValidated: true,
    baselineScore: 68,
    currentScore: 84,
    uiScore: 83,
    uxScore: 85,
    resolvedCount: 2,
    totalIssuesCount: 2,
    resolvedIssues: [],
    originalDesignHash: "hash-123",
    approvedSnapshotId: "snap-1",
    approvedRevision: 1,
    signature: "sig-123",
    version: 1,
    issuerUserId: passwordUser.user.id,
  });

  const ownerSession = await auth.verifySession(ownerLogin.sessionToken);
  const nonOwnerSession = await auth.verifySession(nonOwnerGoogle.sessionToken);
  const passwordSession = await auth.verifySession(passwordUser.sessionToken);

  return { db, ownerSession, nonOwnerSession, passwordSession };
}

describe("Gocara Admin Dashboard & API", () => {
  it("allows verified owner admin to access /admin and loads accurate overview, users, projects, and audits", async () => {
    const { db, ownerSession } = await createSeededTestEnv();

    await withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, async () => {
      assert.deepEqual(evaluateAdminRouteAccess("/admin", ownerSession), { allowed: true });

      const result = await loadProtectedAdminDashboard({
        getSessionFn: async () => ownerSession,
        db,
      });

      assert.equal(result.status, "authorized");
      if (result.status !== "authorized") return;

      const { overview, recentUsers, recentProjects, recentAudits } = result.snapshot;
      assert.equal(overview.totals.users >= 4, true);
      assert.equal(overview.totals.projects >= 4, true);
      assert.equal(overview.totals.audits >= 1, true);
      assert.equal(overview.totals.certificates, 1);

      // Visitor analytics must remain honest and never display fake numbers
      assert.equal(overview.visitorAnalytics.tracked, false);
      assert.equal(overview.visitorAnalytics.statusLabel, "Not tracked yet");
      assert.equal("visitors" in overview.totals, false);
      assert.equal("pageViews" in overview.totals, false);

      assert.ok(recentUsers.some((u) => u.email === "gocara.design@gmail.com"));
      assert.ok(
        recentProjects.some(
          (p) =>
            p.id === "proj-admin-test-1" &&
            p.ownerEmail === "designer@example.com" &&
            p.ownerName === "Designer Example",
        ),
      );
      assert.ok(
        recentAudits.some(
          (a) =>
            a.id === "audit-admin-test-1" &&
            a.projectName === "Checkout Flow Audit" &&
            a.scoreOverall === 84 &&
            a.issueCount === 2,
        ),
      );
    });
  });

  it("blocks non-admin and unauthenticated users from /admin before querying database", async () => {
    const { db, nonOwnerSession, passwordSession } = await createSeededTestEnv();

    await withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, async () => {
      // Unauthenticated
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

      // Authenticated wrong Google user
      assert.equal(evaluateAdminRouteAccess("/admin", nonOwnerSession).allowed, false);
      const wrongGoogleResult = await loadProtectedAdminDashboard({
        getSessionFn: async () => nonOwnerSession,
        db,
      });
      assert.equal(wrongGoogleResult.status, "forbidden");

      // Authenticated password user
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
      "/api/admin/projects",
      "/api/admin/audits",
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

    const [overview, usersRes, projectsRes, auditsRes, snapshot] = await Promise.all([
      getAdminOverview(db),
      getAdminUsers(db),
      getAdminProjects(db),
      getAdminAudits(db),
      getAdminDashboardSnapshot(db),
    ]);

    for (const u of usersRes.users) {
      assert.deepEqual(Object.keys(u).sort(), ["createdAt", "email", "id", "name"]);
    }

    const serialized = JSON.stringify({
      overview,
      usersRes,
      projectsRes,
      auditsRes,
      snapshot,
    });

    assert.equal(serialized.includes("passwordHash"), false);
    assert.equal(serialized.includes("pbkdf2$"), false);
    assert.equal(serialized.includes("sessionToken"), false);
    assert.equal(serialized.includes("accessToken"), false);
    assert.equal(serialized.includes("refreshToken"), false);
    assert.equal(serialized.includes("googleSub"), false);
    assert.equal(serialized.includes("GOCARA_ADMIN_GOOGLE_SUB"), false);
    assert.equal(serialized.includes("Not tracked yet"), true);
  });
});
