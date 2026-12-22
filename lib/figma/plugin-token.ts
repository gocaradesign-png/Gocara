import { getSessionSecret, signHmacPayload, verifyHmacPayload } from "../auth/crypto.ts";

const PLUGIN_TOKEN_KIND = "gocara-figma-plugin-token";
const DEFAULT_PLUGIN_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface FigmaPluginTokenClaims {
  userId: string;
  email: string;
  name: string;
  targetOrigin?: string;
  projectId?: string;
  issuedAt: string;
  expiresAt: string;
}

export function normalizePluginTokenOrigin(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.hostname === "gocaradesign.in") {
      return "https://www.gocaradesign.in";
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const STATIC_ALLOWED_PLUGIN_ORIGINS = new Set<string>([
  "https://www.gocaradesign.in",
  "https://gocaradesign.in",
  "https://gocara-pi.vercel.app",
  "https://www.figma.com",
  "https://figma.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function normalizeOriginCandidate(raw: string | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

export function isAllowedFigmaPluginOrigin(origin: string | null, requestUrl: string): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  if (!trimmed) return false;

  // Sandboxed Figma Desktop plugin UI iframes always issue fetch requests with Origin: null.
  // Requests from null origin still require a valid HMAC-signed plugin bearer token on POST.
  if (trimmed === "null") {
    return true;
  }

  try {
    if (trimmed === new URL(requestUrl).origin) {
      return true;
    }
  } catch {
    // Ignore malformed request URL fallback
  }

  if (STATIC_ALLOWED_PLUGIN_ORIGINS.has(trimmed)) {
    return true;
  }

  const configuredOrigins = [
    normalizeOriginCandidate(process.env.NEXT_PUBLIC_SITE_URL),
    normalizeOriginCandidate(process.env.APP_URL),
    normalizeOriginCandidate(process.env.GOCARA_APP_URL),
  ];
  if (configuredOrigins.includes(trimmed)) {
    return true;
  }

  if (process.env.NODE_ENV !== "production") {
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

export function buildFigmaPluginCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
    "Cache-Control": "no-store",
  };

  if (isAllowedFigmaPluginOrigin(origin, request.url) && origin) {
    headers["Access-Control-Allow-Origin"] = origin.trim();
  }

  return headers;
}

export async function createFigmaPluginToken(
  user: { id: string; email: string; name: string },
  options?: {
    ttlMs?: number;
    secret?: string;
    targetOrigin?: string;
    projectId?: string;
  },
): Promise<{ token: string; expiresAt: string }> {
  const userId = user.id?.trim();
  const email = user.email?.trim();
  if (!userId || !email) {
    throw new Error("Authenticated user identity is required to create a plugin token.");
  }

  const nowMs = Date.now();
  const ttlMs =
    typeof options?.ttlMs === "number" && Number.isFinite(options.ttlMs)
      ? options.ttlMs
      : DEFAULT_PLUGIN_TOKEN_TTL_MS;
  const expMs = nowMs + ttlMs;
  const normalizedTargetOrigin = normalizePluginTokenOrigin(options?.targetOrigin);
  const normalizedProjectId =
    typeof options?.projectId === "string" && options.projectId.trim()
      ? options.projectId.trim().slice(0, 128)
      : undefined;

  const token = await signHmacPayload(
    {
      kind: PLUGIN_TOKEN_KIND,
      userId,
      email,
      name: user.name?.trim() || "Gocara User",
      ...(normalizedTargetOrigin ? { targetOrigin: normalizedTargetOrigin } : {}),
      ...(normalizedProjectId ? { projectId: normalizedProjectId } : {}),
      iat: nowMs,
      exp: expMs,
    },
    options?.secret ?? getSessionSecret(),
  );

  return {
    token,
    expiresAt: new Date(expMs).toISOString(),
  };
}

export async function verifyFigmaPluginToken(
  token: string | null | undefined,
  secretOrOptions?: string | { secret?: string; expectedOrigin?: string },
): Promise<FigmaPluginTokenClaims | null> {
  if (!token || typeof token !== "string") return null;
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  const secret =
    typeof secretOrOptions === "string"
      ? secretOrOptions
      : secretOrOptions?.secret;
  const expectedOrigin =
    typeof secretOrOptions === "object" && secretOrOptions
      ? normalizePluginTokenOrigin(secretOrOptions.expectedOrigin)
      : null;

  const payload = await verifyHmacPayload(trimmed, secret ?? getSessionSecret());
  if (!payload || payload.kind !== PLUGIN_TOKEN_KIND) {
    return null;
  }

  const userId = typeof payload.userId === "string" ? payload.userId.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim() : "";
  const name = typeof payload.name === "string" ? payload.name.trim() : "Gocara User";
  const targetOrigin =
    typeof payload.targetOrigin === "string"
      ? normalizePluginTokenOrigin(payload.targetOrigin) ?? undefined
      : undefined;
  const projectId =
    typeof payload.projectId === "string" && payload.projectId.trim()
      ? payload.projectId.trim().slice(0, 128)
      : undefined;
  const iat = typeof payload.iat === "number" ? payload.iat : Date.now();
  const exp = typeof payload.exp === "number" ? payload.exp : 0;

  if (!userId || !email || exp <= Date.now()) {
    return null;
  }

  if (expectedOrigin && targetOrigin && expectedOrigin !== targetOrigin) {
    return null;
  }

  return {
    userId,
    email,
    name: name || "Gocara User",
    ...(targetOrigin ? { targetOrigin } : {}),
    ...(projectId ? { projectId } : {}),
    issuedAt: new Date(iat).toISOString(),
    expiresAt: new Date(exp).toISOString(),
  };
}

export function extractBearerTokenFromRequest(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}
