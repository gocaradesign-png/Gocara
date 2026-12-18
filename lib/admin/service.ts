import { AdminUnauthorizedError, isAdminSession } from "../auth/admin.ts";
import type { UserSession } from "../auth/types.ts";
import { getDatabase, type GocaraDatabase } from "../db/database.ts";
import type {
  AuditRecord,
  BetaFeedbackRecord,
  BetaFeedbackStatus,
  BetaFeedbackType,
  ProjectRecord,
  UserRecord,
} from "../db/schema.ts";
import type { AuditStatus, ProjectStatus, ProjectType } from "../domain/index.ts";

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface AdminFeedbackSummary {
  id: string;
  type: BetaFeedbackType;
  message: string;
  category: string | null;
  rating: number | null;
  route: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  createdAt: string;
  status: BetaFeedbackStatus;
}

export interface AdminActivityItem {
  id: string;
  kind: "user" | "feedback" | "suggestion";
  title: string;
  detail: string;
  actorName: string | null;
  actorEmail: string | null;
  status: string;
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
    totalUsers: number;
    newUsersLast30Days: number;
    feedback: number;
    suggestions: number;
  };
  persistenceMode: "memory" | "vercel-tmp" | "local-json";
  generatedAt: string;
}

export interface AdminDashboardSnapshot {
  overview: AdminOverviewResponse;
  recentUsers: AdminUserSummary[];
  recentFeedback: AdminFeedbackSummary[];
  recentSuggestions: AdminFeedbackSummary[];
  recentActivity: AdminActivityItem[];
}

const DEFAULT_RECENT_LIMIT = 10;
const DEFAULT_ACTIVITY_LIMIT = 15;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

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

function getRegisteredUsers(users: UserRecord[]): UserRecord[] {
  return users.filter((u) => !u.isGuest);
}

function countUsersInLast30Days(users: UserRecord[], nowMs: number = Date.now()): number {
  const cutoffMs = nowMs - THIRTY_DAYS_MS;
  return users.filter((u) => {
    const ts = parseTimestamp(u.createdAt);
    return ts > 0 && ts >= cutoffMs && ts <= nowMs;
  }).length;
}

function isSuggestionRecord(record: BetaFeedbackRecord): boolean {
  return record.type === "feature-request";
}

