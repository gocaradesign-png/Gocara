import { randomBytes, randomUUID } from "node:crypto";
import { base64UrlEncode, getSessionSecret, signHmacPayload, verifyHmacPayload } from "../auth/crypto.ts";
import type { User, UserSession } from "../auth/types.ts";
import { canPerformAction, resolveProjectAccess } from "../collaboration/permissions.ts";
import type { GocaraDatabase } from "../db/database.ts";
import type { PluginHandoffRecord } from "../db/schema.ts";
import { isProjectAccessibleToUser } from "../projects/workspace-cookie.ts";

export const PLUGIN_HANDOFF_TOKEN_KIND = "gocara-plugin-handoff";
export const PLUGIN_HANDOFF_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const CANONICAL_PRODUCTION_ORIGIN = "https://www.gocaradesign.in";

export interface PluginHandoffClaims {
  handoffId: string;
  userId: string;
  projectId: string;
  auditId: string;
  issuedAt: number;
  expiresAt: number;
}

export class PluginHandoffError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 500;
  readonly code:
    | "missing_handoff"
    | "malformed_handoff"
    | "invalid_signature"
    | "expired_handoff"
    | "already_consumed"
    | "wrong_user"
    | "project_not_found"
    | "audit_not_found"
    | "audit_project_mismatch"
    | "unauthorized";

  constructor(
    message: string,
    status: 400 | 401 | 403 | 404 | 500,
    code: PluginHandoffError["code"],
  ) {
    super(message);
    this.name = "PluginHandoffError";
    this.status = status;
    this.code = code;
  }
}

interface PostgresExecutorLike {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<T[]>;
}

function getPostgresExecutor(db: GocaraDatabase): PostgresExecutorLike | null {
  const adapter = db.adapter as unknown as { executor?: PostgresExecutorLike };
  if (adapter && typeof adapter.executor?.query === "function") {
    return adapter.executor;
  }
  return null;
}

const ensuredExecutors = new WeakSet<object>();

async function ensurePluginHandoffsTable(executor: PostgresExecutorLike): Promise<void> {
  if (ensuredExecutors.has(executor)) return;
  await executor.query(
    `CREATE TABLE IF NOT EXISTS plugin_handoffs (
      handoff_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      audit_id TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used BOOLEAN NOT NULL DEFAULT FALSE,
      consumed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  );
  await executor.query(
    `CREATE INDEX IF NOT EXISTS idx_plugin_handoffs_expires_at ON plugin_handoffs (expires_at)`,
  );
  ensuredExecutors.add(executor);
}

function generateHandoffId(): string {
  const uuid =
    typeof randomUUID === "function"
      ? randomUUID().replaceAll("-", "")
      : base64UrlEncode(randomBytes(16));
  const entropy = base64UrlEncode(randomBytes(12));
  return `ho-${uuid}-${entropy}`;
}

function isLocalhostOrigin(rawOrigin: string): boolean {
  try {
    const parsed = new URL(rawOrigin);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/**
 * Resolve canonical origin for plugin browser handoff URLs.
 * Production always uses https://www.gocaradesign.in (never old Vercel or random deployment URLs),
 * while localhost development continues to work seamlessly.
 */
export function resolveCanonicalPluginHandoffOrigin(
  requestUrl?: string,
  headers?: Pick<Headers, "get">,
): string {
  const forwardedHostRaw = headers?.get("x-forwarded-host")?.trim();
  const forwardedProtoRaw = headers?.get("x-forwarded-proto")?.trim();
  let requestOrigin = "";

  if (forwardedHostRaw) {
    const host = forwardedHostRaw.split(",")[0]?.trim();
    const proto = (forwardedProtoRaw?.split(",")[0]?.trim() || "https").toLowerCase();
    if (host && (proto === "http" || proto === "https")) {
      try {
        requestOrigin = new URL(`${proto}://${host}`).origin;
      } catch {
        requestOrigin = "";
      }
    }
  }

  if (!requestOrigin && requestUrl) {
    try {
      const parsed = new URL(requestUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        requestOrigin = parsed.origin;
      }
    } catch {
      requestOrigin = "";
    }
  }

  // Keep local dev on localhost when running locally and not in Vercel production
  if (
    process.env.VERCEL_ENV !== "production" &&
    requestOrigin &&
    isLocalhostOrigin(requestOrigin)
  ) {
    return requestOrigin;
  }

  // Never hand off production users to gocara-pi.vercel.app or preview deployment URLs
  const envUrlRaw =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim();
  if (envUrlRaw) {
    try {
      const parsed = new URL(envUrlRaw);
      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        !parsed.hostname.endsWith(".vercel.app") &&
        (process.env.VERCEL_ENV !== "production" || !isLocalhostOrigin(parsed.origin))
      ) {
        if (parsed.hostname === "gocaradesign.in") {
          return CANONICAL_PRODUCTION_ORIGIN;
        }
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env override and fall back to canonical production origin
    }
  }

  return CANONICAL_PRODUCTION_ORIGIN;
}

