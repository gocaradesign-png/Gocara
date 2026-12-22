import {
  base64UrlEncode,
  constantTimeEqual,
  decryptSensitivePayload,
  encryptSensitivePayload,
  getSessionSecret,
  signHmacPayload,
  verifyHmacPayload,
} from "../auth/crypto.ts";

export const FIGMA_OAUTH_STATE_COOKIE = "gocara_figma_oauth_state";
export const FIGMA_OAUTH_TOKEN_COOKIE = "gocara_figma_oauth";
export const FIGMA_OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const FIGMA_OAUTH_DEFAULT_SCOPE = "file_content:read";
export const FIGMA_OAUTH_AUTHORIZATION_URL = "https://www.figma.com/oauth";
export const FIGMA_OAUTH_TOKEN_URL = "https://api.figma.com/v1/oauth/token";
export const FIGMA_OAUTH_DEFAULT_REDIRECT_URI = "https://www.gocaradesign.in/api/auth/figma/callback";

const DEFAULT_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days fallback if expires_in omitted

export interface FigmaOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface FigmaOAuthTokenResponse {
  user_id?: string | number;
  user_id_string?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
  message?: string;
}

export interface FigmaOAuthTokenResult {
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds: number;
  figmaUserId?: string;
  scope: string;
}

export interface VerifiedFigmaOAuthState {
  state: string;
  userId: string;
  redirectTo: string;
  issuedAt: number;
  expiresAt: number;
}

export interface StoredFigmaOAuthCredential {
  userId: string;
  accessToken: string;
  refreshToken?: string;
  figmaUserId?: string;
  scope: string;
  issuedAt: number;
  expiresAt: number;
}

export interface FigmaConnectionStatusPayload {
  connected: boolean;
  authorizationState?: "connected" | "not-connected" | "authorization-required";
  accountLabel?: string;
  scope?: string;
  expiresAt?: number;
  errorMessage?: string;
}

/**
 * Clamp post-OAuth redirects strictly to safe relative internal paths.
 */
export function sanitizeFigmaReturnPath(rawRedirect?: string | null): string {
  if (!rawRedirect || typeof rawRedirect !== "string") {
    return "/projects";
  }
  const trimmed = rawRedirect.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/projects";
  }
  return trimmed;
}

/**
 * Normalize an explicit Figma callback URL by trimming whitespace and stripping trailing slashes.
 */
