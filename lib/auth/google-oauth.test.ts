import test from "node:test";
import assert from "node:assert/strict";
import {
  AuthService,
  buildGoogleAuthorizationUrl,
  createSignedGoogleOAuthStateCookie,
  exchangeGoogleCodeForTokens,
  generateGoogleStateToken,
  sanitizeAuthRedirectPath,
  verifyGoogleIdentity,
  verifySignedGoogleOAuthStateCookie,
} from "./index.ts";
import { InMemoryUserStore } from "./store.ts";

test("Google OAuth authorization URL includes prompt=select_account and required OAuth 2.0 parameters", () => {
  const state = generateGoogleStateToken();
  assert.ok(state.length >= 32);

  const authUrl = buildGoogleAuthorizationUrl({
    clientId: "test-client-id.apps.googleusercontent.com",
    redirectUri: "https://gocara.example/api/auth/google/callback",
    state,
  });

  const parsed = new URL(authUrl);
  assert.equal(parsed.origin, "https://accounts.google.com");
  assert.equal(parsed.pathname, "/o/oauth2/v2/auth");
  assert.equal(parsed.searchParams.get("client_id"), "test-client-id.apps.googleusercontent.com");
  assert.equal(
    parsed.searchParams.get("redirect_uri"),
    "https://gocara.example/api/auth/google/callback",
  );
  assert.equal(parsed.searchParams.get("response_type"), "code");
  assert.equal(parsed.searchParams.get("scope"), "openid email profile");
  assert.equal(parsed.searchParams.get("state"), state);
  assert.equal(parsed.searchParams.get("prompt"), "select_account");
});

test("Google OAuth signed state cookie validates matching state and rejects tampering, mismatch, or expiry", async () => {
  const secret = "unit-test-google-oauth-secret-key";
  const state = generateGoogleStateToken();

  const cookie = await createSignedGoogleOAuthStateCookie({
    state,
    redirectTo: "/projects/demo-123",
    secret,
  });

  const valid = await verifySignedGoogleOAuthStateCookie(cookie, state, secret);
  assert.ok(valid);
  assert.equal(valid.state, state);
  assert.equal(valid.redirectTo, "/projects/demo-123");

  // Wrong state rejected
  assert.equal(await verifySignedGoogleOAuthStateCookie(cookie, "wrong-state", secret), null);

  // Tampered cookie rejected
  assert.equal(await verifySignedGoogleOAuthStateCookie(`${cookie}x`, state, secret), null);

  // Expired state cookie rejected
  const expiredCookie = await createSignedGoogleOAuthStateCookie({
    state,
    redirectTo: "/home",
    issuedAt: Date.now() - 20 * 60 * 1000,
    secret,
  });
  assert.equal(await verifySignedGoogleOAuthStateCookie(expiredCookie, state, secret), null);

  // Open redirect sanitized
  assert.equal(sanitizeAuthRedirectPath("https://evil.example"), "/home");
  assert.equal(sanitizeAuthRedirectPath("//evil.example"), "/home");
  assert.equal(sanitizeAuthRedirectPath("/home?tab=recent"), "/home?tab=recent");
});