export async function signPluginHandoffToken(
  claims: Omit<PluginHandoffClaims, "issuedAt" | "expiresAt"> & {
    issuedAt?: number;
    ttlMs?: number;
  },
  secret: string = getSessionSecret(),
): Promise<{ token: string; issuedAt: number; expiresAt: number }> {
  const issuedAt = claims.issuedAt ?? Date.now();
  const ttlMs =
    typeof claims.ttlMs === "number" && Number.isFinite(claims.ttlMs)
      ? claims.ttlMs
      : PLUGIN_HANDOFF_TTL_MS;
  const expiresAt = issuedAt + ttlMs;

  const token = await signHmacPayload(
    {
      kind: PLUGIN_HANDOFF_TOKEN_KIND,
      handoffId: claims.handoffId,
      userId: claims.userId,
      projectId: claims.projectId,
      auditId: claims.auditId,
      iat: issuedAt,
      exp: expiresAt,
    },
    secret,
  );

  return { token, issuedAt, expiresAt };
}

export async function verifyPluginHandoffToken(
  rawToken: string | null | undefined,
  secret: string = getSessionSecret(),
): Promise<PluginHandoffClaims> {
  if (!rawToken || typeof rawToken !== "string" || !rawToken.trim()) {
    throw new PluginHandoffError("Missing handoff token.", 400, "missing_handoff");
  }

  const trimmed = rawToken.trim();
  if (trimmed.length > 2048 || trimmed.split(".").length !== 3) {
    throw new PluginHandoffError("Malformed handoff token.", 400, "malformed_handoff");
  }

  // Verify HMAC signature manually via verifyHmacPayload; distinguish expiry vs tamper when safe
  const payload = await verifyHmacPayload(trimmed, secret);
  if (!payload) {
    // Check if signature matches structure but expired vs invalid signature
    try {
      const parts = trimmed.split(".");
      const decodedJson = Buffer.from(
        parts[1]!.replaceAll("-", "+").replaceAll("_", "/"),
        "base64",
      ).toString("utf8");
      const parsed = JSON.parse(decodedJson) as { exp?: unknown };
      if (typeof parsed.exp === "number" && parsed.exp < Date.now()) {
        throw new PluginHandoffError(
          "This Gocara handoff link has expired.",
          401,
          "expired_handoff",
        );
      }
    } catch (inner) {
      if (inner instanceof PluginHandoffError) throw inner;
    }
    throw new PluginHandoffError(
      "Invalid or tampered handoff signature.",
      401,
      "invalid_signature",
    );
  }

  if (payload.kind !== PLUGIN_HANDOFF_TOKEN_KIND) {
    throw new PluginHandoffError("Invalid handoff token type.", 401, "invalid_signature");
  }

  const handoffId = typeof payload.handoffId === "string" ? payload.handoffId.trim() : "";
  const userId = typeof payload.userId === "string" ? payload.userId.trim() : "";
  const projectId = typeof payload.projectId === "string" ? payload.projectId.trim() : "";
  const auditId = typeof payload.auditId === "string" ? payload.auditId.trim() : "";
  const issuedAt = typeof payload.iat === "number" ? payload.iat : 0;
  const expiresAt = typeof payload.exp === "number" ? payload.exp : 0;

  if (!handoffId || !userId || !projectId || !auditId || expiresAt <= Date.now()) {
    throw new PluginHandoffError("Malformed or expired handoff token.", 400, "malformed_handoff");
  }

  return {
    handoffId,
    userId,
    projectId,
    auditId,
    issuedAt,
    expiresAt,
  };
}