export function normalizeFigmaRedirectUri(rawUri: string): string | null {
  try {
    const parsed = new URL(rawUri.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

/**
 * Resolve the external request origin, honoring proxy headers behind Vercel/CDN reverse proxies.
 */
export function resolveFigmaRequestOrigin(
  requestUrl?: string,
  headers?: Pick<Headers, "get">,
): string {
  const forwardedHostRaw = headers?.get("x-forwarded-host")?.trim();
  const forwardedProtoRaw = headers?.get("x-forwarded-proto")?.trim();
  if (forwardedHostRaw) {
    const host = forwardedHostRaw.split(",")[0]?.trim();
    const proto = (forwardedProtoRaw?.split(",")[0]?.trim() || "https").toLowerCase();
    if (host && (proto === "http" || proto === "https")) {
      try {
        return new URL(`${proto}://${host}`).origin;
      } catch {
        // Fallback to requestUrl below
      }
    }
  }

  if (requestUrl) {
    try {
      const parsed = new URL(requestUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fallback to NEXT_PUBLIC_APP_URL below
    }
  }

  return "";
}

/**
 * Resolve Figma OAuth 2.0 client credentials and callback URL from environment variables.
 * Never returns or defaults credentials when FIGMA_CLIENT_ID or FIGMA_CLIENT_SECRET is missing.
 */
export function getFigmaOAuthConfig(
  requestUrl?: string,
  headers?: Pick<Headers, "get">,
): FigmaOAuthConfig | null {
  const clientId = process.env.FIGMA_CLIENT_ID?.trim();
  const clientSecret = process.env.FIGMA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }

  const explicitRedirectUri = process.env.FIGMA_REDIRECT_URI?.trim();
  if (explicitRedirectUri) {
    const normalized = normalizeFigmaRedirectUri(explicitRedirectUri);
    if (!normalized) {
      return null;
    }
    return {
      clientId,
      clientSecret,
      redirectUri: normalized,
    };
  }

  let origin = resolveFigmaRequestOrigin(requestUrl, headers);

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

  return {
    clientId,
    clientSecret,
    redirectUri: origin ? `${origin}/api/auth/figma/callback` : FIGMA_OAUTH_DEFAULT_REDIRECT_URI,
  };
}

export interface SafeFigmaOAuthDiagnostics {
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasExplicitRedirectUri: boolean;
  maskedClientId: string | null;
  redirectUri: string | null;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  scope: string;
  vercelEnv: string;
}

export function maskFigmaClientId(clientId?: string | null): string | null {
  const trimmed = clientId?.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}...`;
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

/**
 * Returns non-sensitive runtime diagnostics for Figma OAuth troubleshooting.
 * Never includes secrets, authorization codes, tokens, cookies, or user identifiers.
 */
export function buildSafeFigmaOAuthDiagnostics(
  config: FigmaOAuthConfig | null,
): SafeFigmaOAuthDiagnostics {
  const hasClientId = Boolean(process.env.FIGMA_CLIENT_ID?.trim() || config?.clientId);
  const hasClientSecret = Boolean(process.env.FIGMA_CLIENT_SECRET?.trim() || config?.clientSecret);
  const hasExplicitRedirectUri = Boolean(process.env.FIGMA_REDIRECT_URI?.trim());
  return {
    hasClientId,
    hasClientSecret,
    hasExplicitRedirectUri,
    maskedClientId: maskFigmaClientId(config?.clientId ?? process.env.FIGMA_CLIENT_ID),
    redirectUri: config?.redirectUri ?? null,
    authorizationEndpoint: FIGMA_OAUTH_AUTHORIZATION_URL,
    tokenEndpoint: FIGMA_OAUTH_TOKEN_URL,
    scope: FIGMA_OAUTH_DEFAULT_SCOPE,
    vercelEnv: process.env.VERCEL_ENV?.trim() || process.env.NODE_ENV || "unknown",
  };
}

export function generateFigmaStateToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Build Figma's OAuth 2.0 authorization URL requesting file_content:read scope.
 */
export function buildFigmaAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  scope?: string;
}): string {
  const url = new URL(FIGMA_OAUTH_AUTHORIZATION_URL);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("scope", params.scope || FIGMA_OAUTH_DEFAULT_SCOPE);
  url.searchParams.set("state", params.state);
  url.searchParams.set("response_type", "code");
  return url.toString();
}

export async function createSignedFigmaOAuthStateCookie(params: {
  state: string;
  userId: string;
  redirectTo?: string;
  issuedAt?: number;
  secret?: string;
}): Promise<string> {
  const issuedAt = params.issuedAt ?? Date.now();
  const expiresAt = issuedAt + FIGMA_OAUTH_STATE_TTL_MS;
  return signHmacPayload(
    {
      state: params.state,
      userId: params.userId,
      redirectTo: sanitizeFigmaReturnPath(params.redirectTo),
      iat: issuedAt,
      exp: expiresAt,
      kind: "figma-oauth-state",
    },
    params.secret ?? getSessionSecret(),
  );
}

export async function verifySignedFigmaOAuthStateCookie(
  cookieValue: string | undefined,
  returnedState: string | null | undefined,
  expectedUserId?: string,
  secret: string = getSessionSecret(),
): Promise<VerifiedFigmaOAuthState | null> {
  if (!cookieValue || !returnedState) return null;

  const payload = await verifyHmacPayload(cookieValue, secret);
  if (!payload || payload.kind !== "figma-oauth-state") return null;

  const cookieState = payload.state;
  const userId = payload.userId;
  if (typeof cookieState !== "string" || !cookieState || typeof userId !== "string" || !userId) {
    return null;
  }

  if (expectedUserId && userId !== expectedUserId) {
    return null;
  }

  const encoder = new TextEncoder();
  const expectedBytes = encoder.encode(cookieState);
  const actualBytes = encoder.encode(returnedState);
  if (!constantTimeEqual(expectedBytes, actualBytes)) {
    return null;
  }

  return {
    state: cookieState,
    userId,
    redirectTo: sanitizeFigmaReturnPath(
      typeof payload.redirectTo === "string" ? payload.redirectTo : undefined,
    ),
    issuedAt: typeof payload.iat === "number" ? payload.iat : Date.now(),
    expiresAt: payload.exp as number,
  };
}

/**
 * Exchange Figma authorization code for OAuth access credentials on the server.
 * Never logs or exposes client_secret, authorization code, or returned tokens.
 */
export async function exchangeFigmaCodeForTokens(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  tokenEndpoint?: string;
  fetchImpl?: typeof fetch;
}): Promise<FigmaOAuthTokenResult> {
  const doFetch = params.fetchImpl ?? fetch;
  const basicAuth = Buffer.from(`${params.clientId}:${params.clientSecret}`, "utf8").toString("base64");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.redirectUri,
  });

  const response = await doFetch(params.tokenEndpoint || FIGMA_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as FigmaOAuthTokenResponse | null;
  const accessToken =
    payload && typeof payload.access_token === "string" ? payload.access_token.trim() : "";

  if (!response.ok || !payload || payload.error || !accessToken) {
    const safeReason =
      payload?.error_description ||
      payload?.message ||
      payload?.error ||
      `Figma OAuth token exchange failed (HTTP ${response.status})`;
    throw new Error(safeReason);
  }

  const expiresInSeconds =
    typeof payload.expires_in === "number" && Number.isFinite(payload.expires_in) && payload.expires_in > 0
      ? Math.floor(payload.expires_in)
      : DEFAULT_TOKEN_TTL_SECONDS;

  const refreshToken =
    typeof payload.refresh_token === "string" && payload.refresh_token.trim()
      ? payload.refresh_token.trim()
      : undefined;

  const rawFigmaUserId = payload.user_id_string ?? payload.user_id;
  const figmaUserId =
    rawFigmaUserId !== undefined && rawFigmaUserId !== null && String(rawFigmaUserId).trim()
      ? String(rawFigmaUserId).trim()
      : undefined;

  return {
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    expiresInSeconds,
    ...(figmaUserId ? { figmaUserId } : {}),
    scope:
      typeof payload.scope === "string" && payload.scope.trim()
        ? payload.scope.trim()
        : FIGMA_OAUTH_DEFAULT_SCOPE,
  };
}

/**
 * In-memory per-user server cache for Figma OAuth credentials paired with encrypted HttpOnly
 * cookie persistence so credentials survive across isolated serverless functions.
 */
export class InMemoryFigmaOAuthStore {
  private readonly tokensByUserId = new Map<string, StoredFigmaOAuthCredential>();

  setToken(userId: string, credential: StoredFigmaOAuthCredential): void {
    this.tokensByUserId.set(userId, credential);
  }

  getToken(userId: string): StoredFigmaOAuthCredential | null {
    const record = this.tokensByUserId.get(userId);
    if (!record) return null;
    if (record.expiresAt < Date.now()) {
      this.tokensByUserId.delete(userId);
      return null;
    }
    return record;
  }

  deleteToken(userId: string): boolean {
    return this.tokensByUserId.delete(userId);
  }

  clear(): void {
    this.tokensByUserId.clear();
  }
}

declare global {
  var __gocaraFigmaOAuthStore: InMemoryFigmaOAuthStore | undefined;
}

export function getFigmaOAuthStore(): InMemoryFigmaOAuthStore {
  if (!globalThis.__gocaraFigmaOAuthStore) {
    globalThis.__gocaraFigmaOAuthStore = new InMemoryFigmaOAuthStore();
  }
  return globalThis.__gocaraFigmaOAuthStore;
}

export async function createEncryptedFigmaTokenCookie(
  credential: StoredFigmaOAuthCredential,
  secret: string = getSessionSecret(),
): Promise<string> {
  return encryptSensitivePayload(
    {
      v: 1,
      kind: "figma-oauth-token",
      userId: credential.userId,
      accessToken: credential.accessToken,
      ...(credential.refreshToken ? { refreshToken: credential.refreshToken } : {}),
      ...(credential.figmaUserId ? { figmaUserId: credential.figmaUserId } : {}),
      scope: credential.scope,
      iat: credential.issuedAt,
      exp: credential.expiresAt,
    },
    secret,
  );
}

export async function inspectFigmaTokenCookie(
  cookieValue: string | undefined,
  expectedUserId: string,
  secret: string = getSessionSecret(),
): Promise<{ credential: StoredFigmaOAuthCredential | null; expired: boolean }> {
  if (!cookieValue || !expectedUserId) return { credential: null, expired: false };
  const payload = await decryptSensitivePayload(cookieValue, secret);
  if (!payload) {
    return { credential: null, expired: true };
  }
  if (payload.kind !== "figma-oauth-token") {
    return { credential: null, expired: false };
  }

  if (
    payload.userId !== expectedUserId ||
    typeof payload.accessToken !== "string" ||
    !payload.accessToken.trim() ||
    typeof payload.exp !== "number"
  ) {
    return { credential: null, expired: false };
  }

  if (payload.exp <= Date.now()) {
    return { credential: null, expired: true };
  }

  return {
    expired: false,
    credential: {
      userId: expectedUserId,
      accessToken: payload.accessToken,
      ...(typeof payload.refreshToken === "string" && payload.refreshToken
        ? { refreshToken: payload.refreshToken }
        : {}),
      ...(typeof payload.figmaUserId === "string" && payload.figmaUserId
        ? { figmaUserId: payload.figmaUserId }
        : {}),
      scope:
        typeof payload.scope === "string" && payload.scope.trim()
          ? payload.scope
          : FIGMA_OAUTH_DEFAULT_SCOPE,
      issuedAt: typeof payload.iat === "number" ? payload.iat : Date.now(),
      expiresAt: payload.exp,
    },
  };
}

export async function readEncryptedFigmaTokenCookie(
  cookieValue: string | undefined,
  expectedUserId: string,
  secret: string = getSessionSecret(),
): Promise<StoredFigmaOAuthCredential | null> {
  const inspected = await inspectFigmaTokenCookie(cookieValue, expectedUserId, secret);
  return inspected.credential;
}

export async function saveUserFigmaOAuthCredential(params: {
  userId: string;
  token: FigmaOAuthTokenResult;
  issuedAt?: number;
  store?: InMemoryFigmaOAuthStore;
  secret?: string;
}): Promise<{ credential: StoredFigmaOAuthCredential; cookieValue: string }> {
  const issuedAt = params.issuedAt ?? Date.now();
  const credential: StoredFigmaOAuthCredential = {
    userId: params.userId,
    accessToken: params.token.accessToken,
    ...(params.token.refreshToken ? { refreshToken: params.token.refreshToken } : {}),
    ...(params.token.figmaUserId ? { figmaUserId: params.token.figmaUserId } : {}),
    scope: params.token.scope,
    issuedAt,
    expiresAt: issuedAt + params.token.expiresInSeconds * 1000,
  };

  const store = params.store ?? getFigmaOAuthStore();
  store.setToken(params.userId, credential);
  const cookieValue = await createEncryptedFigmaTokenCookie(credential, params.secret);
  return { credential, cookieValue };
}

export async function resolveUserFigmaOAuthCredential(params: {
  userId?: string | null;
  cookieValue?: string | undefined;
  store?: InMemoryFigmaOAuthStore;
  secret?: string;
}): Promise<StoredFigmaOAuthCredential | null> {
  if (!params.userId) return null;
  const store = params.store ?? getFigmaOAuthStore();

  if (params.cookieValue) {
    const fromCookie = await readEncryptedFigmaTokenCookie(
      params.cookieValue,
      params.userId,
      params.secret,
    );
    if (fromCookie) {
      store.setToken(params.userId, fromCookie);
      return fromCookie;
    }
  }

  return store.getToken(params.userId);
}

export function clearUserFigmaOAuthCredential(params: {
  userId?: string | null;
  store?: InMemoryFigmaOAuthStore;
}): void {
  if (!params.userId) return;
  const store = params.store ?? getFigmaOAuthStore();
  store.deleteToken(params.userId);
}

export function maskFigmaAccountLabel(figmaUserId?: string): string {
  if (!figmaUserId || !figmaUserId.trim()) {
    return "Connected Figma Account";
  }
  const clean = figmaUserId.trim();
  const suffix = clean.length > 4 ? clean.slice(-4) : clean;
  return `Figma Account (ID ••••${suffix})`;
}

export function buildFigmaConnectionStatus(
  credential: StoredFigmaOAuthCredential | null,
  options?: { expired?: boolean },
): FigmaConnectionStatusPayload {
  if (!credential) {
    if (options?.expired) {
      return {
        connected: false,
        authorizationState: "authorization-required",
        errorMessage: "Your Figma authorization expired. Reconnect Figma to continue.",
      };
    }
    return { connected: false };
  }
  return {
    connected: true,
    authorizationState: "connected",
    accountLabel: maskFigmaAccountLabel(credential.figmaUserId),
    scope: credential.scope,
    expiresAt: credential.expiresAt,
  };
}

export type FigmaCredentialSelection =
  | {
      allowed: true;
      token: string;
      authScheme: "bearer" | "token";
      source: "user-oauth" | "shared-env";
    }
  | { allowed: false; reason: string };

/**
 * Resolve which Figma credential a server operation may use.
 * Authenticated user OAuth credentials always take precedence over FIGMA_ACCESS_TOKEN,
 * and requireUserOAuth blocks falling back to the shared token entirely.
 */
export function selectFigmaCredentialSource(params: {
  userAccessToken?: string | null;
  sharedAccessToken?: string | null;
  requireUserOAuth?: boolean;
}): FigmaCredentialSelection {
  const userToken = params.userAccessToken?.trim();
  if (userToken) {
    return {
      allowed: true,
      token: userToken,
      authScheme: "bearer",
      source: "user-oauth",
    };
  }

  if (params.requireUserOAuth) {
    return {
      allowed: false,
      reason: "Connect your Figma account to import or inspect Figma designs.",
    };
  }

  const sharedToken = params.sharedAccessToken?.trim();
  if (sharedToken) {
    return {
      allowed: true,
      token: sharedToken,
      authScheme: "token",
      source: "shared-env",
    };
  }

  return {
    allowed: false,
    reason: "No Figma access token is configured on the server.",
  };
}
