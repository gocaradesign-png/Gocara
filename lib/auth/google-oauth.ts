import {
  base64UrlEncode,
  constantTimeEqual,
  getSessionSecret,
  signHmacPayload,
  verifyHmacPayload,
} from "./crypto.ts";

export const GOOGLE_OAUTH_STATE_COOKIE = "gocara_google_oauth_state";
export const GOOGLE_OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_TOKENINFO_ENDPOINT = "https://oauth2.googleapis.com/tokeninfo";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const VALID_GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: true;
  name: string;
  avatarUrl?: string;
}

export interface VerifiedGoogleOAuthState {
  state: string;
  redirectTo: string;
  issuedAt: number;
  expiresAt: number;
}

/**
 * Clamp post-login redirects strictly to internal relative paths to prevent open redirects.
 */
export function sanitizeAuthRedirectPath(rawRedirect?: string | null): string {
  if (!rawRedirect || typeof rawRedirect !== "string") {
    return "/home";
  }
  const trimmed = rawRedirect.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/home";
  }
  return trimmed;
}

/**
 * Resolve Google OAuth credentials and callback redirect URI from server environment.
 * Returns null if GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing.
 */
export function getGoogleOAuthConfig(requestUrl?: string): GoogleOAuthConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }

  const explicitRedirectUri = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (explicitRedirectUri) {
    return {
      clientId,
      clientSecret,
      redirectUri: explicitRedirectUri,
    };
  }

  let origin = "";
  if (requestUrl) {
    try {
      const parsed = new URL(requestUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        origin = parsed.origin;
      }
    } catch {
      // Fallback to configured NEXT_PUBLIC_APP_URL below
    }
  }

  if (!origin) {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (appUrl) {
      try {
        origin = new URL(appUrl).origin;
      } catch {
        origin = "";
      }
    }
  }

  if (!origin) {
    return null;
  }

  return {
    clientId,
    clientSecret,
    redirectUri: `${origin}/api/auth/google/callback`,
  };
}

/**
 * Generate a cryptographically random URL-safe OAuth CSRF state parameter.
 */
export function generateGoogleStateToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Build Google's OAuth 2.0 authorization URL forcing explicit account selection every time.
 */
export function buildGoogleAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

/**
 * Create an HMAC-signed OAuth state payload stored in a short-lived HttpOnly cookie.
 */
export async function createSignedGoogleOAuthStateCookie(params: {
  state: string;
  redirectTo?: string;
  issuedAt?: number;
  secret?: string;
}): Promise<string> {
  const issuedAt = params.issuedAt ?? Date.now();
  const expiresAt = issuedAt + GOOGLE_OAUTH_STATE_TTL_MS;
  return signHmacPayload(
    {
      state: params.state,
      redirectTo: sanitizeAuthRedirectPath(params.redirectTo),
      iat: issuedAt,
      exp: expiresAt,
      kind: "google-oauth-state",
    },
    params.secret ?? getSessionSecret(),
  );
}

/**
 * Validate the signed OAuth state cookie against the state parameter returned by Google.
 */
export async function verifySignedGoogleOAuthStateCookie(
  cookieValue: string | undefined,
  returnedState: string | null | undefined,
  secret: string = getSessionSecret(),
): Promise<VerifiedGoogleOAuthState | null> {
  if (!cookieValue || !returnedState) return null;

  const payload = await verifyHmacPayload(cookieValue, secret);
  if (!payload || payload.kind !== "google-oauth-state") return null;

  const cookieState = payload.state;
  if (typeof cookieState !== "string" || !cookieState) return null;

  const encoder = new TextEncoder();
  const expectedBytes = encoder.encode(cookieState);
  const actualBytes = encoder.encode(returnedState);
  if (!constantTimeEqual(expectedBytes, actualBytes)) {
    return null;
  }

  return {
    state: cookieState,
    redirectTo: sanitizeAuthRedirectPath(
      typeof payload.redirectTo === "string" ? payload.redirectTo : undefined,
    ),
    issuedAt: typeof payload.iat === "number" ? payload.iat : Date.now(),
    expiresAt: payload.exp as number,
  };
}

/**
 * Exchange Google's OAuth authorization code for ID and access tokens.
 */
export async function exchangeGoogleCodeForTokens(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<GoogleTokenResponse> {
  const doFetch = params.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });

  const response = await doFetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as GoogleTokenResponse | null;
  if (!response.ok || !payload || payload.error || !payload.id_token) {
    throw new Error(payload?.error_description || payload?.error || "Google token exchange failed");
  }

  return payload;
}

/**
 * Verify the Google ID token via Google's tokeninfo verification endpoint and resolve verified claims.
 */
export async function verifyGoogleIdentity(params: {
  idToken: string;
  accessToken?: string;
  expectedClientId: string;
  fetchImpl?: typeof fetch;
}): Promise<VerifiedGoogleIdentity> {
  const doFetch = params.fetchImpl ?? fetch;
  const tokenInfoUrl = new URL(GOOGLE_TOKENINFO_ENDPOINT);
  tokenInfoUrl.searchParams.set("id_token", params.idToken);

  const infoResponse = await doFetch(tokenInfoUrl.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  if (!infoResponse.ok) {
    throw new Error("Google identity verification failed");
  }

  const claims = (await infoResponse.json().catch(() => null)) as Record<string, unknown> | null;
  if (!claims || typeof claims !== "object") {
    throw new Error("Invalid Google identity payload");
  }

  const aud = claims.aud;
  if (aud !== params.expectedClientId) {
    throw new Error("Google token audience mismatch");
  }

  const iss = claims.iss;
  if (typeof iss !== "string" || !VALID_GOOGLE_ISSUERS.has(iss)) {
    throw new Error("Google token issuer mismatch");
  }

  const expRaw = claims.exp;
  const expSeconds = typeof expRaw === "number" ? expRaw : Number(expRaw);
  if (!Number.isFinite(expSeconds) || expSeconds * 1000 < Date.now()) {
    throw new Error("Google ID token expired");
  }

  const sub = typeof claims.sub === "string" ? claims.sub.trim() : "";
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  const emailVerified = claims.email_verified === true || claims.email_verified === "true";
  if (!sub || !email) {
    throw new Error("Google account missing required subject or email");
  }
  if (!emailVerified) {
    throw new Error("GOOGLE_EMAIL_UNVERIFIED");
  }

  let name = typeof claims.name === "string" ? claims.name.trim() : "";
  let avatarUrl = typeof claims.picture === "string" ? claims.picture.trim() : undefined;

  if ((!name || !avatarUrl) && params.accessToken) {
    try {
      const userInfoRes = await doFetch(GOOGLE_USERINFO_ENDPOINT, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          Accept: "application/json",
        },
        cache: "no-store",
      });
      if (userInfoRes.ok) {
        const profile = (await userInfoRes.json().catch(() => null)) as Record<string, unknown> | null;
        if (profile && profile.sub === sub) {
          if (!name && typeof profile.name === "string") {
            name = profile.name.trim();
          }
          if (!avatarUrl && typeof profile.picture === "string") {
            avatarUrl = profile.picture.trim();
          }
        }
      }
    } catch {
      // Verified tokeninfo claims are sufficient even if optional userinfo fetch fails
    }
  }

  return {
    sub,
    email,
    emailVerified: true,
    name: name || email.split("@")[0] || "Designer",
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}
