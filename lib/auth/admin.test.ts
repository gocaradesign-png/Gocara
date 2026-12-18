import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AuthService } from "./service.ts";
import { InMemoryUserStore } from "./store.ts";
import { createSessionToken, verifySessionToken } from "./crypto.ts";
import {
  AdminForbiddenError,
  AdminUnauthorizedError,
  assertAdminSession,
  DEFAULT_RESERVED_ADMIN_EMAIL,
  evaluateAdminRouteAccess,
  isAdminSession,
  isReservedAdminEmail,
} from "./admin.ts";
import type { UserSession } from "./types.ts";

const OWNER_GOOGLE_SUB = "109876543210987654321";
const OTHER_GOOGLE_SUB = "999999999999999999999";
const TEST_SECRET = "admin-test-hmac-secret-32-bytes-minimum!!";

function withEnv<T>(name: string, value: string | undefined, fn: () => T): T {
  const previous = process.env[name];
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
  try {
    return fn();
  } finally {
    if (previous === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = previous;
    }
  }
}

describe("Admin Identity & Authorization Foundation", () => {
  it("allows admin access only for verified Google OAuth session matching GOCARA_ADMIN_GOOGLE_SUB", async () => {
    const store = new InMemoryUserStore();
    const auth = new AuthService(store);

    const authResult = await auth.signInWithVerifiedOAuth({
      email: DEFAULT_RESERVED_ADMIN_EMAIL,
      name: "Gocara Owner",
      provider: "google",
      providerAccountId: OWNER_GOOGLE_SUB,
    });

    assert.equal(authResult.status, "authenticated");
    if (authResult.status !== "authenticated") return;

    // Verify signed session token preserves authMethod, provider, and googleSub across instances
    const coldInstanceAuth = new AuthService(new InMemoryUserStore());
    const verifiedSession = await coldInstanceAuth.verifySession(authResult.sessionToken);
    assert.ok(verifiedSession !== null);
    assert.equal(verifiedSession.authMethod, "google");
    assert.equal(verifiedSession.provider, "google");
    assert.equal(verifiedSession.googleSub, OWNER_GOOGLE_SUB);

    withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, () => {
      assert.equal(isAdminSession(verifiedSession), true);
      assert.equal(assertAdminSession(verifiedSession).user.id, verifiedSession.user.id);
      assert.deepEqual(evaluateAdminRouteAccess("/admin", verifiedSession), { allowed: true });
      assert.deepEqual(evaluateAdminRouteAccess("/admin/users", verifiedSession), { allowed: true });
      assert.deepEqual(evaluateAdminRouteAccess("/api/admin/metrics", verifiedSession), { allowed: true });
    });
  });

  it("denies admin access when Google subject ID does not match even if email matches owner email", async () => {
    const auth = new AuthService(new InMemoryUserStore());
    const authResult = await auth.signInWithVerifiedOAuth({
      email: DEFAULT_RESERVED_ADMIN_EMAIL,
      name: "Impersonator",
      provider: "google",
      providerAccountId: OTHER_GOOGLE_SUB,
    });

    assert.equal(authResult.status, "authenticated");
    if (authResult.status !== "authenticated") return;

    const session = await auth.verifySession(authResult.sessionToken);
    assert.ok(session !== null);

    withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, () => {
      assert.equal(isAdminSession(session), false);
      assert.throws(() => assertAdminSession(session), AdminForbiddenError);
      assert.deepEqual(evaluateAdminRouteAccess("/admin", session), {
        allowed: false,
        action: "deny-json",
        status: 403,
        error: "Admin access denied",
      });
      assert.deepEqual(evaluateAdminRouteAccess("/api/admin/users", session), {
        allowed: false,
        action: "deny-json",
        status: 403,
        error: "Admin access denied",
      });
    });
  });

  it("denies admin access for password authentication and legacy sessions without Google OAuth", async () => {
    const auth = new AuthService(new InMemoryUserStore());
    const signupResult = await auth.signUp({
      email: "regular.designer@example.com",
      password: "StrongPassword123!",
      name: "Regular Designer",
    });

    assert.equal(signupResult.status, "authenticated");
    if (signupResult.status !== "authenticated") return;

    const passwordSession = await auth.verifySession(signupResult.sessionToken);
    assert.ok(passwordSession !== null);
    assert.equal(passwordSession.authMethod, "password");
    assert.equal(passwordSession.provider, "password");
    assert.equal(passwordSession.googleSub, undefined);

    // Even a manually forged password-typed session referencing the owner email/sub is rejected
    const passwordClaimingSub: UserSession = {
      ...passwordSession,
      user: { ...passwordSession.user, email: DEFAULT_RESERVED_ADMIN_EMAIL },
      authMethod: "password",
      provider: "password",
      googleSub: OWNER_GOOGLE_SUB,
    };

    withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, () => {
      assert.equal(isAdminSession(passwordSession), false);
      assert.equal(isAdminSession(passwordClaimingSub), false);
      assert.throws(() => assertAdminSession(passwordSession), AdminForbiddenError);
      assert.equal(evaluateAdminRouteAccess("/admin", passwordSession).allowed, false);
      assert.equal(evaluateAdminRouteAccess("/api/admin/overview", passwordSession).allowed, false);
    });

    // Legacy token without authMethod/provider/googleSub must fail closed
    const legacySession: UserSession = {
      user: {
        id: `user-google-${OWNER_GOOGLE_SUB}`,
        email: DEFAULT_RESERVED_ADMIN_EMAIL,
        name: "Legacy",
        createdAt: new Date().toISOString(),
        isGuest: false,
      },
      sessionId: "sess-legacy",
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    };
    const legacyToken = await createSessionToken(legacySession, TEST_SECRET);
    const decodedLegacy = await verifySessionToken(legacyToken, TEST_SECRET);
    assert.ok(decodedLegacy !== null);
    assert.equal(isAdminSession(decodedLegacy, OWNER_GOOGLE_SUB), false);
  });

  it("fails closed when GOCARA_ADMIN_GOOGLE_SUB is missing or blank", async () => {
    const auth = new AuthService(new InMemoryUserStore());
    const authResult = await auth.signInWithVerifiedOAuth({
      email: DEFAULT_RESERVED_ADMIN_EMAIL,
      name: "Gocara Owner",
      provider: "google",
      providerAccountId: OWNER_GOOGLE_SUB,
    });

    assert.equal(authResult.status, "authenticated");
    if (authResult.status !== "authenticated") return;

    const session = await auth.verifySession(authResult.sessionToken);
    assert.ok(session !== null);

    withEnv("GOCARA_ADMIN_GOOGLE_SUB", undefined, () => {
      assert.equal(isAdminSession(session), false);
      assert.throws(() => assertAdminSession(session), AdminForbiddenError);
      assert.deepEqual(evaluateAdminRouteAccess("/admin", session), {
        allowed: false,
        action: "deny-json",
        status: 403,
        error: "Admin access denied",
      });
    });

    withEnv("GOCARA_ADMIN_GOOGLE_SUB", "   ", () => {
      assert.equal(isAdminSession(session), false);
    });
  });

  it("blocks reserved admin email from standard password signup while keeping normal signup intact", async () => {
    const store = new InMemoryUserStore();
    const auth = new AuthService(store);

    for (const candidate of [
      "gocara.design@gmail.com",
      "GOCARA.DESIGN@GMAIL.COM",
      "  GoCaRa.Design@gmail.com  ",
    ]) {
      assert.equal(isReservedAdminEmail(candidate), true);
      const result = await auth.signUp({
        email: candidate,
        password: "AttemptedPassword123!",
        name: "Attacker",
      });
      assert.equal(result.status, "error");
      if (result.status === "error") {
        assert.match(result.reason, /reserved/i);
      }
      assert.equal(await store.getUserByEmail(candidate), null);
    }

    // Normal user registration remains unchanged
    const normalSignup = await auth.signUp({
      email: "normal.user@example.com",
      password: "NormalPassword123!",
      name: "Normal User",
    });
    assert.equal(normalSignup.status, "authenticated");
  });

  it("denies unauthenticated requests to /admin and /api/admin/*", () => {
    withEnv("GOCARA_ADMIN_GOOGLE_SUB", OWNER_GOOGLE_SUB, () => {
      assert.throws(() => assertAdminSession(null), AdminUnauthorizedError);
      assert.deepEqual(evaluateAdminRouteAccess("/admin", null), {
        allowed: false,
        action: "redirect-login",
        status: 302,
      });
      assert.deepEqual(evaluateAdminRouteAccess("/api/admin/metrics", null), {
        allowed: false,
        action: "deny-json",
        status: 401,
        error: "Authentication required",
      });
      // Unrelated public route is unaffected
      assert.deepEqual(evaluateAdminRouteAccess("/about", null), { allowed: true });
    });
  });
});