test("Google OAuth token exchange and identity verification enforce audience, verified email, and profile enrichment", async () => {
  const expectedClientId = "test-client-id.apps.googleusercontent.com";
  const futureExp = Math.floor(Date.now() / 1000) + 3600;

  const mockFetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input.toString();

    if (url === "https://oauth2.googleapis.com/token") {
      return new Response(
        JSON.stringify({
          access_token: "google-access-token",
          id_token: "google-id-token",
          token_type: "Bearer",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
      return new Response(
        JSON.stringify({
          iss: "https://accounts.google.com",
          aud: expectedClientId,
          sub: "google-sub-12345",
          email: "Real.User@gmail.com",
          email_verified: "true",
          exp: String(futureExp),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url === "https://openidconnect.googleapis.com/v1/userinfo") {
      return new Response(
        JSON.stringify({
          sub: "google-sub-12345",
          name: "Real User",
          picture: "https://lh3.googleusercontent.com/a/avatar",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response("Not Found", { status: 404 });
  }) as typeof fetch;

  const tokens = await exchangeGoogleCodeForTokens({
    code: "auth-code-123",
    clientId: expectedClientId,
    clientSecret: "test-client-secret",
    redirectUri: "https://gocara.example/api/auth/google/callback",
    fetchImpl: mockFetch,
  });
  assert.equal(tokens.id_token, "google-id-token");

  const identity = await verifyGoogleIdentity({
    idToken: tokens.id_token!,
    accessToken: tokens.access_token,
    expectedClientId,
    fetchImpl: mockFetch,
  });

  assert.equal(identity.sub, "google-sub-12345");
  assert.equal(identity.email, "real.user@gmail.com");
  assert.equal(identity.emailVerified, true);
  assert.equal(identity.name, "Real User");
  assert.equal(identity.avatarUrl, "https://lh3.googleusercontent.com/a/avatar");

  // Reject mismatched audience
  const wrongAudFetch = (async () =>
    new Response(
      JSON.stringify({
        iss: "https://accounts.google.com",
        aud: "another-client-id",
        sub: "sub-1",
        email: "real.user@gmail.com",
        email_verified: true,
        exp: futureExp,
      }),
      { status: 200 },
    )) as typeof fetch;

  await assert.rejects(
    verifyGoogleIdentity({
      idToken: "id-token",
      expectedClientId,
      fetchImpl: wrongAudFetch,
    }),
    /audience mismatch/i,
  );

  // Reject unverified email
  const unverifiedEmailFetch = (async () =>
    new Response(
      JSON.stringify({
        iss: "https://accounts.google.com",
        aud: expectedClientId,
        sub: "sub-1",
        email: "real.user@gmail.com",
        email_verified: false,
        exp: futureExp,
      }),
      { status: 200 },
    )) as typeof fetch;

  await assert.rejects(
    verifyGoogleIdentity({
      idToken: "id-token",
      expectedClientId,
      fetchImpl: unverifiedEmailFetch,
    }),
    /GOOGLE_EMAIL_UNVERIFIED/,
  );
});

test("AuthService.signInWithVerifiedOAuth creates/reuses user session and preserves email/password login", async () => {
  const store = new InMemoryUserStore();
  const auth = new AuthService(store);

  // First OAuth sign-in creates a user record and valid session
  const first = await auth.signInWithVerifiedOAuth({
    email: "Real.OAuth@gmail.com",
    name: "OAuth User",
    avatarUrl: "https://example.com/avatar.png",
    provider: "google",
  });

  assert.equal(first.status, "authenticated");
  assert.equal(first.user?.email, "real.oauth@gmail.com");
  assert.equal(first.user?.name, "OAuth User");
  assert.equal(first.user?.isGuest, false);
  assert.ok(first.sessionToken);

  const verifiedFirst = await auth.verifySession(first.sessionToken!);
  assert.ok(verifiedFirst);
  assert.equal(verifiedFirst.user.id, first.user?.id);

  // Second OAuth sign-in finds the same user instead of duplicating
  const second = await auth.signInWithVerifiedOAuth({
    email: "real.oauth@gmail.com",
    name: "OAuth User",
    provider: "google",
  });
  assert.equal(second.status, "authenticated");
  assert.equal(second.user?.id, first.user?.id);

  // Standard email/password signup + login remains unaffected
  const signup = await auth.signUp({
    email: "password.user@gocara.design",
    password: "StrongPassword123!",
    name: "Password User",
  });
  assert.equal(signup.status, "authenticated");

  const login = await auth.signIn({
    email: "password.user@gocara.design",
    password: "StrongPassword123!",
  });
  assert.equal(login.status, "authenticated");
  assert.equal(login.user?.id, signup.user?.id);
});
