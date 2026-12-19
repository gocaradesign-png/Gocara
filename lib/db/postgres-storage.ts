import { neon, type NeonQueryInTransaction } from "@neondatabase/serverless";
import type { StorageAdapter } from "./interfaces.ts";
import { INITIAL_DATABASE_SCHEMA, type DatabaseSchema } from "./schema.ts";
import { seedDemoData } from "./seed.ts";

export interface PostgresQueryTransaction {
  query<R extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): PostgresQueuedQuery<R>;
}

export type PostgresQueuedQuery<R extends Record<string, unknown> = Record<string, unknown>> =
  | NeonQueryInTransaction
  | { text: string; params: unknown[]; __rowType?: R };

export interface PostgresQueryExecutor {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<T[]>;
  transaction<T extends Record<string, unknown> = Record<string, unknown>>(
    buildQueries: (tx: PostgresQueryTransaction) => PostgresQueuedQuery<T>[],
  ): Promise<T[][]>;
}

export const POSTGRES_SCHEMA_MIGRATION_VERSION = 1;
export const POSTGRES_SCHEMA_MIGRATION_NAME = "001_initial_gocara_schema";
const SCHEMA_ADVISORY_LOCK_KEY = 74281041;

export function resolvePostgresConnectionString(): string | undefined {
  const raw = process.env.DATABASE_URL?.trim();
  return raw ? raw : undefined;
}

export function sanitizeDatabaseErrorMessage(
  error: unknown,
  fallbackMessage: string = "Database operation failed",
): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? "");
  if (!rawMessage) return fallbackMessage;

  const redacted = rawMessage
    .replaceAll(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "[redacted-db-url]")
    .replaceAll(/https?:\/\/[^\s"'`]*@[^\s"'`]+/gi, "[redacted-url]")
    .replaceAll(/(?:password|secret|token|apikey|api_key)\s*[:=]\s*[^\s,;]+/gi, "[redacted]");

  return redacted.trim() || fallbackMessage;
}

export function wrapSafeDatabaseError(error: unknown, fallbackMessage: string): Error {
  return new Error(sanitizeDatabaseErrorMessage(error, fallbackMessage));
}

export function isPostgresUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  if (code === "23505") return true;
  const msg = error instanceof Error ? error.message : String(error);
  return msg.toLowerCase().includes("duplicate key value violates unique constraint");
}

export function createNeonQueryExecutor(connectionString: string): PostgresQueryExecutor {
  const sql = neon(connectionString);

  return {
    async query<T extends Record<string, unknown> = Record<string, unknown>>(
      text: string,
      params: unknown[] = [],
    ): Promise<T[]> {
      const rows = await sql.query(text, params);
      return rows as T[];
    },

    async transaction<T extends Record<string, unknown> = Record<string, unknown>>(
      buildQueries: (tx: PostgresQueryTransaction) => PostgresQueuedQuery<T>[],
    ): Promise<T[][]> {
      const results = await sql.transaction(
        (txn) =>
          buildQueries({
            query<R extends Record<string, unknown> = Record<string, unknown>>(
              text: string,
              params: unknown[] = [],
            ): PostgresQueuedQuery<R> {
              return txn.query(text, params);
            },
          }) as NeonQueryInTransaction[],
      );
      return results as T[][];
    },
  };
}

export const POSTGRES_BOOTSTRAP_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS _schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_url TEXT,
    created_at TEXT NOT NULL,
    is_guest BOOLEAN NOT NULL DEFAULT FALSE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email))`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    initial TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL,
    updated TEXT NOT NULL,
    tone TEXT NOT NULL,
    description TEXT,
    owner_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    tags JSONB
  )`,
  `CREATE INDEX IF NOT EXISTS idx_projects_owner_id ON projects (owner_id)`,
  `CREATE TABLE IF NOT EXISTS design_inputs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    source TEXT,
    file JSONB,
    website JSONB,
    figma JSONB,
    error_message TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_design_inputs_project_id ON design_inputs (project_id)`,
  `CREATE TABLE IF NOT EXISTS audits (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    input_ids JSONB NOT NULL,
    input_source TEXT,
    user_id TEXT,
    status TEXT NOT NULL,
    score JSONB,
    issue_ids JSONB NOT NULL,
    recommendation_ids JSONB NOT NULL,
    provider TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT,
    error_message TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audits_project_id ON audits (project_id)`,
  `CREATE TABLE IF NOT EXISTS issues (
    id TEXT PRIMARY KEY,
    audit_id TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    problem TEXT NOT NULL,
    why_it_matters TEXT NOT NULL,
    evidence JSONB,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_issues_audit_id ON issues (audit_id)`,
  `CREATE TABLE IF NOT EXISTS versions (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    label TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    created_by TEXT,
    improvement_id TEXT,
    design_input_id TEXT,
    notes TEXT,
    score INTEGER,
    issue_count INTEGER,
    audit_id TEXT,
    validation_id TEXT,
    changes JSONB,
    is_current_version BOOLEAN,
    score_delta INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_versions_project_id ON versions (project_id)`,
  `CREATE TABLE IF NOT EXISTS editor_documents (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    version_id TEXT,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    background_color TEXT NOT NULL,
    elements JSONB NOT NULL,
    source_design_input_id TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_editor_documents_project_id ON editor_documents (project_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_editor_documents_version_id ON editor_documents (version_id) WHERE version_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS certificates (
    certificate_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    project_name TEXT NOT NULL,
    audited_url TEXT NOT NULL,
    issued_at TEXT NOT NULL,
    validated_at TEXT NOT NULL,
    is_validated BOOLEAN NOT NULL,
    baseline_score INTEGER NOT NULL,
    current_score INTEGER NOT NULL,
    ui_score INTEGER,
    ux_score INTEGER,
    baseline_dual_axis JSONB,
    current_dual_axis JSONB,
    resolved_count INTEGER NOT NULL,
    total_issues_count INTEGER NOT NULL,
    resolved_issues JSONB NOT NULL,
    original_design_hash TEXT NOT NULL,
    approved_snapshot_id TEXT NOT NULL,
    approved_revision INTEGER NOT NULL,
    signature TEXT NOT NULL,
    version INTEGER NOT NULL,
    issuer_user_id TEXT,
    is_demo BOOLEAN
  )`,
  `CREATE INDEX IF NOT EXISTS idx_certificates_project_id ON certificates (project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_certificates_snapshot ON certificates (project_id, approved_snapshot_id, approved_revision, original_design_hash)`,
  `CREATE TABLE IF NOT EXISTS beta_feedbacks (
    seq BIGSERIAL,
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    trying_to_do TEXT,
    category TEXT,
    rating INTEGER,
    project_id TEXT,
    user_id TEXT,
    user_email TEXT,
    user_name TEXT,
    route TEXT NOT NULL,
    workflow_step TEXT,
    app_version TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_beta_feedbacks_created_at ON beta_feedbacks (created_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS beta_events (
    seq BIGSERIAL,
    id TEXT PRIMARY KEY,
    event TEXT NOT NULL,
    project_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_beta_events_created_at ON beta_events (created_at DESC, seq DESC)`,
  `CREATE TABLE IF NOT EXISTS user_sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    user_email TEXT,
    user_name TEXT,
    login_at TEXT NOT NULL,
    last_active_at TEXT NOT NULL,
    logout_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS app_visits (
    id TEXT PRIMARY KEY,
    visitor_key TEXT NOT NULL,
    path TEXT NOT NULL,
    user_id TEXT,
    started_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    bucket_key TEXT NOT NULL UNIQUE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_app_visits_last_seen_at ON app_visits (last_seen_at DESC)`,
  `CREATE TABLE IF NOT EXISTS figma_syncs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    version_label TEXT NOT NULL,
    approved_snapshot_id TEXT NOT NULL,
    approved_revision INTEGER NOT NULL,
    approved_design_hash TEXT NOT NULL,
    file_key TEXT NOT NULL,
    node_id TEXT,
    frame_name TEXT,
    sync_code TEXT NOT NULL,
    deep_link_url TEXT,
    web_url TEXT,
    mutation_count INTEGER NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    idempotency_key TEXT NOT NULL,
    synced_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_figma_syncs_project_id ON figma_syncs (project_id, synced_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_figma_syncs_idempotency ON figma_syncs (project_id, idempotency_key)`,
  `CREATE TABLE IF NOT EXISTS code_generations (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    target TEXT NOT NULL,
    approved_snapshot_id TEXT NOT NULL,
    approved_revision INTEGER NOT NULL,
    approved_design_hash TEXT NOT NULL,
    generated_code_version TEXT NOT NULL,
    file_count INTEGER NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    generated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_code_generations_project_id ON code_generations (project_id, generated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS design_systems (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    design_version_hash TEXT NOT NULL,
    pages_analyzed INTEGER NOT NULL,
    consistency_score INTEGER NOT NULL,
    issue_count INTEGER NOT NULL,
    snapshot_json JSONB NOT NULL,
    analyzed_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_design_systems_project_id ON design_systems (project_id, analyzed_at DESC)`,
];

