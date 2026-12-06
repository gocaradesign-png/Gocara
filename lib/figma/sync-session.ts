import type { FigmaBridgeMutationManifest } from "./bridge-mutation-builder.ts";
import { getFigmaDeepLink, getFigmaWebLink } from "./bridge-mutation-builder.ts";

export interface FigmaSyncSession {
  code: string;
  projectId?: string;
  fileKey?: string;
  rootNodeId?: string;
  manifest: FigmaBridgeMutationManifest;
  deepLinkUrl: string | null;
  webUrl: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface CreateSyncSessionOptions {
  projectId?: string;
  fileKey?: string;
  rootNodeId?: string;
  ttlMinutes?: number;
}

const DEFAULT_TTL_MINUTES = 30;
// Unambiguous character set: excludes 0, O, 1, I
const SYNC_CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateSecureSyncCode(): string {
  let result = "";
  for (let i = 0; i < 6; i++) {
    const randomIndex = Math.floor(Math.random() * SYNC_CODE_CHARS.length);
    result += SYNC_CODE_CHARS[randomIndex];
  }
  return result;
}

// In-memory registry of active sync sessions
const activeSyncSessions = new Map<string, FigmaSyncSession>();

/**
 * Clears expired sync sessions.
 */
export function purgeExpiredSessions(): void {
  const now = Date.now();
  for (const [code, session] of activeSyncSessions.entries()) {
    if (Date.parse(session.expiresAt) <= now) {
      activeSyncSessions.delete(code);
    }
  }
}

/**
 * Creates and registers a new 6-character sync session for the Figma Bridge Plugin.
 */
export function createFigmaSyncSession(
  manifest: FigmaBridgeMutationManifest,
  options: CreateSyncSessionOptions = {},
): FigmaSyncSession {
  purgeExpiredSessions();

  let code: string;
  let attempts = 0;
  do {
    code = generateSecureSyncCode();
    attempts++;
    if (attempts > 100) {
      throw new Error("Unable to generate unique sync code. Please try again.");
    }
  } while (activeSyncSessions.has(code));

  const ttlMinutes = options.ttlMinutes ?? DEFAULT_TTL_MINUTES;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000).toISOString();

  const fileKey = options.fileKey ?? manifest.fileKey;
  const rootNodeId = options.rootNodeId ?? manifest.rootNodeId;

  const session: FigmaSyncSession = {
    code,
    ...(options.projectId ? { projectId: options.projectId } : {}),
    ...(fileKey ? { fileKey } : {}),
    ...(rootNodeId ? { rootNodeId } : {}),
    manifest,
    deepLinkUrl: getFigmaDeepLink(fileKey, rootNodeId),
    webUrl: getFigmaWebLink(fileKey, rootNodeId),
    createdAt: now.toISOString(),
    expiresAt,
  };

  activeSyncSessions.set(code, session);
  return session;
}

/**
 * Retrieves an active sync session by its 6-character code.
 */
export function getFigmaSyncSession(code: string): FigmaSyncSession | null {
  if (!code || typeof code !== "string") return null;
  const cleanCode = code.trim().toUpperCase();
  const session = activeSyncSessions.get(cleanCode);
  if (!session) return null;

  if (Date.parse(session.expiresAt) <= Date.now()) {
    activeSyncSessions.delete(cleanCode);
    return null;
  }

  return session;
}

/**
 * Explicitly clears all sync sessions (useful for test isolation).
 */
export function clearAllSyncSessions(): void {
  activeSyncSessions.clear();
}