function formatFeedbackKindTitle(type: BetaFeedbackType): string {
  switch (type) {
    case "bug":
      return "Bug feedback";
    case "ux-problem":
      return "UX feedback";
    case "feature-request":
      return "Suggestion";
    default:
      return "General feedback";
  }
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

function toSafeAdminFeedback(
  record: BetaFeedbackRecord,
  usersById: Map<string, UserRecord>,
): AdminFeedbackSummary {
  const matchedUser = record.userId ? usersById.get(record.userId) : undefined;
  return {
    id: record.id,
    type: record.type,
    message: record.message,
    category: record.category ?? null,
    rating: typeof record.rating === "number" ? record.rating : null,
    route: record.route,
    userId: record.userId ?? null,
    userName: record.userName ?? matchedUser?.name ?? null,
    userEmail: record.userEmail ?? matchedUser?.email ?? null,
    createdAt: record.createdAt,
    status: record.status,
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
  nowMs: number = Date.now(),
): Promise<AdminOverviewResponse> {
  const data = await readInitializedDatabase(db);
  const registeredUsers = getRegisteredUsers(data.users);
  const submissions = Array.isArray(data.betaFeedbacks) ? data.betaFeedbacks : [];
  const suggestionsCount = submissions.filter(isSuggestionRecord).length;
  const feedbackCount = submissions.length - suggestionsCount;

  return {
    totals: {
      totalUsers: registeredUsers.length,
      newUsersLast30Days: countUsersInLast30Days(registeredUsers, nowMs),
      feedback: feedbackCount,
      suggestions: suggestionsCount,
    },
    persistenceMode: resolvePersistenceMode(),
    generatedAt: new Date(nowMs).toISOString(),
  };
}

export async function getAdminUsers(
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<{ total: number; newUsersLast30Days: number; users: AdminUserSummary[] }> {
  const data = await readInitializedDatabase(db);
  const registeredUsers = getRegisteredUsers(data.users);
  const users = [...registeredUsers]
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map(toSafeAdminUser);

  return {
    total: users.length,
    newUsersLast30Days: countUsersInLast30Days(registeredUsers, nowMs),
    users,
  };
}

export async function getAdminFeedback(
  db: GocaraDatabase = getDatabase(),
): Promise<{ total: number; feedback: AdminFeedbackSummary[] }> {
  const data = await readInitializedDatabase(db);
  const usersById = new Map(data.users.map((user) => [user.id, user]));
  const submissions = Array.isArray(data.betaFeedbacks) ? data.betaFeedbacks : [];
  const feedback = submissions
    .filter((item) => !isSuggestionRecord(item))
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map((item) => toSafeAdminFeedback(item, usersById));

  return {
    total: feedback.length,
    feedback,
  };
}

export async function getAdminSuggestions(
  db: GocaraDatabase = getDatabase(),
): Promise<{ total: number; suggestions: AdminFeedbackSummary[] }> {
  const data = await readInitializedDatabase(db);
  const usersById = new Map(data.users.map((user) => [user.id, user]));
  const submissions = Array.isArray(data.betaFeedbacks) ? data.betaFeedbacks : [];
  const suggestions = submissions
    .filter(isSuggestionRecord)
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map((item) => toSafeAdminFeedback(item, usersById));

  return {
    total: suggestions.length,
    suggestions,
  };
}

export async function getAdminActivity(
  db: GocaraDatabase = getDatabase(),
  limit: number = DEFAULT_ACTIVITY_LIMIT,
): Promise<{ total: number; activity: AdminActivityItem[] }> {
  const data = await readInitializedDatabase(db);
  const registeredUsers = getRegisteredUsers(data.users);
  const usersById = new Map(data.users.map((user) => [user.id, user]));
  const submissions = Array.isArray(data.betaFeedbacks) ? data.betaFeedbacks : [];

  const userEvents: AdminActivityItem[] = registeredUsers.map((user) => ({
    id: `act-user-${user.id}`,
    kind: "user",
    title: "New user registered",
    detail: user.name || user.email,
    actorName: user.name,
    actorEmail: user.email,
    status: "registered",
    createdAt: user.createdAt,
  }));

  const submissionEvents: AdminActivityItem[] = submissions.map((item) => {
    const safe = toSafeAdminFeedback(item, usersById);
    const isSuggestion = isSuggestionRecord(item);
    return {
      id: `act-sub-${item.id}`,
      kind: isSuggestion ? "suggestion" : "feedback",
      title: isSuggestion ? "New suggestion submitted" : `${formatFeedbackKindTitle(item.type)} submitted`,
      detail: safe.message,
      actorName: safe.userName,
      actorEmail: safe.userEmail,
      status: safe.status,
      createdAt: safe.createdAt,
    };
  });

  const combined = [...userEvents, ...submissionEvents].sort(
    (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
  );

  return {
    total: combined.length,
    activity: combined.slice(0, limit),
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
  nowMs: number = Date.now(),
): Promise<AdminDashboardSnapshot> {
  const [overview, usersResult, feedbackResult, suggestionsResult, activityResult] =
    await Promise.all([
      getAdminOverview(db, nowMs),
      getAdminUsers(db, nowMs),
      getAdminFeedback(db),
      getAdminSuggestions(db),
      getAdminActivity(db, DEFAULT_ACTIVITY_LIMIT),
    ]);

  return {
    overview,
    recentUsers: usersResult.users.slice(0, limit),
    recentFeedback: feedbackResult.feedback.slice(0, limit),
    recentSuggestions: suggestionsResult.suggestions.slice(0, limit),
    recentActivity: activityResult.activity,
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
  nowMs?: number;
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

  const snapshot = await getAdminDashboardSnapshot(options.db, DEFAULT_RECENT_LIMIT, options.nowMs);
  return {
    status: "authorized",
    session,
    snapshot,
  };
}
