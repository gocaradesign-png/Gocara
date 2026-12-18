import type { UserSession } from "../auth/types.ts";
import { getDatabase, type GocaraDatabase } from "../db/database.ts";

/**
 * A user is considered "Online" / "Active now" only if their latest non-logged-out
 * session recorded activity within this 5-minute heartbeat window.
 */
export const ADMIN_ACTIVE_WINDOW_MS = 5 * 60 * 1000;

/**
 * Visits within the same 30-minute window for a visitor cookie collapse into a single
 * visit record so page refreshes do not double-count as separate visits.
 */
export const VISIT_WINDOW_MS = 30 * 60 * 1000;

export const VISIT_COOKIE_NAME = "gocara_visit_id";

function generateTrackingId(prefix: string): string {
  const suffix =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${suffix}`;
}

export function normalizeTrackedPath(rawPath?: string): string {
  if (!rawPath || typeof rawPath !== "string") return "/";
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/")) return "/";
  return trimmed.split("?")[0]!.slice(0, 180) || "/";
}

export function isTrackablePublicAppPath(pathname: string): boolean {
  if (!pathname.startsWith("/")) return false;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return false;
  if (pathname.startsWith("/api/")) return false;
  return true;
}

export function createVisitBucketKey(visitorKey: string, timestampMs: number): string {
  const windowBucket = Math.floor(timestampMs / VISIT_WINDOW_MS);
  return `${visitorKey}:${windowBucket}`;
}

export async function recordUserLoginActivity(
  session: UserSession,
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<void> {
  if (!session?.user?.id || session.user.isGuest || !session.sessionId) return;
  try {
    await db.init();
    await db.userSessions.recordLogin({
      sessionId: session.sessionId,
      userId: session.user.id,
      userEmail: session.user.email,
      userName: session.user.name,
      loginAt: new Date(nowMs).toISOString(),
    });
  } catch {
    // Non-fatal analytics write
  }
}

export async function recordUserHeartbeat(
  session: UserSession,
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<void> {
  if (!session?.user?.id || session.user.isGuest || !session.sessionId) return;
  try {
    await db.init();
    const fallbackLoginAt = Number.isFinite(session.issuedAt)
      ? new Date(session.issuedAt).toISOString()
      : new Date(nowMs).toISOString();
    await db.userSessions.touchActivity({
      sessionId: session.sessionId,
      userId: session.user.id,
      userEmail: session.user.email,
      userName: session.user.name,
      fallbackLoginAt,
      activeAt: new Date(nowMs).toISOString(),
    });
  } catch {
    // Non-fatal analytics write
  }
}

export async function recordUserLogoutActivity(
  session: UserSession | null | undefined,
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<void> {
  if (!session?.sessionId) return;
  try {
    await db.init();
    await db.userSessions.recordLogout(session.sessionId, new Date(nowMs).toISOString());
  } catch {
    // Non-fatal analytics write
  }
}

export async function recordAppVisit(
  params: {
    visitorKey: string;
    path: string;
    userId?: string;
    nowMs?: number;
  },
  db: GocaraDatabase = getDatabase(),
): Promise<{ recorded: boolean }> {
  const path = normalizeTrackedPath(params.path);
  if (!isTrackablePublicAppPath(path)) {
    return { recorded: false };
  }

  const nowMs = params.nowMs ?? Date.now();
  const visitorKey = params.visitorKey.trim().slice(0, 128);
  if (!visitorKey) {
    return { recorded: false };
  }

  await db.init();
  await db.appVisits.recordVisit({
    id: generateTrackingId("visit"),
    visitorKey,
    path,
    userId: params.userId,
    seenAt: new Date(nowMs).toISOString(),
    bucketKey: createVisitBucketKey(visitorKey, nowMs),
  });
  return { recorded: true };
}
