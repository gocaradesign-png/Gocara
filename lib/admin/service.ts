import { ADMIN_ACTIVE_WINDOW_MS } from "../analytics/tracking.ts";
import { AdminUnauthorizedError, isAdminSession } from "../auth/admin.ts";
import type { UserSession } from "../auth/types.ts";
import { getDatabase, type GocaraDatabase } from "../db/database.ts";
import { resolvePostgresConnectionString } from "../db/postgres-storage.ts";
import { DEMO_USER_ID } from "../db/seed.ts";
import type {
  AuditInputSource,
  AuditRecord,
  BetaFeedbackRecord,
  BetaFeedbackStatus,
  BetaFeedbackType,
  DesignInputRecord,
  ProjectRecord,
  UserRecord,
  UserSessionActivityRecord,
} from "../db/schema.ts";
import type { AuditStatus, ProjectStatus, ProjectType } from "../domain/index.ts";
import {
  buildUserActivityCsv,
  type AdminDashboardSnapshot,
  type AdminInputLabel,
  type AdminInputSplitBucket,
  type AdminInputTypeSplit,
  type AdminOverviewResponse,
  type AdminPeriod,
  type AdminUserActivityRow,
} from "./csv.ts";

export {
  buildUserActivityCsv,
  type AdminDashboardSnapshot,
  type AdminInputLabel,
  type AdminInputSplitBucket,
  type AdminInputTypeSplit,
  type AdminOverviewResponse,
  type AdminPeriod,
  type AdminUserActivityRow,
};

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

const DEMO_PROJECT_ID = "northstar";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

function parseTimestamp(value?: string): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolvePersistenceMode(): "memory" | "postgres" | "vercel-tmp" | "local-json" {
  if (process.env.GOCARA_DB_MEMORY === "true") return "memory";
  if (resolvePostgresConnectionString()) return "postgres";
  if (process.env.VERCEL === "1") return "vercel-tmp";
  return "local-json";
}

function isRealUser(user: UserRecord): boolean {
  return !user.isGuest && user.id !== DEMO_USER_ID;
}

function isRealAudit(audit: AuditRecord): boolean {
  return audit.projectId !== DEMO_PROJECT_ID && audit.userId !== DEMO_USER_ID;
}

function isRealDesignInput(input: DesignInputRecord): boolean {
  return input.projectId !== DEMO_PROJECT_ID;
}

function mapSourceToLabel(
  source?: AuditInputSource | string,
  kind?: DesignInputRecord["kind"],
): AdminInputLabel | null {
  if (source === "website-capture" || kind === "website") return "Website URL";
  if (source === "figma-capture" || kind === "figma") return "Figma";
  if (source === "uploaded-screenshot" || kind === "screenshot") return "Image Upload";
  return null;
}

function resolveAuditInputLabel(
  audit: AuditRecord,
  inputsById: Map<string, DesignInputRecord>,
): AdminInputLabel | null {
  if (audit.inputSource) {
    const mapped = mapSourceToLabel(audit.inputSource);
    if (mapped) return mapped;
  }
  for (const inputId of audit.inputIds ?? []) {
    const input = inputsById.get(inputId);
    if (input) {
      const mapped = mapSourceToLabel(input.source, input.kind);
      if (mapped) return mapped;
    }
  }
  return null;
}

function computeAuditsRunByPeriod(audits: AuditRecord[], nowMs: number): Record<AdminPeriod, number> {
  const startOfUtcDay = new Date(nowMs);
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const todayStartMs = startOfUtcDay.getTime();
  const weekCutoffMs = nowMs - WEEK_MS;
  const monthCutoffMs = nowMs - MONTH_MS;

  let today = 0;
  let week = 0;
  let month = 0;

  for (const audit of audits) {
    const ts = parseTimestamp(audit.createdAt);
    if (ts <= 0 || ts > nowMs) continue;
    if (ts >= todayStartMs) today += 1;
    if (ts >= weekCutoffMs) week += 1;
    if (ts >= monthCutoffMs) month += 1;
  }

  return {
    today,
    week,
    month,
    all: audits.length,
  };
}

function computeInputTypeSplit(
  audits: AuditRecord[],
  designInputs: DesignInputRecord[],
): AdminInputTypeSplit {
  const inputsById = new Map(designInputs.map((i) => [i.id, i]));
  let websiteCount = 0;
  let figmaCount = 0;
  let imageCount = 0;

  // Count from persisted audits first; include standalone designInputs not referenced by any audit
  const referencedInputIds = new Set<string>();
  for (const audit of audits) {
    for (const id of audit.inputIds ?? []) referencedInputIds.add(id);
    const label = resolveAuditInputLabel(audit, inputsById);
    if (label === "Website URL") websiteCount += 1;
    else if (label === "Figma") figmaCount += 1;
    else if (label === "Image Upload") imageCount += 1;
  }

  for (const input of designInputs) {
    if (referencedInputIds.has(input.id)) continue;
    const label = mapSourceToLabel(input.source, input.kind);
    if (label === "Website URL") websiteCount += 1;
    else if (label === "Figma") figmaCount += 1;
    else if (label === "Image Upload") imageCount += 1;
  }

  const total = websiteCount + figmaCount + imageCount;
  const pct = (count: number) => (total === 0 ? 0 : Math.round((count / total) * 100));

  return {
    total,
    websiteUrl: { label: "Website URL", count: websiteCount, percentage: pct(websiteCount) },
    figma: { label: "Figma", count: figmaCount, percentage: pct(figmaCount) },
    imageUpload: { label: "Image Upload", count: imageCount, percentage: pct(imageCount) },
  };
}