async function storePluginHandoffRecord(
  db: GocaraDatabase,
  record: PluginHandoffRecord,
): Promise<void> {
  const executor = getPostgresExecutor(db);
  if (executor) {
    await ensurePluginHandoffsTable(executor);
    await executor.query(
      `INSERT INTO plugin_handoffs (handoff_id, user_id, project_id, audit_id, expires_at, used, created_at)
       VALUES ($1, $2, $3, $4, $5::timestamptz, FALSE, $6::timestamptz)`,
      [
        record.handoffId,
        record.userId,
        record.projectId,
        record.auditId,
        record.expiresAt,
        record.createdAt,
      ],
    );
    return;
  }

  await db.adapter.update((schema) => {
    const existing = schema.pluginHandoffs ?? [];
    const nowMs = Date.now();
    // Prune expired entries older than 1 hour to keep local JSON compact
    schema.pluginHandoffs = existing.filter(
      (item) => Date.parse(item.expiresAt) > nowMs - 3600_000,
    );
    schema.pluginHandoffs.push(record);
  });
}

/**
 * Atomically consume a single-use handoff record.
 * Never performs check-then-update; Postgres uses UPDATE ... WHERE used = FALSE AND expires_at > NOW() RETURNING *,
 * and StorageAdapter runs inside the serialized update mutex.
 */
async function consumePluginHandoffAtomically(
  db: GocaraDatabase,
  params: {
    handoffId: string;
    userId: string;
    projectId: string;
    auditId: string;
  },
): Promise<PluginHandoffRecord> {
  const executor = getPostgresExecutor(db);
  if (executor) {
    await ensurePluginHandoffsTable(executor);
    const rows = await executor.query<{
      handoff_id: string;
      user_id: string;
      project_id: string;
      audit_id: string;
      expires_at: string | Date;
      used: boolean;
      consumed_at: string | Date | null;
      created_at: string | Date;
    }>(
      `UPDATE plugin_handoffs
       SET used = TRUE,
           consumed_at = NOW()
       WHERE handoff_id = $1
         AND user_id = $2
         AND project_id = $3
         AND audit_id = $4
         AND used = FALSE
         AND expires_at > NOW()
       RETURNING handoff_id, user_id, project_id, audit_id, expires_at, used, consumed_at, created_at`,
      [params.handoffId, params.userId, params.projectId, params.auditId],
    );

    const row = rows[0];
    if (!row) {
      // Query safely for diagnostic failure reason (no mutation)
      const existingRows = await executor.query<{
        user_id: string;
        project_id: string;
        audit_id: string;
        used: boolean;
        expires_at: string | Date;
      }>(
        `SELECT user_id, project_id, audit_id, used, expires_at FROM plugin_handoffs WHERE handoff_id = $1 LIMIT 1`,
        [params.handoffId],
      );
      const found = existingRows[0];
      if (!found) {
        throw new PluginHandoffError("Handoff link could not be found.", 401, "invalid_signature");
      }
      if (found.user_id !== params.userId) {
        throw new PluginHandoffError("Handoff belongs to a different user.", 403, "wrong_user");
      }
      if (found.project_id !== params.projectId || found.audit_id !== params.auditId) {
        throw new PluginHandoffError("Handoff target mismatch.", 403, "audit_project_mismatch");
      }
      if (found.used) {
        throw new PluginHandoffError(
          "This Gocara handoff link has already been used.",
          401,
          "already_consumed",
        );
      }
      throw new PluginHandoffError("This Gocara handoff link has expired.", 401, "expired_handoff");
    }

    return {
      handoffId: String(row.handoff_id),
      userId: String(row.user_id),
      projectId: String(row.project_id),
      auditId: String(row.audit_id),
      expiresAt:
        row.expires_at instanceof Date ? row.expires_at.toISOString() : String(row.expires_at),
      used: Boolean(row.used),
      consumedAt: row.consumed_at
        ? row.consumed_at instanceof Date
          ? row.consumed_at.toISOString()
          : String(row.consumed_at)
        : undefined,
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    };
  }

  let consumedRecord: PluginHandoffRecord | null = null;
  let failureError: PluginHandoffError | null = null;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  await db.adapter.update((schema) => {
    const list = schema.pluginHandoffs ?? [];
    const target = list.find((item) => item.handoffId === params.handoffId);
    if (!target) {
      failureError = new PluginHandoffError(
        "Handoff link could not be found.",
        401,
        "invalid_signature",
      );
      return;
    }
    if (target.userId !== params.userId) {
      failureError = new PluginHandoffError(
        "Handoff belongs to a different user.",
        403,
        "wrong_user",
      );
      return;
    }
    if (target.projectId !== params.projectId || target.auditId !== params.auditId) {
      failureError = new PluginHandoffError(
        "Handoff target mismatch.",
        403,
        "audit_project_mismatch",
      );
      return;
    }
    if (target.used) {
      failureError = new PluginHandoffError(
        "This Gocara handoff link has already been used.",
        401,
        "already_consumed",
      );
      return;
    }
    if (Date.parse(target.expiresAt) <= nowMs) {
      failureError = new PluginHandoffError(
        "This Gocara handoff link has expired.",
        401,
        "expired_handoff",
      );
      return;
    }

    target.used = true;
    target.consumedAt = nowIso;
    consumedRecord = { ...target };
  });

  if (failureError) {
    throw failureError;
  }
  if (!consumedRecord) {
    throw new PluginHandoffError("Unable to consume handoff.", 401, "already_consumed");
  }
  return consumedRecord;
}