function parseJsonValue<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

export function mapUserRow(row: Record<string, unknown>): DatabaseSchema["users"][number] {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    passwordHash: String(row.password_hash),
    ...(row.avatar_url !== null && row.avatar_url !== undefined
      ? { avatarUrl: String(row.avatar_url) }
      : {}),
    createdAt: String(row.created_at),
    isGuest: Boolean(row.is_guest),
  };
}

export function mapProjectRow(row: Record<string, unknown>): DatabaseSchema["projects"][number] {
  return {
    id: String(row.id),
    name: String(row.name),
    initial: String(row.initial),
    type: String(row.type) as DatabaseSchema["projects"][number]["type"],
    status: String(row.status) as DatabaseSchema["projects"][number]["status"],
    updated: String(row.updated),
    tone: String(row.tone) as DatabaseSchema["projects"][number]["tone"],
    ...(row.description !== null && row.description !== undefined
      ? { description: String(row.description) }
      : {}),
    ...(row.owner_id !== null && row.owner_id !== undefined
      ? { ownerId: String(row.owner_id) }
      : {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    ...(row.tags !== null && row.tags !== undefined
      ? { tags: parseJsonValue<string[]>(row.tags, []) }
      : {}),
  };
}

export function mapDesignInputRow(
  row: Record<string, unknown>,
): DatabaseSchema["designInputs"][number] {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind) as DatabaseSchema["designInputs"][number]["kind"],
    status: String(row.status) as DatabaseSchema["designInputs"][number]["status"],
    createdAt: String(row.created_at),
    ...(row.updated_at !== null && row.updated_at !== undefined
      ? { updatedAt: String(row.updated_at) }
      : {}),
    ...(row.source !== null && row.source !== undefined
      ? {
          source: String(row.source) as NonNullable<
            DatabaseSchema["designInputs"][number]["source"]
          >,
        }
      : {}),
    ...(row.file !== null && row.file !== undefined
      ? {
          file: parseJsonValue<NonNullable<DatabaseSchema["designInputs"][number]["file"]>>(
            row.file,
            { name: "", mimeType: "" },
          ),
        }
      : {}),
    ...(row.website !== null && row.website !== undefined
      ? {
          website: parseJsonValue<NonNullable<DatabaseSchema["designInputs"][number]["website"]>>(
            row.website,
            { url: "" },
          ),
        }
      : {}),
    ...(row.figma !== null && row.figma !== undefined
      ? {
          figma: parseJsonValue<NonNullable<DatabaseSchema["designInputs"][number]["figma"]>>(
            row.figma,
            { connectionState: "not-connected" },
          ),
        }
      : {}),
    ...(row.error_message !== null && row.error_message !== undefined
      ? { errorMessage: String(row.error_message) }
      : {}),
  };
}

export function mapAuditRow(row: Record<string, unknown>): DatabaseSchema["audits"][number] {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    inputIds: parseJsonValue<string[]>(row.input_ids, []),
    ...(row.input_source !== null && row.input_source !== undefined
      ? { inputSource: String(row.input_source) as DatabaseSchema["audits"][number]["inputSource"] }
      : {}),
    ...(row.user_id !== null && row.user_id !== undefined
      ? { userId: String(row.user_id) }
      : {}),
    status: String(row.status) as DatabaseSchema["audits"][number]["status"],
    ...(row.score !== null && row.score !== undefined
      ? { score: parseJsonValue<DatabaseSchema["audits"][number]["score"]>(row.score, undefined) }
      : {}),
    issueIds: parseJsonValue<string[]>(row.issue_ids, []),
    recommendationIds: parseJsonValue<string[]>(row.recommendation_ids, []),
    ...(row.provider !== null && row.provider !== undefined
      ? { provider: String(row.provider) }
      : {}),
    createdAt: String(row.created_at),
    ...(row.completed_at !== null && row.completed_at !== undefined
      ? { completedAt: String(row.completed_at) }
      : {}),
    ...(row.error_message !== null && row.error_message !== undefined
      ? { errorMessage: String(row.error_message) }
      : {}),
  };
}

