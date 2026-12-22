import test from "node:test";
import assert from "node:assert/strict";
import {
  FIGMA_OAUTH_DEFAULT_REDIRECT_URI,
  InMemoryFigmaOAuthStore,
  buildFigmaAuthorizationUrl,
  buildFigmaConnectionStatus,
  buildSafeFigmaOAuthDiagnostics,
  clearUserFigmaOAuthCredential,
  createSignedFigmaOAuthStateCookie,
  exchangeFigmaCodeForTokens,
  generateFigmaStateToken,
  getFigmaOAuthConfig,
  maskFigmaClientId,
  normalizeFigmaRedirectUri,
  readEncryptedFigmaTokenCookie,
  resolveFigmaRequestOrigin,
  resolveUserFigmaOAuthCredential,
  sanitizeFigmaReturnPath,
  saveUserFigmaOAuthCredential,
  selectFigmaCredentialSource,
  verifySignedFigmaOAuthStateCookie,
} from "./figma-oauth.ts";

test("Figma OAuth authorization URL includes client_id, redirect_uri, scope=file_content:read, response_type=code, and state", () => {
  const state = generateFigmaStateToken();
  assert.ok(state.length >= 32);

  const authUrl = buildFigmaAuthorizationUrl({
    clientId: "figma-client-123",
    redirectUri: "https://gocara-pi.vercel.app/api/auth/figma/callback",
    state,
  });

  const parsed = new URL(authUrl);
  assert.equal(parsed.origin, "https://www.figma.com");
  assert.equal(parsed.pathname, "/oauth");
  assert.equal(parsed.searchParams.get("client_id"), "figma-client-123");
  assert.equal(
    parsed.searchParams.get("redirect_uri"),
    "https://gocara-pi.vercel.app/api/auth/figma/callback",
  );
  assert.equal(parsed.searchParams.get("scope"), "file_content:read");
  assert.equal(parsed.searchParams.get("response_type"), "code");
  assert.equal(parsed.searchParams.get("state"), state);
});

test("Figma OAuth state validation enforces signature, user binding, expiry, and safe return redirects", async () => {
  const secret = "test-figma-oauth-state-secret-32b";
  const state = generateFigmaStateToken();

  const cookie = await createSignedFigmaOAuthStateCookie({
    state,
    userId: "user-google-101",
    redirectTo: "/projects/website-726a10?source=figma",
    secret,
  });

  const verified = await verifySignedFigmaOAuthStateCookie(
    cookie,
    state,
    "user-google-101",
    secret,
  );
  assert.ok(verified);
  assert.equal(verified.state, state);
  assert.equal(verified.userId, "user-google-101");
  assert.equal(verified.redirectTo, "/projects/website-726a10?source=figma");

  // Rejects CSRF state mismatch, wrong user, tampered cookie, and expired cookie
  assert.equal(
    await verifySignedFigmaOAuthStateCookie(cookie, "different-state", "user-google-101", secret),
    null,
  );
  assert.equal(
    await verifySignedFigmaOAuthStateCookie(cookie, state, "user-google-999", secret),
    null,
  );
  assert.equal(
    await verifySignedFigmaOAuthStateCookie(`${cookie}tamper`, state, "user-google-101", secret),
    null,
  );

  const expiredCookie = await createSignedFigmaOAuthStateCookie({
    state,
    userId: "user-google-101",
    issuedAt: Date.now() - 20 * 60 * 1000,
    secret,
  });
  assert.equal(
    await verifySignedFigmaOAuthStateCookie(expiredCookie, state, "user-google-101", secret),
    null,
  );

  // Open redirects sanitized
  assert.equal(sanitizeFigmaReturnPath("https://evil.example"), "/projects");
  assert.equal(sanitizeFigmaReturnPath("//evil.example"), "/projects");
  assert.equal(sanitizeFigmaReturnPath("/projects/abc?source=figma"), "/projects/abc?source=figma");
});