export async function resolveCanonicalPluginUser(
  db: GocaraDatabase,
  claims: { userId: string; email: string; name: string },
): Promise<{ id: string; email: string; name: string }> {
  await db.init();
  const byId = await db.users.findById(claims.userId);
  if (byId && !byId.isGuest) {
    return { id: byId.id, email: byId.email, name: byId.name };
  }
  const byEmail = await db.users.findByEmail(claims.email);
  if (byEmail && !byEmail.isGuest) {
    return { id: byEmail.id, email: byEmail.email, name: byEmail.name };
  }
  return {
    id: claims.userId,
    email: claims.email,
    name: claims.name,
  };
}

export async function issuePluginBrowserHandoff(
  db: GocaraDatabase,
  params: {
    userId: string;
    projectId: string;
    auditId: string;
    origin?: string;
    ttlMs?: number;
    secret?: string;
  },
): Promise<{
  handoffId: string;
  handoffUrl: string;
  handoffExpiresAt: string;
}> {
  await db.init();
  const userId = params.userId.trim();
  const projectId = params.projectId.trim();
  const auditId = params.auditId.trim();
  if (!userId || !projectId || !auditId) {
    throw new PluginHandoffError(
      "userId, projectId, and auditId are required to issue a handoff.",
      400,
      "malformed_handoff",
    );
  }

  const user = await db.users.findById(userId);
  if (!user || user.isGuest) {
    throw new PluginHandoffError(
      "Registered Gocara account required for browser handoff.",
      401,
      "unauthorized",
    );
  }

  const project = await db.projects.findById(projectId);
  if (!project) {
    throw new PluginHandoffError("Project was not found.", 404, "project_not_found");
  }

  const isOwner = isProjectAccessibleToUser(project, user.id);
  if (!isOwner) {
    const access = await resolveProjectAccess(db, projectId, { id: user.id, email: user.email });
    if (!access.allowed || !access.role || !canPerformAction(access.role, "viewProject")) {
      throw new PluginHandoffError(
        "You do not have access to this project.",
        403,
        "wrong_user",
      );
    }
  }

  const audit = await db.audits.findById(auditId);
  if (!audit) {
    throw new PluginHandoffError("Audit was not found.", 404, "audit_not_found");
  }
  if (audit.projectId !== projectId) {
    throw new PluginHandoffError(
      "Audit does not belong to the requested project.",
      403,
      "audit_project_mismatch",
    );
  }

  const handoffId = generateHandoffId();
  const issued = await signPluginHandoffToken(
    {
      handoffId,
      userId: user.id,
      projectId,
      auditId,
      ttlMs: params.ttlMs,
    },
    params.secret,
  );
  const expiresAtIso = new Date(issued.expiresAt).toISOString();

  await storePluginHandoffRecord(db, {
    handoffId,
    userId: user.id,
    projectId,
    auditId,
    expiresAt: expiresAtIso,
    used: false,
    createdAt: new Date(issued.issuedAt).toISOString(),
  });

  const baseOrigin = (params.origin?.trim() || CANONICAL_PRODUCTION_ORIGIN).replace(/\/+$/, "");
  const handoffUrl = `${baseOrigin}/api/auth/plugin-handoff?handoff=${encodeURIComponent(issued.token)}`;

  return {
    handoffId,
    handoffUrl,
    handoffExpiresAt: expiresAtIso,
  };
}