function isSessionOnline(session: UserSessionActivityRecord, nowMs: number): boolean {
  if (session.logoutAt) return false;
  const lastActiveMs = parseTimestamp(session.lastActiveAt);
  if (lastActiveMs <= 0) return false;
  return nowMs - lastActiveMs <= ADMIN_ACTIVE_WINDOW_MS;
}

function buildUserActivityRows(params: {
  users: UserRecord[];
  projects: ProjectRecord[];
  audits: AuditRecord[];
  designInputs: DesignInputRecord[];
  userSessions: UserSessionActivityRecord[];
  nowMs: number;
}): AdminUserActivityRow[] {
  const { users, projects, audits, designInputs, userSessions, nowMs } = params;
  const realUsers = users.filter(isRealUser);
  const projectOwnerById = new Map<string, string>();
  for (const project of projects) {
    if (project.ownerId) {
      projectOwnerById.set(project.id, project.ownerId);
    }
  }
  const inputsById = new Map(designInputs.map((i) => [i.id, i]));

  const sessionsByUserId = new Map<string, UserSessionActivityRecord[]>();
  for (const sess of userSessions) {
    if (!sess.userId || sess.userId === DEMO_USER_ID) continue;
    const list = sessionsByUserId.get(sess.userId) ?? [];
    list.push(sess);
    sessionsByUserId.set(sess.userId, list);
  }

  const auditsByUserId = new Map<string, AuditRecord[]>();
  for (const audit of audits.filter(isRealAudit)) {
    const ownerId = audit.userId || projectOwnerById.get(audit.projectId);
    if (!ownerId || ownerId === DEMO_USER_ID) continue;
    const list = auditsByUserId.get(ownerId) ?? [];
    list.push(audit);
    auditsByUserId.set(ownerId, list);
  }

  const rows: AdminUserActivityRow[] = realUsers.map((user) => {
    const userSessionList = [...(sessionsByUserId.get(user.id) ?? [])].sort(
      (a, b) => parseTimestamp(b.lastActiveAt) - parseTimestamp(a.lastActiveAt),
    );
    const activeSession = userSessionList.find((s) => isSessionOnline(s, nowMs));
    const latestSession = activeSession ?? userSessionList[0];

    const status: "online" | "offline" = activeSession ? "online" : "offline";
    const loginTime = latestSession?.loginAt ?? null;
    const lastActiveOrLogoutTime =
      status === "online"
        ? null
        : (latestSession?.logoutAt ?? latestSession?.lastActiveAt ?? null);

    const userAudits = [...(auditsByUserId.get(user.id) ?? [])].sort(
      (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
    );

    const inputOrder: AdminInputLabel[] = [];
    for (const audit of userAudits) {
      const label = resolveAuditInputLabel(audit, inputsById);
      if (label && !inputOrder.includes(label)) {
        inputOrder.push(label);
      }
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      status,
      loginTime,
      lastActiveOrLogoutTime,
      auditsRun: userAudits.length,
      inputsUsed: inputOrder,
      createdAt: user.createdAt,
    };
  });

  // Sort online users first, then by most recent activity / login / signup
  return rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === "online" ? -1 : 1;
    const aTime = Math.max(
      parseTimestamp(a.lastActiveOrLogoutTime ?? undefined),
      parseTimestamp(a.loginTime ?? undefined),
      parseTimestamp(a.createdAt),
    );
    const bTime = Math.max(
      parseTimestamp(b.lastActiveOrLogoutTime ?? undefined),
      parseTimestamp(b.loginTime ?? undefined),
      parseTimestamp(b.createdAt),
    );
    return bTime - aTime;
  });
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

async function loadRepositoryCollections(db: GocaraDatabase = getDatabase()) {
  await db.init();
  const [users, projects, audits, designInputs, userSessions, appVisits] = await Promise.all([
    db.users.list(),
    db.projects.list(),
    db.audits.list(),
    db.designInputs.list(),
    db.userSessions.list(),
    db.appVisits.list(),
  ]);
  return { users, projects, audits, designInputs, userSessions, appVisits };
}