export function mapIssueRow(row: Record<string, unknown>): DatabaseSchema["issues"][number] {
  return {
    id: String(row.id),
    auditId: String(row.audit_id),
    category: String(row.category) as DatabaseSchema["issues"][number]["category"],
    severity: String(row.severity) as DatabaseSchema["issues"][number]["severity"],
    title: String(row.title),
    summary: String(row.summary),
    problem: String(row.problem),
    whyItMatters: String(row.why_it_matters),
    ...(row.evidence !== null && row.evidence !== undefined
      ? {
          evidence: parseJsonValue<DatabaseSchema["issues"][number]["evidence"]>(
            row.evidence,
            undefined,
          ),
        }
      : {}),
    createdAt: String(row.created_at),
  };
}

export function mapVersionRow(row: Record<string, unknown>): DatabaseSchema["versions"][number] {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    label: String(row.label),
    source: String(row.source) as DatabaseSchema["versions"][number]["source"],
    createdAt: String(row.created_at),
    ...(row.created_by !== null && row.created_by !== undefined
      ? { createdBy: String(row.created_by) }
      : {}),
    ...(row.improvement_id !== null && row.improvement_id !== undefined
      ? { improvementId: String(row.improvement_id) }
      : {}),
    ...(row.design_input_id !== null && row.design_input_id !== undefined
      ? { designInputId: String(row.design_input_id) }
      : {}),
    ...(row.notes !== null && row.notes !== undefined
      ? { notes: String(row.notes) }
      : {}),
    ...(row.score !== null && row.score !== undefined ? { score: Number(row.score) } : {}),
    ...(row.issue_count !== null && row.issue_count !== undefined
      ? { issueCount: Number(row.issue_count) }
      : {}),
    ...(row.audit_id !== null && row.audit_id !== undefined
      ? { auditId: String(row.audit_id) }
      : {}),
    ...(row.validation_id !== null && row.validation_id !== undefined
      ? { validationId: String(row.validation_id) }
      : {}),
    ...(row.changes !== null && row.changes !== undefined
      ? {
          changes: parseJsonValue<DatabaseSchema["versions"][number]["changes"]>(
            row.changes,
            undefined,
          ),
        }
      : {}),
    ...(row.is_current_version !== null && row.is_current_version !== undefined
      ? { isCurrentVersion: Boolean(row.is_current_version) }
      : {}),
    ...(row.score_delta !== null && row.score_delta !== undefined
      ? { scoreDelta: Number(row.score_delta) }
      : {}),
  };
}

export function mapEditorDocumentRow(
  row: Record<string, unknown>,
): DatabaseSchema["editorDocuments"][number] {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    ...(row.version_id !== null && row.version_id !== undefined
      ? { versionId: String(row.version_id) }
      : {}),
    width: Number(row.width),
    height: Number(row.height),
    backgroundColor: String(row.background_color),
    elements: parseJsonValue<DatabaseSchema["editorDocuments"][number]["elements"]>(
      row.elements,
      [],
    ),
    ...(row.source_design_input_id !== null && row.source_design_input_id !== undefined
      ? { sourceDesignInputId: String(row.source_design_input_id) }
      : {}),
    updatedAt: String(row.updated_at),
  };
}

export function mapCertificateRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["certificates"]>[number] {
  return {
    certificateId: String(row.certificate_id),
    projectId: String(row.project_id),
    projectName: String(row.project_name),
    auditedUrl: String(row.audited_url),
    issuedAt: String(row.issued_at),
    validatedAt: String(row.validated_at),
    isValidated: Boolean(row.is_validated),
    baselineScore: Number(row.baseline_score),
    currentScore: Number(row.current_score),
    ...(row.ui_score !== null && row.ui_score !== undefined
      ? { uiScore: Number(row.ui_score) }
      : {}),
    ...(row.ux_score !== null && row.ux_score !== undefined
      ? { uxScore: Number(row.ux_score) }
      : {}),
    ...(row.baseline_dual_axis !== null && row.baseline_dual_axis !== undefined
      ? {
          baselineDualAxis: parseJsonValue<
            NonNullable<DatabaseSchema["certificates"]>[number]["baselineDualAxis"]
          >(row.baseline_dual_axis, undefined),
        }
      : {}),
    ...(row.current_dual_axis !== null && row.current_dual_axis !== undefined
      ? {
          currentDualAxis: parseJsonValue<
            NonNullable<DatabaseSchema["certificates"]>[number]["currentDualAxis"]
          >(row.current_dual_axis, undefined),
        }
      : {}),
    resolvedCount: Number(row.resolved_count),
    totalIssuesCount: Number(row.total_issues_count),
    resolvedIssues: parseJsonValue<
      NonNullable<DatabaseSchema["certificates"]>[number]["resolvedIssues"]
    >(row.resolved_issues, []),
    originalDesignHash: String(row.original_design_hash),
    approvedSnapshotId: String(row.approved_snapshot_id),
    approvedRevision: Number(row.approved_revision),
    signature: String(row.signature),
    version: Number(row.version),
    ...(row.issuer_user_id !== null && row.issuer_user_id !== undefined
      ? { issuerUserId: String(row.issuer_user_id) }
      : {}),
    ...(row.is_demo !== null && row.is_demo !== undefined
      ? { isDemo: Boolean(row.is_demo) }
      : {}),
  };
}

export function mapBetaFeedbackRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["betaFeedbacks"]>[number] {
  return {
    id: String(row.id),
    type: String(row.type) as NonNullable<DatabaseSchema["betaFeedbacks"]>[number]["type"],
    message: String(row.message),
    ...(row.trying_to_do !== null && row.trying_to_do !== undefined
      ? { tryingToDo: String(row.trying_to_do) }
      : {}),
    ...(row.category !== null && row.category !== undefined
      ? { category: String(row.category) }
      : {}),
    ...(row.rating !== null && row.rating !== undefined ? { rating: Number(row.rating) } : {}),
    ...(row.project_id !== null && row.project_id !== undefined
      ? { projectId: String(row.project_id) }
      : {}),
    ...(row.user_id !== null && row.user_id !== undefined
      ? { userId: String(row.user_id) }
      : {}),
    ...(row.user_email !== null && row.user_email !== undefined
      ? { userEmail: String(row.user_email) }
      : {}),
    ...(row.user_name !== null && row.user_name !== undefined
      ? { userName: String(row.user_name) }
      : {}),
    route: String(row.route),
    ...(row.workflow_step !== null && row.workflow_step !== undefined
      ? { workflowStep: String(row.workflow_step) }
      : {}),
    appVersion: String(row.app_version),
    createdAt: String(row.created_at),
    status: String(row.status) as NonNullable<DatabaseSchema["betaFeedbacks"]>[number]["status"],
  };
}