test("Figma OAuth token exchange uses HTTP Basic Auth, handles user_id_string, and rejects failures cleanly", async () => {
  const expectedBasic = Buffer.from("figma-client-123:figma-secret-abc", "utf8").toString("base64");

  const mockSuccessFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    assert.equal(url, "https://api.figma.com/v1/oauth/token");
    assert.equal(init?.method, "POST");

    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Authorization"), `Basic ${expectedBasic}`);
    assert.equal(headers.get("Content-Type"), "application/x-www-form-urlencoded");

    const params = new URLSearchParams(String(init?.body ?? ""));
    assert.equal(params.get("grant_type"), "authorization_code");
    assert.equal(params.get("code"), "auth-code-xyz");
    assert.equal(
      params.get("redirect_uri"),
      "https://gocara-pi.vercel.app/api/auth/figma/callback",
    );
    assert.equal(params.has("client_id"), false);
    assert.equal(params.has("client_secret"), false);

    return new Response(
      JSON.stringify({
        user_id_string: "987654321098765432",
        access_token: "figu_oauth_secret_token_value",
        refresh_token: "figr_refresh_secret_value",
        expires_in: 7776000,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  const token = await exchangeFigmaCodeForTokens({
    code: "auth-code-xyz",
    clientId: "figma-client-123",
    clientSecret: "figma-secret-abc",
    redirectUri: "https://gocara-pi.vercel.app/api/auth/figma/callback",
    fetchImpl: mockSuccessFetch,
  });

  assert.equal(token.accessToken, "figu_oauth_secret_token_value");
  assert.equal(token.refreshToken, "figr_refresh_secret_value");
  assert.equal(token.expiresInSeconds, 7776000);
  assert.equal(token.figmaUserId, "987654321098765432");
  assert.equal(token.scope, "file_content:read");

  // Falls back to legacy user_id if user_id_string is absent
  const mockLegacyUserIdFetch = (async () =>
    new Response(
      JSON.stringify({
        user_id: 123456789,
        access_token: "figu_oauth_fallback_token",
        expires_in: 3600,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )) as typeof fetch;

  const legacyToken = await exchangeFigmaCodeForTokens({
    code: "auth-code-legacy",
    clientId: "figma-client-123",
    clientSecret: "figma-secret-abc",
    redirectUri: "https://gocara-pi.vercel.app/api/auth/figma/callback",
    fetchImpl: mockLegacyUserIdFetch,
  });
  assert.equal(legacyToken.figmaUserId, "123456789");

  // Failure path: HTTP error from Figma token endpoint
  const mockFailureFetch = (async () =>
    new Response(
      JSON.stringify({ error: "invalid_grant", error_description: "Authorization code expired" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    )) as typeof fetch;

  await assert.rejects(
    exchangeFigmaCodeForTokens({
      code: "expired-code",
      clientId: "figma-client-123",
      clientSecret: "figma-secret-abc",
      redirectUri: "https://gocara-pi.vercel.app/api/auth/figma/callback",
      fetchImpl: mockFailureFetch,
    }),
    /Authorization code expired/,
  );

  // Failure path: 200 without access_token
  const mockEmptyTokenFetch = (async () =>
    new Response(JSON.stringify({ user_id: "1" }), { status: 200 })) as typeof fetch;

  await assert.rejects(
    exchangeFigmaCodeForTokens({
      code: "bad-code",
      clientId: "figma-client-123",
      clientSecret: "figma-secret-abc",
      redirectUri: "https://gocara-pi.vercel.app/api/auth/figma/callback",
      fetchImpl: mockEmptyTokenFetch,
    }),
    /token exchange failed/i,
  );
});

test("Figma OAuth storage encrypts credentials, reports safe status, supports disconnect, and isolates users", async () => {
  const secret = "test-figma-aes-secret-key-32bytes!";
  const storeA = new InMemoryFigmaOAuthStore();

  const { credential, cookieValue } = await saveUserFigmaOAuthCredential({
    userId: "user-google-101",
    token: {
      accessToken: "figu_private_user_token_999",
      refreshToken: "figr_private_refresh_999",
      expiresInSeconds: 3600,
      figmaUserId: "fg-1",
      scope: "file_content:read",
    },
    store: storeA,
    secret,
  });

  // Encrypted cookie never contains plaintext access token
  assert.ok(cookieValue.startsWith("enc1."));
  assert.equal(cookieValue.includes("figu_private_user_token_999"), false);

  // Safe connection status never exposes token fields
  const connectedStatus = buildFigmaConnectionStatus(credential);
  assert.equal(connectedStatus.connected, true);
  assert.equal(connectedStatus.scope, "file_content:read");
  assert.equal("accessToken" in connectedStatus, false);
  assert.equal("refreshToken" in connectedStatus, false);

  // Resolves cleanly in a cold serverless store via encrypted cookie
  const coldStoreB = new InMemoryFigmaOAuthStore();
  const resolved = await resolveUserFigmaOAuthCredential({
    userId: "user-google-101",
    cookieValue,
    store: coldStoreB,
    secret,
  });
  assert.ok(resolved);
  assert.equal(resolved.accessToken, "figu_private_user_token_999");

  // Other user cannot decrypt/use user-google-101's token cookie
  assert.equal(
    await readEncryptedFigmaTokenCookie(cookieValue, "user-google-other", secret),
    null,
  );

  // Disconnect clears token and updates status to connected=false
  clearUserFigmaOAuthCredential({ userId: "user-google-101", store: coldStoreB });
  const afterDisconnect = await resolveUserFigmaOAuthCredential({
    userId: "user-google-101",
    store: coldStoreB,
    secret,
  });
  assert.equal(afterDisconnect, null);
  assert.deepEqual(buildFigmaConnectionStatus(afterDisconnect), { connected: false });
});

test("Authenticated user Figma import uses user OAuth bearer token and does not prefer or fall back to shared FIGMA_ACCESS_TOKEN", () => {
  // User OAuth token always takes precedence over shared FIGMA_ACCESS_TOKEN
  const userSelected = selectFigmaCredentialSource({
    userAccessToken: "figu_user_oauth_token",
    sharedAccessToken: "figd_shared_server_token",
    requireUserOAuth: true,
  });
  assert.deepEqual(userSelected, {
    allowed: true,
    token: "figu_user_oauth_token",
    authScheme: "bearer",
    source: "user-oauth",
  });

  // Even when requireUserOAuth is omitted/false, user OAuth token still overrides shared token
  const preferredWithoutFlag = selectFigmaCredentialSource({
    userAccessToken: "figu_user_oauth_token",
    sharedAccessToken: "figd_shared_server_token",
  });
  assert.equal(preferredWithoutFlag.allowed, true);
  if (preferredWithoutFlag.allowed) {
    assert.equal(preferredWithoutFlag.token, "figu_user_oauth_token");
    assert.equal(preferredWithoutFlag.authScheme, "bearer");
  }

  // When requireUserOAuth is true (user import/inspect), missing user OAuth does NOT fall back to shared FIGMA_ACCESS_TOKEN
  const blockedSharedFallback = selectFigmaCredentialSource({
    userAccessToken: null,
    sharedAccessToken: "figd_shared_server_token",
    requireUserOAuth: true,
  });
  assert.equal(blockedSharedFallback.allowed, false);
});

test("Safe Figma OAuth diagnostics mask clientId and never expose secrets or tokens", () => {
  assert.equal(maskFigmaClientId("0XT7sH4ZBfRUJ04UWvDyV2"), "0XT7...DyV2");
  assert.equal(maskFigmaClientId("short"), "sh...");
  assert.equal(maskFigmaClientId("   "), null);

  const diagnostics = buildSafeFigmaOAuthDiagnostics({
    clientId: "0XT7sH4ZBfRUJ04UWvDyV2",
    clientSecret: "super-secret-figma-client-secret",
    redirectUri: "https://gocara-pi.vercel.app/api/auth/figma/callback",
  });

  const serialized = JSON.stringify(diagnostics);
  assert.equal(diagnostics.hasClientId, true);
  assert.equal(diagnostics.hasClientSecret, true);
  assert.equal(diagnostics.maskedClientId, "0XT7...DyV2");
  assert.equal(diagnostics.redirectUri, "https://gocara-pi.vercel.app/api/auth/figma/callback");
  assert.equal(diagnostics.authorizationEndpoint, "https://www.figma.com/oauth");
  assert.equal(diagnostics.tokenEndpoint, "https://api.figma.com/v1/oauth/token");
  assert.equal(diagnostics.scope, "file_content:read");
  assert.equal(serialized.includes("super-secret-figma-client-secret"), false);
  assert.equal(serialized.includes("0XT7sH4ZBfRUJ04UWvDyV2"), false);
});

test("Figma OAuth config resolves canonical www.gocaradesign.in production callback, normalizes FIGMA_REDIRECT_URI, and preserves localhost", () => {
  assert.equal(
    FIGMA_OAUTH_DEFAULT_REDIRECT_URI,
    "https://www.gocaradesign.in/api/auth/figma/callback",
  );
  assert.equal(
    normalizeFigmaRedirectUri(" https://www.gocaradesign.in/api/auth/figma/callback/ "),
    "https://www.gocaradesign.in/api/auth/figma/callback",
  );

  const prevClientId = process.env.FIGMA_CLIENT_ID;
  const prevClientSecret = process.env.FIGMA_CLIENT_SECRET;
  const prevRedirectUri = process.env.FIGMA_REDIRECT_URI;
  const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  try {
    process.env.FIGMA_CLIENT_ID = "0XT7sH4ZBfRUJ04UWvDyV2";
    process.env.FIGMA_CLIENT_SECRET = "figma-secret-placeholder";
    delete process.env.FIGMA_REDIRECT_URI;
    process.env.NEXT_PUBLIC_APP_URL = "https://www.gocaradesign.in";

    // 1. Direct production request resolves to https://www.gocaradesign.in/api/auth/figma/callback
    const prodConfig = getFigmaOAuthConfig("https://www.gocaradesign.in/api/auth/figma");
    assert.equal(prodConfig?.redirectUri, "https://www.gocaradesign.in/api/auth/figma/callback");

    // 2. Reverse proxy x-forwarded-host resolves to https://www.gocaradesign.in/api/auth/figma/callback
    const forwardedHeaders = new Headers({
      "x-forwarded-host": "www.gocaradesign.in",
      "x-forwarded-proto": "https",
    });
    assert.equal(
      resolveFigmaRequestOrigin("http://localhost:3000/api/auth/figma", forwardedHeaders),
      "https://www.gocaradesign.in",
    );
    const proxiedConfig = getFigmaOAuthConfig(
      "http://localhost:3000/api/auth/figma/callback",
      forwardedHeaders,
    );
    assert.equal(
      proxiedConfig?.redirectUri,
      "https://www.gocaradesign.in/api/auth/figma/callback",
    );

    // 3. Fallback when no requestUrl/headers are provided uses NEXT_PUBLIC_APP_URL / canonical default
    const fallbackConfig = getFigmaOAuthConfig();
    assert.equal(
      fallbackConfig?.redirectUri,
      "https://www.gocaradesign.in/api/auth/figma/callback",
    );

    // 4. Local development preserves http://localhost:3000/api/auth/figma/callback
    const localConfig = getFigmaOAuthConfig("http://localhost:3000/api/auth/figma");
    assert.equal(localConfig?.redirectUri, "http://localhost:3000/api/auth/figma/callback");

    // 5. Explicit FIGMA_REDIRECT_URI strips whitespace and trailing slashes
    process.env.FIGMA_REDIRECT_URI = " https://www.gocaradesign.in/api/auth/figma/callback/ ";
    const explicitConfig = getFigmaOAuthConfig("https://gocara-pi.vercel.app/api/auth/figma");
    assert.equal(
      explicitConfig?.redirectUri,
      "https://www.gocaradesign.in/api/auth/figma/callback",
    );
  } finally {
    if (prevClientId === undefined) delete process.env.FIGMA_CLIENT_ID;
    else process.env.FIGMA_CLIENT_ID = prevClientId;
    if (prevClientSecret === undefined) delete process.env.FIGMA_CLIENT_SECRET;
    else process.env.FIGMA_CLIENT_SECRET = prevClientSecret;
    if (prevRedirectUri === undefined) delete process.env.FIGMA_REDIRECT_URI;
    else process.env.FIGMA_REDIRECT_URI = prevRedirectUri;
    if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
  }
});