export async function getAdminOverview(
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<AdminOverviewResponse> {
  const { users, audits, designInputs, userSessions, appVisits } =
    await loadRepositoryCollections(db);

  const realUsers = users.filter(isRealUser);
  const realUserIds = new Set(realUsers.map((u) => u.id));
  const realAudits = audits.filter(isRealAudit);
  const realInputs = designInputs.filter(isRealDesignInput);

  const onlineUserIds = new Set<string>();
  for (const sess of userSessions) {
    if (realUserIds.has(sess.userId) && isSessionOnline(sess, nowMs)) {
      onlineUserIds.add(sess.userId);
    }
  }

  return {
    auditsRun: computeAuditsRunByPeriod(realAudits, nowMs),
    totalVisits: appVisits.length,
    activeNow: onlineUserIds.size,
    totalSignups: realUsers.length,
    inputTypeSplit: computeInputTypeSplit(realAudits, realInputs),
    activeWindowMinutes: Math.round(ADMIN_ACTIVE_WINDOW_MS / 60_000),
    persistenceMode: resolvePersistenceMode(),
    generatedAt: new Date(nowMs).toISOString(),
  };
}

export async function getAdminUserActivity(
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<{ total: number; users: AdminUserActivityRow[] }> {
  const { users, projects, audits, designInputs, userSessions } =
    await loadRepositoryCollections(db);
  const rows = buildUserActivityRows({
    users,
    projects,
    audits,
    designInputs,
    userSessions,
    nowMs,
  });
  return {
    total: rows.length,
    users: rows,
  };
}

export async function getAdminUsers(
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<{
  total: number;
  users: AdminUserSummary[];
  activity: AdminUserActivityRow[];
}> {
  const { users, projects, audits, designInputs, userSessions } =
    await loadRepositoryCollections(db);
  const realUsers = users
    .filter(isRealUser)
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map(toSafeAdminUser);
  const activity = buildUserActivityRows({
    users,
    projects,
    audits,
    designInputs,
    userSessions,
    nowMs,
  });

  return {
    total: realUsers.length,
    users: realUsers,
    activity,
  };
}

async function listFilteredAdminSubmissions(
  db: GocaraDatabase,
  includeSuggestions: boolean,
): Promise<AdminFeedbackSummary[]> {
  await db.init();
  const [users, submissions] = await Promise.all([db.users.list(), db.beta.listFeedback()]);
  const usersById = new Map(users.map((user) => [user.id, user]));
  return submissions
    .filter((item) =>
      includeSuggestions ? item.type === "feature-request" : item.type !== "feature-request",
    )
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map((item) => toSafeAdminFeedback(item, usersById));
}

export async function getAdminFeedback(
  db: GocaraDatabase = getDatabase(),
): Promise<{ total: number; feedback: AdminFeedbackSummary[] }> {
  const feedback = await listFilteredAdminSubmissions(db, false);
  return {
    total: feedback.length,
    feedback,
  };
}

export async function getAdminSuggestions(
  db: GocaraDatabase = getDatabase(),
): Promise<{ total: number; suggestions: AdminFeedbackSummary[] }> {
  const suggestions = await listFilteredAdminSubmissions(db, true);
  return {
    total: suggestions.length,
    suggestions,
  };
}

export async function getAdminActivity(
  db: GocaraDatabase = getDatabase(),
  limit: number = 15,
): Promise<{ total: number; activity: AdminActivityItem[] }> {
  await db.init();
  const [users, submissions] = await Promise.all([db.users.list(), db.beta.listFeedback()]);
  const realUsers = users.filter(isRealUser);
  const usersById = new Map(users.map((user) => [user.id, user]));

  const userEvents: AdminActivityItem[] = realUsers.map((user) => ({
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
    const isSuggestion = item.type === "feature-request";
    return {
      id: `act-sub-${item.id}`,
      kind: isSuggestion ? "suggestion" : "feedback",
      title: isSuggestion ? "New suggestion submitted" : "Feedback submitted",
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
  await db.init();
  const [users, projectsRaw] = await Promise.all([db.users.list(), db.projects.list()]);
  const usersById = new Map(users.map((user) => [user.id, user]));
  const projects = [...projectsRaw]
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
  await db.init();
  const [projects, auditsRaw] = await Promise.all([db.projects.list(), db.audits.list()]);
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const audits = [...auditsRaw]
    .filter(isRealAudit)
    .sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt))
    .map((audit) => toSafeAdminAudit(audit, projectsById));

  return {
    total: audits.length,
    audits,
  };
}

export async function getAdminDashboardSnapshot(
  db: GocaraDatabase = getDatabase(),
  nowMs: number = Date.now(),
): Promise<AdminDashboardSnapshot> {
  const [overview, activityResult] = await Promise.all([
    getAdminOverview(db, nowMs),
    getAdminUserActivity(db, nowMs),
  ]);

  return {
    overview,
    userActivity: activityResult.users,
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

  const snapshot = await getAdminDashboardSnapshot(options.db, options.nowMs);
  return {
    status: "authorized",
    session,
    snapshot,
  };
}