export function mapBetaEventRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["betaEvents"]>[number] {
  return {
    id: String(row.id),
    event: String(row.event) as NonNullable<DatabaseSchema["betaEvents"]>[number]["event"],
    ...(row.project_id !== null && row.project_id !== undefined
      ? { projectId: String(row.project_id) }
      : {}),
    createdAt: String(row.created_at),
  };
}

export function mapUserSessionRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["userSessions"]>[number] {
  return {
    sessionId: String(row.session_id),
    userId: String(row.user_id),
    ...(row.user_email !== null && row.user_email !== undefined
      ? { userEmail: String(row.user_email) }
      : {}),
    ...(row.user_name !== null && row.user_name !== undefined
      ? { userName: String(row.user_name) }
      : {}),
    loginAt: String(row.login_at),
    lastActiveAt: String(row.last_active_at),
    ...(row.logout_at !== null && row.logout_at !== undefined
      ? { logoutAt: String(row.logout_at) }
      : {}),
  };
}

export function mapAppVisitRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["appVisits"]>[number] {
  return {
    id: String(row.id),
    visitorKey: String(row.visitor_key),
    path: String(row.path),
    ...(row.user_id !== null && row.user_id !== undefined
      ? { userId: String(row.user_id) }
      : {}),
    startedAt: String(row.started_at),
    lastSeenAt: String(row.last_seen_at),
    bucketKey: String(row.bucket_key),
  };
}

export function mapFigmaSyncRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["figmaSyncs"]>[number] {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    userId: String(row.user_id),
    versionNumber: Number(row.version_number),
    versionLabel: String(row.version_label),
    approvedSnapshotId: String(row.approved_snapshot_id),
    approvedRevision: Number(row.approved_revision),
    approvedDesignHash: String(row.approved_design_hash),
    fileKey: String(row.file_key),
    ...(row.node_id !== null && row.node_id !== undefined ? { nodeId: String(row.node_id) } : {}),
    ...(row.frame_name !== null && row.frame_name !== undefined
      ? { frameName: String(row.frame_name) }
      : {}),
    syncCode: String(row.sync_code),
    deepLinkUrl: row.deep_link_url !== null && row.deep_link_url !== undefined ? String(row.deep_link_url) : null,
    webUrl: row.web_url !== null && row.web_url !== undefined ? String(row.web_url) : null,
    mutationCount: Number(row.mutation_count),
    status: String(row.status) as NonNullable<DatabaseSchema["figmaSyncs"]>[number]["status"],
    ...(row.error_message !== null && row.error_message !== undefined
      ? { errorMessage: String(row.error_message) }
      : {}),
    idempotencyKey: String(row.idempotency_key),
    syncedAt: String(row.synced_at),
    expiresAt: String(row.expires_at),
  };
}

export function mapCodeGenerationRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["codeGenerations"]>[number] {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    userId: String(row.user_id),
    target: String(row.target) as NonNullable<DatabaseSchema["codeGenerations"]>[number]["target"],
    approvedSnapshotId: String(row.approved_snapshot_id),
    approvedRevision: Number(row.approved_revision),
    approvedDesignHash: String(row.approved_design_hash),
    generatedCodeVersion: String(row.generated_code_version),
    fileCount: Number(row.file_count),
    status: String(row.status) as NonNullable<DatabaseSchema["codeGenerations"]>[number]["status"],
    ...(row.error_message !== null && row.error_message !== undefined
      ? { errorMessage: String(row.error_message) }
      : {}),
    generatedAt: String(row.generated_at),
  };
}

export function mapDesignSystemRow(
  row: Record<string, unknown>,
): NonNullable<DatabaseSchema["designSystems"]>[number] {
  const snapshot = parseJsonValue<NonNullable<DatabaseSchema["designSystems"]>[number]["snapshot"]>(
    row.snapshot_json,
    {} as NonNullable<DatabaseSchema["designSystems"]>[number]["snapshot"],
  );
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    userId: String(row.user_id),
    designVersionHash: String(row.design_version_hash),
    pagesAnalyzed: Number(row.pages_analyzed),
    consistencyScore: Number(row.consistency_score),
    issueCount: Number(row.issue_count),
    snapshot,
    analyzedAt: String(row.analyzed_at),
  };
}

function buildSeedQueries(
  tx: PostgresQueryTransaction,
): PostgresQueuedQuery<Record<string, unknown>>[] {
  const seeded = seedDemoData(INITIAL_DATABASE_SCHEMA);
  const queries: PostgresQueuedQuery<Record<string, unknown>>[] = [];

  for (const u of seeded.users) {
    queries.push(
      tx.query(
        `INSERT INTO users (id, email, name, password_hash, avatar_url, created_at, is_guest)
         SELECT $1, $2, $3, $4, $5, $6, $7
         WHERE NOT EXISTS (
           SELECT 1 FROM users WHERE id = $1 OR LOWER(email) = LOWER($2)
         )`,
        [u.id, u.email.toLowerCase(), u.name, u.passwordHash, u.avatarUrl ?? null, u.createdAt, Boolean(u.isGuest)],
      ),
    );
  }

  for (const p of seeded.projects) {
    queries.push(
      tx.query(
        `INSERT INTO projects (id, name, initial, type, status, updated, tone, description, owner_id, created_at, updated_at, tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.name,
          p.initial,
          p.type,
          p.status,
          p.updated,
          p.tone,
          p.description ?? null,
          p.ownerId ?? null,
          p.createdAt,
          p.updatedAt,
          p.tags ? JSON.stringify(p.tags) : null,
        ],
      ),
    );
  }

  for (const doc of seeded.editorDocuments) {
    queries.push(
      tx.query(
        `INSERT INTO editor_documents (id, project_id, version_id, width, height, background_color, elements, source_design_input_id, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          doc.id,
          doc.projectId,
          doc.versionId ?? null,
          doc.width,
          doc.height,
          doc.backgroundColor,
          JSON.stringify(doc.elements),
          doc.sourceDesignInputId ?? null,
          doc.updatedAt,
        ],
      ),
    );
  }

  return queries;
}

