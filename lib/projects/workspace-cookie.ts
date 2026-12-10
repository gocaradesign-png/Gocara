import { getSessionSecret, signHmacPayload, verifyHmacPayload } from "../auth/crypto.ts";
import type { Project, ProjectStatus, ProjectTone, ProjectType } from "../domain/index.ts";

export const WORKSPACE_PROJECTS_COOKIE = "gocara_workspace_projects";
export const WORKSPACE_PROJECTS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const WORKSPACE_PROJECTS_TTL_SECONDS = Math.floor(WORKSPACE_PROJECTS_TTL_MS / 1000);

const MAX_COOKIE_PROJECTS = 8;
const MAX_COOKIE_SERIALIZED_LENGTH = 3600;
const VALID_PROJECT_TYPES = new Set<ProjectType>(["WEBSITE", "MOBILE APP"]);
const VALID_PROJECT_STATUSES = new Set<ProjectStatus>(["In progress", "Draft", "Archived"]);
const VALID_PROJECT_TONES = new Set<ProjectTone>(["lilac", "peach", "mint"]);

export function getWorkspaceProjectsCookieOptions() {
  return {
    name: WORKSPACE_PROJECTS_COOKIE,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: WORKSPACE_PROJECTS_TTL_SECONDS,
  };
}

export function extractCookieFromHeader(
  cookieHeader: string | null | undefined,
  cookieName: string,
): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${cookieName}=`)) {
      const raw = trimmed.slice(cookieName.length + 1);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return undefined;
}

function normalizeCookieProject(candidate: unknown): Project | null {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }
  const obj = candidate as Record<string, unknown>;
  if (typeof obj.id !== "string" || !obj.id.trim() || typeof obj.name !== "string" || !obj.name.trim()) {
    return null;
  }

  const type = VALID_PROJECT_TYPES.has(obj.type as ProjectType)
    ? (obj.type as ProjectType)
    : "WEBSITE";
  const status = VALID_PROJECT_STATUSES.has(obj.status as ProjectStatus)
    ? (obj.status as ProjectStatus)
    : "Draft";
  const tone = VALID_PROJECT_TONES.has(obj.tone as ProjectTone)
    ? (obj.tone as ProjectTone)
    : "mint";
  const name = obj.name.trim().slice(0, 120);
  const initial =
    typeof obj.initial === "string" && obj.initial.trim()
      ? obj.initial.trim().slice(0, 2)
      : name[0]?.toUpperCase() || "P";

  return {
    id: obj.id.trim().slice(0, 120),
    name,
    initial,
    type,
    status,
    updated: typeof obj.updated === "string" && obj.updated.trim() ? obj.updated.slice(0, 64) : "Updated recently",
    tone,
    ...(typeof obj.description === "string" && obj.description.trim()
      ? { description: obj.description.trim().slice(0, 180) }
      : {}),
    ...(typeof obj.ownerId === "string" && obj.ownerId.trim()
      ? { ownerId: obj.ownerId.trim().slice(0, 120) }
      : {}),
    ...(typeof obj.createdAt === "string" && obj.createdAt.trim()
      ? { createdAt: obj.createdAt.trim().slice(0, 40) }
      : {}),
    ...(typeof obj.updatedAt === "string" && obj.updatedAt.trim()
      ? { updatedAt: obj.updatedAt.trim().slice(0, 40) }
      : {}),
    ...(Array.isArray(obj.tags)
      ? {
          tags: obj.tags
            .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
            .slice(0, 4),
        }
      : {}),
  };
}

/**
 * Decode and cryptographically verify workspace project summaries carried across serverless routes.
 */
export async function readWorkspaceProjectsFromCookieValue(
  cookieValue: string | undefined,
  secret: string = getSessionSecret(),
): Promise<Project[]> {
  if (!cookieValue) return [];
  const payload = await verifyHmacPayload(cookieValue, secret);
  if (!payload || payload.kind !== "workspace-projects" || !Array.isArray(payload.projects)) {
    return [];
  }

  const normalized: Project[] = [];
  for (const item of payload.projects) {
    const project = normalizeCookieProject(item);
    if (project) {
      normalized.push(project);
    }
  }
  return normalized;
}

export async function readWorkspaceProjectsFromCookieHeader(
  cookieHeader: string | null | undefined,
  secret: string = getSessionSecret(),
): Promise<Project[]> {
  const cookieValue = extractCookieFromHeader(cookieHeader, WORKSPACE_PROJECTS_COOKIE);
  return readWorkspaceProjectsFromCookieValue(cookieValue, secret);
}

/**
 * Sign compact project metadata into an HttpOnly cookie bounded safely under browser 4KB limits.
 */
export async function serializeWorkspaceProjectsCookie(
  projects: Project[],
  secret: string = getSessionSecret(),
): Promise<string> {
  const compactList: Project[] = [];
  const seen = new Set<string>();
  for (const item of projects) {
    const normalized = normalizeCookieProject(item);
    if (!normalized || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    compactList.push(normalized);
    if (compactList.length >= MAX_COOKIE_PROJECTS) break;
  }

  const now = Date.now();
  const expiresAt = now + WORKSPACE_PROJECTS_TTL_MS;

  for (let count = compactList.length; count >= 1; count -= 1) {
    const token = await signHmacPayload(
      {
        kind: "workspace-projects",
        projects: compactList.slice(0, count),
        iat: now,
        exp: expiresAt,
      },
      secret,
    );
    if (token.length <= MAX_COOKIE_SERIALIZED_LENGTH || count === 1) {
      return token;
    }
  }

  return signHmacPayload(
    {
      kind: "workspace-projects",
      projects: [],
      iat: now,
      exp: expiresAt,
    },
    secret,
  );
}

export function upsertProjectInCookieList(existing: Project[], project: Project): Project[] {
  const normalized = normalizeCookieProject(project);
  if (!normalized) return existing;
  return [normalized, ...existing.filter((item) => item.id !== normalized.id)].slice(0, MAX_COOKIE_PROJECTS);
}

export function removeProjectFromCookieList(existing: Project[], projectId: string): Project[] {
  return existing.filter((item) => item.id !== projectId);
}

/**
 * Enforce project ownership for user-owned workspaces while keeping demo/sample projects open.
 */
export function isProjectAccessibleToUser(project: Project, viewerUserId?: string): boolean {
  if (!project.ownerId || project.ownerId === "user-demo-northstar") {
    return true;
  }
  return Boolean(viewerUserId && viewerUserId === project.ownerId);
}

export function findAccessibleCookieProject(
  projects: Project[],
  projectId: string,
  viewerUserId?: string,
): Project | null {
  const match = projects.find((p) => p.id === projectId);
  if (!match) return null;
  return isProjectAccessibleToUser(match, viewerUserId) ? match : null;
}
