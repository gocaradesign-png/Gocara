import { AdminUnauthorizedError, isAdminSession } from "../auth/admin.ts";
import type { UserSession } from "../auth/types.ts";
import { getDatabase, type GocaraDatabase } from "../db/database.ts";
import type { AuditRecord, ProjectRecord, UserRecord } from "../db/schema.ts";
import type { AuditStatus, ProjectStatus, ProjectType } from "../domain/index.ts";

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface AdminProjectSummary {
  id: string;
  name: string;
  type: ProjectType;
  status: ProjectStatus;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuditSummary {
  id: string;
  projectId: string;
  projectName: string | null;
  status: AuditStatus;
  scoreOverall: number | null;
  uiScore: number | null;
  uxScore: number | null;
  issueCount: number;
  provider: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AdminOverviewResponse {
  totals: {
    users: number;
    projects: number;
    audits: number;
    certificates: number;
  };
  visitorAnalytics: {
    tracked: false;
    statusLabel: "Not tracked yet";
    description: string;
  };
  persistenceMode: "memory" | "vercel-tmp" | "local-json";
  generatedAt: string;
}

export interface AdminDashboardSnapshot {
  overview: AdminOverviewResponse;
  recentUsers: AdminUserSummary[];
  recentProjects: AdminProjectSummary[];
  recentAudits: AdminAuditSummary[];
}

const DEFAULT_RECENT_LIMIT = 10;

function parseTimestamp(value?: string): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolvePersistenceMode(): "memory" | "vercel-tmp" | "local-json" {
  if (process.env.GOCARA_DB_MEMORY === "true") return "memory";
  if (process.env.VERCEL === "1") return "vercel-tmp";
  return "local-json";
}

/**
 * Project a UserRecord down to non-sensitive administrative fields only.
 * Never returns passwordHash, tokens, secrets, or internal auth claims.
 */
export function toSafeAdminUser(user: UserRecord): AdminUserSummary {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}

function toSafeAdminProject(
  project: ProjectRecord,
  usersById: Map<string, UserRecord>,
): AdminProjectSummary {
  const owner = project.ownerId ? usersById.get(project.ownerId) : undefined;
  return {
    id: project.id,
    name: project.name,
    type: project.type,
    status: project.status,
    ownerId: project.ownerId ?? null,
    ownerName: owner ? owner.name : null,
    ownerEmail: owner ? owner.email : null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function toSafeAdminAudit(
  audit: AuditRecord,
  projectsById: Map<string, ProjectRecord>,
): AdminAuditSummary {
  const project = projectsById.get(audit.projectId);
  return {
    id: audit.id,
    projectId: audit.projectId,
    projectName: project ? project.name : null,
    status: audit.status,
    scoreOverall: typeof audit.score?.overall === "number" ? audit.score.overall : null,
    uiScore:
      typeof audit.score?.dualAxis?.uiScore === "number" ? audit.score.dualAxis.uiScore : null,
    uxScore:
      typeof audit.score?.dualAxis?.uxScore === "number" ? audit.score.dualAxis.uxScore : null,
    issueCount: Array.isArray(audit.issueIds) ? audit.issueIds.length : 0,
    provider: audit.provider ?? null,
    createdAt: audit.createdAt,
    completedAt: audit.completedAt ?? null,
  };
}

async function readInitializedDatabase(db: GocaraDatabase = getDatabase()) {
  await db.init();
  return db.adapter.read();
}

export async function getAdminOverview(
  db: GocaraDatabase = getDatabase(),
): Promise<AdminOverviewResponse> {
  const data = await readInitializedDatabase(db);
  return {
    totals: {
      users: data.users.length,
      projects: data.projects.length,
      audits: data.audits.length,
      certificates: Array.isArray(data.certificates) ? data.certificates.length : 0,
    },
    visitorAnalytics: {
      tracked: false,
      statusLabel: "Not tracked yet",
      description: "Persistent visitor analytics are not configured yet.",
    },
    persistenceMode: resolvePersistenceMode(),
    generatedAt: new Date().toISOString(),
  };
}

export async function getAdminUsers(
  db: GocaraDatabase = getDatabase(),
): Promise<{ total: number; users: AdminUserSummary[] }> {
  const data = await readInitializedDatabase(db);
  const users = [...data.users]
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map(toSafeAdminUser);

  return {
    total: users.length,
    users,
  };
}

export async function getAdminProjects(
  db: GocaraDatabase = getDatabase(),
): Promise<{ total: number; projects: AdminProjectSummary[] }> {
  const data = await readInitializedDatabase(db);
  const usersById = new Map(data.users.map((user) => [user.id, user]));
  const projects = [...data.projects]
    .sort(
      (a, b) =>
        parseTimestamp(b.updatedAt || b.createdAt) - parseTimestamp(a.updatedAt || a.createdAt),
    )
    .map((project) => toSafeAdminProject(project, usersById));

  return {
    total: projects.length,
    projects,
  };
}

export async function getAdminAudits(
  db: GocaraDatabase = getDatabase(),
): Promise<{ total: number; audits: AdminAuditSummary[] }> {
  const data = await readInitializedDatabase(db);
  const projectsById = new Map(data.projects.map((project) => [project.id, project]));
  const audits = [...data.audits]
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map((audit) => toSafeAdminAudit(audit, projectsById));

  return {
    total: audits.length,
    audits,
  };
}

export async function getAdminDashboardSnapshot(
  db: GocaraDatabase = getDatabase(),
  limit: number = DEFAULT_RECENT_LIMIT,
): Promise<AdminDashboardSnapshot> {
  const [overview, usersResult, projectsResult, auditsResult] = await Promise.all([
    getAdminOverview(db),
    getAdminUsers(db),
    getAdminProjects(db),
    getAdminAudits(db),
  ]);

  return {
    overview,
    recentUsers: usersResult.users.slice(0, limit),
    recentProjects: projectsResult.projects.slice(0, limit),
    recentAudits: auditsResult.audits.slice(0, limit),
  };
}

export type AdminPageLoadResult =
  | { status: "authorized"; session: UserSession; snapshot: AdminDashboardSnapshot }
  | { status: "unauthenticated" }
  | { status: "forbidden" };

/**
 * Server-side loader for `/admin`: authorizes the session before querying any data.
 */
export async function loadProtectedAdminDashboard(options: {
  getSessionFn: () => Promise<UserSession | null>;
  db?: GocaraDatabase;
  configuredAdminSub?: string;
}): Promise<AdminPageLoadResult> {
  let session: UserSession | null;
  try {
    session = await options.getSessionFn();
  } catch (err) {
    if (err instanceof AdminUnauthorizedError) {
      return { status: "unauthenticated" };
    }
    return { status: "forbidden" };
  }

  if (!session || !session.user || session.user.isGuest) {
    return { status: "unauthenticated" };
  }

  if (!isAdminSession(session, options.configuredAdminSub)) {
    return { status: "forbidden" };
  }

  const snapshot = await getAdminDashboardSnapshot(options.db);
  return {
    status: "authorized",
    session,
    snapshot,
  };
}