export class PostgresStorageAdapter implements StorageAdapter<DatabaseSchema> {
  readonly executor: PostgresQueryExecutor;
  private initPromise: Promise<void> | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(executorOrConnectionString: PostgresQueryExecutor | string) {
    this.executor =
      typeof executorOrConnectionString === "string"
        ? createNeonQueryExecutor(executorOrConnectionString)
        : executorOrConnectionString;
  }

  async ensureInitialized(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.runBootstrapAndSeed().catch((err) => {
        this.initPromise = null;
        throw wrapSafeDatabaseError(err, "Failed to initialize PostgreSQL database schema");
      });
    }
    return this.initPromise;
  }

  private async runBootstrapAndSeed(): Promise<void> {
    let migrationAlreadyApplied = false;
    try {
      const existing = await this.executor.query<{ version: number }>(
        `SELECT version FROM _schema_migrations WHERE version = $1 LIMIT 1`,
        [POSTGRES_SCHEMA_MIGRATION_VERSION],
      );
      migrationAlreadyApplied = existing.length > 0;
    } catch {
      migrationAlreadyApplied = false;
    }

    if (!migrationAlreadyApplied) {
      await this.executor.transaction((tx) => [
        tx.query(`SELECT pg_advisory_xact_lock($1)`, [SCHEMA_ADVISORY_LOCK_KEY]),
        ...POSTGRES_BOOTSTRAP_STATEMENTS.map((stmt) => tx.query(stmt)),
        tx.query(
          `INSERT INTO _schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING`,
          [POSTGRES_SCHEMA_MIGRATION_VERSION, POSTGRES_SCHEMA_MIGRATION_NAME],
        ),
        ...buildSeedQueries(tx),
      ]);
      return;
    }

    // Even when schema already exists, ensure demo records exist idempotently without duplicates
    await this.executor.transaction((tx) => buildSeedQueries(tx));
  }

  async read(): Promise<DatabaseSchema> {
    await this.ensureInitialized();
    try {
      const [
        usersRows,
        projectsRows,
        designInputRows,
        auditRows,
        issueRows,
        versionRows,
        editorDocRows,
        certificateRows,
        betaFeedbackRows,
        betaEventRows,
        sessionRows,
        visitRows,
        figmaSyncRows,
        codeGenRows,
        designSystemRows,
      ] = await Promise.all([
        this.executor.query(`SELECT * FROM users ORDER BY created_at ASC`),
        this.executor.query(`SELECT * FROM projects ORDER BY created_at ASC`),
        this.executor.query(`SELECT * FROM design_inputs ORDER BY created_at ASC`),
        this.executor.query(`SELECT * FROM audits ORDER BY created_at ASC`),
        this.executor.query(`SELECT * FROM issues ORDER BY created_at ASC`),
        this.executor.query(`SELECT * FROM versions ORDER BY created_at ASC`),
        this.executor.query(`SELECT * FROM editor_documents ORDER BY updated_at ASC`),
        this.executor.query(`SELECT * FROM certificates ORDER BY issued_at ASC`),
        this.executor.query(`SELECT * FROM beta_feedbacks ORDER BY created_at DESC, seq DESC LIMIT 500`),
        this.executor.query(`SELECT * FROM beta_events ORDER BY created_at DESC, seq DESC LIMIT 1000`),
        this.executor.query(`SELECT * FROM user_sessions ORDER BY last_active_at DESC LIMIT 1000`),
        this.executor.query(`SELECT * FROM app_visits ORDER BY last_seen_at DESC LIMIT 5000`),
        this.executor.query(`SELECT * FROM figma_syncs ORDER BY synced_at DESC LIMIT 1000`),
        this.executor.query(`SELECT * FROM code_generations ORDER BY generated_at DESC LIMIT 1000`),
        this.executor.query(`SELECT * FROM design_systems ORDER BY analyzed_at DESC LIMIT 500`),
      ]);

      return {
        schemaVersion: INITIAL_DATABASE_SCHEMA.schemaVersion,
        users: usersRows.map(mapUserRow),
        projects: projectsRows.map(mapProjectRow),
        designInputs: designInputRows.map(mapDesignInputRow),
        audits: auditRows.map(mapAuditRow),
        issues: issueRows.map(mapIssueRow),
        versions: versionRows.map(mapVersionRow),
        editorDocuments: editorDocRows.map(mapEditorDocumentRow),
        certificates: certificateRows.map(mapCertificateRow),
        betaFeedbacks: betaFeedbackRows.map(mapBetaFeedbackRow),
        betaEvents: betaEventRows.map(mapBetaEventRow),
        userSessions: sessionRows.map(mapUserSessionRow),
        appVisits: visitRows.map(mapAppVisitRow),
        figmaSyncs: figmaSyncRows.map(mapFigmaSyncRow),
        codeGenerations: codeGenRows.map(mapCodeGenerationRow),
        designSystems: designSystemRows.map(mapDesignSystemRow),
      };
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to read state from PostgreSQL database");
    }
  }

  private async writeSchemaState(data: DatabaseSchema): Promise<void> {
    await this.ensureInitialized();
    try {
      await this.executor.transaction((tx) => {
        const queries: PostgresQueuedQuery<Record<string, unknown>>[] = [
          tx.query(`DELETE FROM app_visits WHERE NOT (id = ANY($1::text[]))`, [
            (data.appVisits ?? []).map((item) => item.id),
          ]),
          tx.query(`DELETE FROM figma_syncs WHERE NOT (id = ANY($1::text[]))`, [
            (data.figmaSyncs ?? []).map((item) => item.id),
          ]),
          tx.query(`DELETE FROM code_generations WHERE NOT (id = ANY($1::text[]))`, [
            (data.codeGenerations ?? []).map((item) => item.id),
          ]),
          tx.query(`DELETE FROM design_systems WHERE NOT (id = ANY($1::text[]))`, [
            (data.designSystems ?? []).map((item) => item.id),
          ]),
          tx.query(`DELETE FROM user_sessions WHERE NOT (session_id = ANY($1::text[]))`, [
            (data.userSessions ?? []).map((item) => item.sessionId),
          ]),
          tx.query(`DELETE FROM beta_events WHERE NOT (id = ANY($1::text[]))`, [
            (data.betaEvents ?? []).map((item) => item.id),
          ]),
          tx.query(`DELETE FROM beta_feedbacks WHERE NOT (id = ANY($1::text[]))`, [
            (data.betaFeedbacks ?? []).map((item) => item.id),
          ]),
          tx.query(`DELETE FROM certificates WHERE NOT (certificate_id = ANY($1::text[]))`, [
            (data.certificates ?? []).map((item) => item.certificateId),
          ]),
          tx.query(`DELETE FROM editor_documents WHERE NOT (id = ANY($1::text[]))`, [
            data.editorDocuments.map((item) => item.id),
          ]),
          tx.query(`DELETE FROM versions WHERE NOT (id = ANY($1::text[]))`, [
            data.versions.map((item) => item.id),
          ]),
          tx.query(`DELETE FROM issues WHERE NOT (id = ANY($1::text[]))`, [
            data.issues.map((item) => item.id),
          ]),
          tx.query(`DELETE FROM audits WHERE NOT (id = ANY($1::text[]))`, [
            data.audits.map((item) => item.id),
          ]),
          tx.query(`DELETE FROM design_inputs WHERE NOT (id = ANY($1::text[]))`, [
            data.designInputs.map((item) => item.id),
          ]),
          tx.query(`DELETE FROM projects WHERE NOT (id = ANY($1::text[]))`, [
            data.projects.map((item) => item.id),
          ]),
          tx.query(`DELETE FROM users WHERE NOT (id = ANY($1::text[]))`, [
            data.users.map((item) => item.id),
          ]),
        ];

        for (const u of data.users) {
          queries.push(
            tx.query(
              `INSERT INTO users (id, email, name, password_hash, avatar_url, created_at, is_guest)
               VALUES ($1, $2, $3, $4, $5, $6, $7)
               ON CONFLICT (id) DO UPDATE SET
                 email = EXCLUDED.email,
                 name = EXCLUDED.name,
                 password_hash = EXCLUDED.password_hash,
                 avatar_url = EXCLUDED.avatar_url,
                 created_at = EXCLUDED.created_at,
                 is_guest = EXCLUDED.is_guest`,
              [u.id, u.email.trim().toLowerCase(), u.name, u.passwordHash, u.avatarUrl ?? null, u.createdAt, Boolean(u.isGuest)],
            ),
          );
        }

        for (const p of data.projects) {
          queries.push(
            tx.query(
              `INSERT INTO projects (id, name, initial, type, status, updated, tone, description, owner_id, created_at, updated_at, tags)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
               ON CONFLICT (id) DO UPDATE SET
                 name = EXCLUDED.name,
                 initial = EXCLUDED.initial,
                 type = EXCLUDED.type,
                 status = EXCLUDED.status,
                 updated = EXCLUDED.updated,
                 tone = EXCLUDED.tone,
                 description = EXCLUDED.description,
                 owner_id = EXCLUDED.owner_id,
                 created_at = EXCLUDED.created_at,
                 updated_at = EXCLUDED.updated_at,
                 tags = EXCLUDED.tags`,
              [
                p.id,
                p.name,
                p.initial,
                p.type,
                p.status,
                p.updated,
                p.tone,
                p.description ?? null,
                p.ownerId ?? null,
                p.createdAt,
                p.updatedAt,
                p.tags ? JSON.stringify(p.tags) : null,
              ],
            ),
          );
        }

        for (const di of data.designInputs) {
          queries.push(
            tx.query(
              `INSERT INTO design_inputs (id, project_id, kind, status, created_at, updated_at, source, file, website, figma, error_message)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11)
               ON CONFLICT (id) DO UPDATE SET
                 project_id = EXCLUDED.project_id,
                 kind = EXCLUDED.kind,
                 status = EXCLUDED.status,
                 created_at = EXCLUDED.created_at,
                 updated_at = EXCLUDED.updated_at,
                 source = EXCLUDED.source,
                 file = EXCLUDED.file,
                 website = EXCLUDED.website,
                 figma = EXCLUDED.figma,
                 error_message = EXCLUDED.error_message`,
              [
                di.id,
                di.projectId,
                di.kind,
                di.status,
                di.createdAt,
                di.updatedAt ?? null,
                di.source ?? null,
                di.file ? JSON.stringify(di.file) : null,
                di.website ? JSON.stringify(di.website) : null,
                di.figma ? JSON.stringify(di.figma) : null,
                di.errorMessage ?? null,
              ],
            ),
          );
        }

        for (const a of data.audits) {
          queries.push(
            tx.query(
              `INSERT INTO audits (id, project_id, input_ids, input_source, user_id, status, score, issue_ids, recommendation_ids, provider, created_at, completed_at, error_message)
               VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11, $12, $13)
               ON CONFLICT (id) DO UPDATE SET
                 project_id = EXCLUDED.project_id,
                 input_ids = EXCLUDED.input_ids,
                 input_source = EXCLUDED.input_source,
                 user_id = EXCLUDED.user_id,
                 status = EXCLUDED.status,
                 score = EXCLUDED.score,
                 issue_ids = EXCLUDED.issue_ids,
                 recommendation_ids = EXCLUDED.recommendation_ids,
                 provider = EXCLUDED.provider,
                 created_at = EXCLUDED.created_at,
                 completed_at = EXCLUDED.completed_at,
                 error_message = EXCLUDED.error_message`,
              [
                a.id,
                a.projectId,
                JSON.stringify(a.inputIds),
                a.inputSource ?? null,
                a.userId ?? null,
                a.status,
                a.score ? JSON.stringify(a.score) : null,
                JSON.stringify(a.issueIds),
                JSON.stringify(a.recommendationIds),
                a.provider ?? null,
                a.createdAt,
                a.completedAt ?? null,
                a.errorMessage ?? null,
              ],
            ),
          );
        }

        for (const issue of data.issues) {
          queries.push(
            tx.query(
              `INSERT INTO issues (id, audit_id, category, severity, title, summary, problem, why_it_matters, evidence, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
               ON CONFLICT (id) DO UPDATE SET
                 audit_id = EXCLUDED.audit_id,
                 category = EXCLUDED.category,
                 severity = EXCLUDED.severity,
                 title = EXCLUDED.title,
                 summary = EXCLUDED.summary,
                 problem = EXCLUDED.problem,
                 why_it_matters = EXCLUDED.why_it_matters,
                 evidence = EXCLUDED.evidence,
                 created_at = EXCLUDED.created_at`,
              [
                issue.id,
                issue.auditId,
                issue.category,
                issue.severity,
                issue.title,
                issue.summary,
                issue.problem,
                issue.whyItMatters,
                issue.evidence ? JSON.stringify(issue.evidence) : null,
                issue.createdAt,
              ],
            ),
          );
        }

        for (const v of data.versions) {
          queries.push(
            tx.query(
              `INSERT INTO versions (id, project_id, label, source, created_at, created_by, improvement_id, design_input_id, notes, score, issue_count, audit_id, validation_id, changes, is_current_version, score_delta)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16)
               ON CONFLICT (id) DO UPDATE SET
                 project_id = EXCLUDED.project_id,
                 label = EXCLUDED.label,
                 source = EXCLUDED.source,
                 created_at = EXCLUDED.created_at,
                 created_by = EXCLUDED.created_by,
                 improvement_id = EXCLUDED.improvement_id,
                 design_input_id = EXCLUDED.design_input_id,
                 notes = EXCLUDED.notes,
                 score = EXCLUDED.score,
                 issue_count = EXCLUDED.issue_count,
                 audit_id = EXCLUDED.audit_id,
                 validation_id = EXCLUDED.validation_id,
                 changes = EXCLUDED.changes,
                 is_current_version = EXCLUDED.is_current_version,
                 score_delta = EXCLUDED.score_delta`,
              [
                v.id,
                v.projectId,
                v.label,
                v.source,
                v.createdAt,
                v.createdBy ?? null,
                v.improvementId ?? null,
                v.designInputId ?? null,
                v.notes ?? null,
                v.score ?? null,
                v.issueCount ?? null,
                v.auditId ?? null,
                v.validationId ?? null,
                v.changes ? JSON.stringify(v.changes) : null,
                v.isCurrentVersion ?? null,
                v.scoreDelta ?? null,
              ],
            ),
          );
        }

        for (const doc of data.editorDocuments) {
          queries.push(
            tx.query(
              `INSERT INTO editor_documents (id, project_id, version_id, width, height, background_color, elements, source_design_input_id, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
               ON CONFLICT (id) DO UPDATE SET
                 project_id = EXCLUDED.project_id,
                 version_id = EXCLUDED.version_id,
                 width = EXCLUDED.width,
                 height = EXCLUDED.height,
                 background_color = EXCLUDED.background_color,
                 elements = EXCLUDED.elements,
                 source_design_input_id = EXCLUDED.source_design_input_id,
                 updated_at = EXCLUDED.updated_at`,
              [
                doc.id,
                doc.projectId,
                doc.versionId ?? null,
                doc.width,
                doc.height,
                doc.backgroundColor,
                JSON.stringify(doc.elements),
                doc.sourceDesignInputId ?? null,
                doc.updatedAt,
              ],
            ),
          );
        }

        for (const cert of data.certificates ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO certificates (certificate_id, project_id, project_name, audited_url, issued_at, validated_at, is_validated, baseline_score, current_score, ui_score, ux_score, baseline_dual_axis, current_dual_axis, resolved_count, total_issues_count, resolved_issues, original_design_hash, approved_snapshot_id, approved_revision, signature, version, issuer_user_id, is_demo)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14, $15, $16::jsonb, $17, $18, $19, $20, $21, $22, $23)
               ON CONFLICT (certificate_id) DO UPDATE SET
                 project_id = EXCLUDED.project_id,
                 project_name = EXCLUDED.project_name,
                 audited_url = EXCLUDED.audited_url,
                 issued_at = EXCLUDED.issued_at,
                 validated_at = EXCLUDED.validated_at,
                 is_validated = EXCLUDED.is_validated,
                 baseline_score = EXCLUDED.baseline_score,
                 current_score = EXCLUDED.current_score,
                 ui_score = EXCLUDED.ui_score,
                 ux_score = EXCLUDED.ux_score,
                 baseline_dual_axis = EXCLUDED.baseline_dual_axis,
                 current_dual_axis = EXCLUDED.current_dual_axis,
                 resolved_count = EXCLUDED.resolved_count,
                 total_issues_count = EXCLUDED.total_issues_count,
                 resolved_issues = EXCLUDED.resolved_issues,
                 original_design_hash = EXCLUDED.original_design_hash,
                 approved_snapshot_id = EXCLUDED.approved_snapshot_id,
                 approved_revision = EXCLUDED.approved_revision,
                 signature = EXCLUDED.signature,
                 version = EXCLUDED.version,
                 issuer_user_id = EXCLUDED.issuer_user_id,
                 is_demo = EXCLUDED.is_demo`,
              [
                cert.certificateId,
                cert.projectId,
                cert.projectName,
                cert.auditedUrl,
                cert.issuedAt,
                cert.validatedAt,
                cert.isValidated,
                cert.baselineScore,
                cert.currentScore,
                cert.uiScore ?? null,
                cert.uxScore ?? null,
                cert.baselineDualAxis ? JSON.stringify(cert.baselineDualAxis) : null,
                cert.currentDualAxis ? JSON.stringify(cert.currentDualAxis) : null,
                cert.resolvedCount,
                cert.totalIssuesCount,
                JSON.stringify(cert.resolvedIssues),
                cert.originalDesignHash,
                cert.approvedSnapshotId,
                cert.approvedRevision,
                cert.signature,
                cert.version,
                cert.issuerUserId ?? null,
                cert.isDemo ?? null,
              ],
            ),
          );
        }

        for (const fb of data.betaFeedbacks ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO beta_feedbacks (id, type, message, trying_to_do, category, rating, project_id, user_id, user_email, user_name, route, workflow_step, app_version, created_at, status)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
               ON CONFLICT (id) DO UPDATE SET
                 type = EXCLUDED.type,
                 message = EXCLUDED.message,
                 trying_to_do = EXCLUDED.trying_to_do,
                 category = EXCLUDED.category,
                 rating = EXCLUDED.rating,
                 project_id = EXCLUDED.project_id,
                 user_id = EXCLUDED.user_id,
                 user_email = EXCLUDED.user_email,
                 user_name = EXCLUDED.user_name,
                 route = EXCLUDED.route,
                 workflow_step = EXCLUDED.workflow_step,
                 app_version = EXCLUDED.app_version,
                 created_at = EXCLUDED.created_at,
                 status = EXCLUDED.status`,
              [
                fb.id,
                fb.type,
                fb.message,
                fb.tryingToDo ?? null,
                fb.category ?? null,
                fb.rating ?? null,
                fb.projectId ?? null,
                fb.userId ?? null,
                fb.userEmail ?? null,
                fb.userName ?? null,
                fb.route,
                fb.workflowStep ?? null,
                fb.appVersion,
                fb.createdAt,
                fb.status,
              ],
            ),
          );
        }

        for (const ev of data.betaEvents ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO beta_events (id, event, project_id, created_at)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (id) DO UPDATE SET
                 event = EXCLUDED.event,
                 project_id = EXCLUDED.project_id,
                 created_at = EXCLUDED.created_at`,
              [ev.id, ev.event, ev.projectId ?? null, ev.createdAt],
            ),
          );
        }

        for (const fsync of data.figmaSyncs ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO figma_syncs (id, project_id, user_id, version_number, version_label, approved_snapshot_id, approved_revision, approved_design_hash, file_key, node_id, frame_name, sync_code, deep_link_url, web_url, mutation_count, status, error_message, idempotency_key, synced_at, expires_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
               ON CONFLICT (id) DO UPDATE SET
                 status = EXCLUDED.status,
                 error_message = EXCLUDED.error_message,
                 mutation_count = EXCLUDED.mutation_count,
                 sync_code = EXCLUDED.sync_code,
                 deep_link_url = EXCLUDED.deep_link_url,
                 web_url = EXCLUDED.web_url,
                 synced_at = EXCLUDED.synced_at,
                 expires_at = EXCLUDED.expires_at`,
              [
                fsync.id,
                fsync.projectId,
                fsync.userId,
                fsync.versionNumber,
                fsync.versionLabel,
                fsync.approvedSnapshotId,
                fsync.approvedRevision,
                fsync.approvedDesignHash,
                fsync.fileKey,
                fsync.nodeId ?? null,
                fsync.frameName ?? null,
                fsync.syncCode,
                fsync.deepLinkUrl ?? null,
                fsync.webUrl ?? null,
                fsync.mutationCount,
                fsync.status,
                fsync.errorMessage ?? null,
                fsync.idempotencyKey,
                fsync.syncedAt,
                fsync.expiresAt,
              ],
            ),
          );
        }

        for (const cg of data.codeGenerations ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO code_generations (id, project_id, user_id, target, approved_snapshot_id, approved_revision, approved_design_hash, generated_code_version, file_count, status, error_message, generated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
               ON CONFLICT (id) DO UPDATE SET
                 status = EXCLUDED.status,
                 error_message = EXCLUDED.error_message,
                 file_count = EXCLUDED.file_count,
                 generated_at = EXCLUDED.generated_at`,
              [
                cg.id,
                cg.projectId,
                cg.userId,
                cg.target,
                cg.approvedSnapshotId,
                cg.approvedRevision,
                cg.approvedDesignHash,
                cg.generatedCodeVersion,
                cg.fileCount,
                cg.status,
                cg.errorMessage ?? null,
                cg.generatedAt,
              ],
            ),
          );
        }

        for (const ds of data.designSystems ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO design_systems (id, project_id, user_id, design_version_hash, pages_analyzed, consistency_score, issue_count, snapshot_json, analyzed_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
               ON CONFLICT (id) DO UPDATE SET
                 design_version_hash = EXCLUDED.design_version_hash,
                 pages_analyzed = EXCLUDED.pages_analyzed,
                 consistency_score = EXCLUDED.consistency_score,
                 issue_count = EXCLUDED.issue_count,
                 snapshot_json = EXCLUDED.snapshot_json,
                 analyzed_at = EXCLUDED.analyzed_at`,
              [
                ds.id,
                ds.projectId,
                ds.userId,
                ds.designVersionHash,
                ds.pagesAnalyzed,
                ds.consistencyScore,
                ds.issueCount,
                JSON.stringify(ds.snapshot),
                ds.analyzedAt,
              ],
            ),
          );
        }

        for (const sess of data.userSessions ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO user_sessions (session_id, user_id, user_email, user_name, login_at, last_active_at, logout_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7)
               ON CONFLICT (session_id) DO UPDATE SET
                 user_id = EXCLUDED.user_id,
                 user_email = EXCLUDED.user_email,
                 user_name = EXCLUDED.user_name,
                 login_at = EXCLUDED.login_at,
                 last_active_at = EXCLUDED.last_active_at,
                 logout_at = EXCLUDED.logout_at`,
              [
                sess.sessionId,
                sess.userId,
                sess.userEmail ?? null,
                sess.userName ?? null,
                sess.loginAt,
                sess.lastActiveAt,
                sess.logoutAt ?? null,
              ],
            ),
          );
        }

        for (const vis of data.appVisits ?? []) {
          queries.push(
            tx.query(
              `INSERT INTO app_visits (id, visitor_key, path, user_id, started_at, last_seen_at, bucket_key)
               VALUES ($1, $2, $3, $4, $5, $6, $7)
               ON CONFLICT (id) DO UPDATE SET
                 visitor_key = EXCLUDED.visitor_key,
                 path = EXCLUDED.path,
                 user_id = EXCLUDED.user_id,
                 started_at = EXCLUDED.started_at,
                 last_seen_at = EXCLUDED.last_seen_at,
                 bucket_key = EXCLUDED.bucket_key`,
              [
                vis.id,
                vis.visitorKey,
                vis.path,
                vis.userId ?? null,
                vis.startedAt,
                vis.lastSeenAt,
                vis.bucketKey,
              ],
            ),
          );
        }

        return queries;
      });
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to write state to PostgreSQL database");
    }
  }

  async write(data: DatabaseSchema): Promise<void> {
    this.writeQueue = this.writeQueue.then(() => this.writeSchemaState(data));
    return this.writeQueue;
  }

  async update(mutator: (data: DatabaseSchema) => void | Promise<void>): Promise<DatabaseSchema> {
    let result!: DatabaseSchema;
    this.writeQueue = this.writeQueue.then(async () => {
      const current = await this.read();
      await mutator(current);
      await this.writeSchemaState(current);
      result = structuredClone(current);
    });

    await this.writeQueue;
    return result;
  }
}