export async function redeemPluginBrowserHandoff(
  db: GocaraDatabase,
  params: {
    rawToken: string | null | undefined;
    existingSession: UserSession | null;
    secret?: string;
    issueSession: (user: User) => Promise<{
      user: User;
      sessionToken: string;
      expiresAt: number;
    }>;
  },
): Promise<{
  ok: true;
  userId: string;
  projectId: string;
  auditId: string;
  redirectPath: string;
  sessionToSet: { sessionToken: string; expiresAt: number } | null;
}> {
  const claims = await verifyPluginHandoffToken(params.rawToken, params.secret);

  if (params.existingSession && !params.existingSession.user.isGuest) {
    if (params.existingSession.user.id !== claims.userId) {
      throw new PluginHandoffError(
        "You are signed in as a different Gocara user than the Figma plugin token owner.",
        403,
        "wrong_user",
      );
    }
  }

  await db.init();

  const dbUser = await db.users.findById(claims.userId);
  if (!dbUser || dbUser.isGuest) {
    throw new PluginHandoffError(
      "The Gocara account for this handoff could not be verified.",
      401,
      "unauthorized",
    );
  }

  const project = await db.projects.findById(claims.projectId);
  if (!project) {
    throw new PluginHandoffError("Target project was not found.", 404, "project_not_found");
  }

  const hasProjectAccess =
    isProjectAccessibleToUser(project, dbUser.id) ||
    (await resolveProjectAccess(db, project.id, { id: dbUser.id, email: dbUser.email }))
      .allowed;
  if (!hasProjectAccess) {
    throw new PluginHandoffError(
      "You do not have permission to open this project.",
      403,
      "wrong_user",
    );
  }

  const audit = await db.audits.findById(claims.auditId);
  if (!audit) {
    throw new PluginHandoffError("Target audit was not found.", 404, "audit_not_found");
  }
  if (audit.projectId !== claims.projectId) {
    throw new PluginHandoffError(
      "Audit does not belong to the requested project.",
      403,
      "audit_project_mismatch",
    );
  }

  await consumePluginHandoffAtomically(db, {
    handoffId: claims.handoffId,
    userId: claims.userId,
    projectId: claims.projectId,
    auditId: claims.auditId,
  });

  let sessionToSet: { sessionToken: string; expiresAt: number } | null = null;
  if (!params.existingSession || params.existingSession.user.isGuest) {
    const issuedSession = await params.issueSession({
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      ...(dbUser.avatarUrl ? { avatarUrl: dbUser.avatarUrl } : {}),
      createdAt: dbUser.createdAt,
      isGuest: false,
    });
    sessionToSet = {
      sessionToken: issuedSession.sessionToken,
      expiresAt: issuedSession.expiresAt,
    };
  }

  return {
    ok: true,
    userId: claims.userId,
    projectId: claims.projectId,
    auditId: claims.auditId,
    redirectPath: `/projects/${encodeURIComponent(claims.projectId)}?auditId=${encodeURIComponent(claims.auditId)}`,
    sessionToSet,
  };
}
