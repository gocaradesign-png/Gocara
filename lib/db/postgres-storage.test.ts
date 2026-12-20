import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  getAdminActivity,
  getAdminFeedback,
  getAdminOverview,
  getAdminSuggestions,
  getAdminUserActivity,
  loadProtectedAdminDashboard,
} from "../admin/service.ts";
import {
  recordAppVisit,
  recordUserHeartbeat,
  recordUserLoginActivity,
} from "../analytics/tracking.ts";
import { evaluateAdminRouteAccess } from "../auth/admin.ts";
import { AuthService } from "../auth/service.ts";
import { InMemoryUserStore } from "../auth/store.ts";
import { BetaService } from "../beta/service.ts";
import { ProjectService } from "../projects/service.ts";
import {
  GocaraDatabase,
  getDatabase,
  JsonFileStorageAdapter,
  MemoryStorageAdapter,
  POSTGRES_BOOTSTRAP_STATEMENTS,
  POSTGRES_SCHEMA_MIGRATION_VERSION,
  PostgresStorageAdapter,
  sanitizeDatabaseErrorMessage,
  type PostgresQueryExecutor,
  type PostgresQueryTransaction,
} from "./index.ts";
import type { PostgresQueuedQuery } from "./postgres-storage.ts";

interface MockTableStore {
  migrations: Array<{ version: number; name: string; applied_at: string }>;
  users: Array<Record<string, unknown>>;
  projects: Array<Record<string, unknown>>;
  design_inputs: Array<Record<string, unknown>>;
  audits: Array<Record<string, unknown>>;
  issues: Array<Record<string, unknown>>;
  versions: Array<Record<string, unknown>>;
  editor_documents: Array<Record<string, unknown>>;
  certificates: Array<Record<string, unknown>>;
  beta_feedbacks: Array<Record<string, unknown>>;
  beta_events: Array<Record<string, unknown>>;
  user_sessions: Array<Record<string, unknown>>;
  app_visits: Array<Record<string, unknown>>;
  figma_syncs: Array<Record<string, unknown>>;
  code_generations: Array<Record<string, unknown>>;
  design_systems: Array<Record<string, unknown>>;
  project_members: Array<Record<string, unknown>>;
  project_invitations: Array<Record<string, unknown>>;
  comment_threads: Array<Record<string, unknown>>;
  comments: Array<Record<string, unknown>>;
  review_requests: Array<Record<string, unknown>>;
  review_decisions: Array<Record<string, unknown>>;
  activity_events: Array<Record<string, unknown>>;
  share_links: Array<Record<string, unknown>>;
  launch_readiness_reports: Array<Record<string, unknown>>;
  final_launch_approvals: Array<Record<string, unknown>>;
}

function cloneJsonParam(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === "string") {
    return JSON.parse(val);
  }
  return structuredClone(val);
}

function createFakePostgresExecutor(): {
  executor: PostgresQueryExecutor;
  tablesCreated: Set<string>;
  indexesCreated: Set<string>;
  executedQueries: Array<{ text: string; params: unknown[] }>;
  transactionCount: () => number;
  store: MockTableStore;
} {
  const tablesCreated = new Set<string>();
  const indexesCreated = new Set<string>();
  const executedQueries: Array<{ text: string; params: unknown[] }> = [];
  let txCount = 0;
  let seqCounter = 0;

  const store: MockTableStore = {
    migrations: [],
    users: [],
    projects: [],
    design_inputs: [],
    audits: [],
    issues: [],
    versions: [],
    editor_documents: [],
    certificates: [],
    beta_feedbacks: [],
    beta_events: [],
    user_sessions: [],
    app_visits: [],
    figma_syncs: [],
    code_generations: [],
    design_systems: [],
    project_members: [],
    project_invitations: [],
    comment_threads: [],
    comments: [],
    review_requests: [],
    review_decisions: [],
    activity_events: [],
    share_links: [],
    launch_readiness_reports: [],
    final_launch_approvals: [],
  };

  function runSingleQuery(
    target: MockTableStore,
    createdTables: Set<string>,
    createdIndexes: Set<string>,
    rawText: string,
    params: unknown[] = [],
  ): Record<string, unknown>[] {
    const sql = rawText.replace(/\s+/g, " ").trim();
    executedQueries.push({ text: sql, params });

    if (sql.startsWith("SELECT pg_advisory_xact_lock")) {
      return [{ pg_advisory_xact_lock: "" }];
    }

    const createTableMatch = sql.match(/^CREATE TABLE IF NOT EXISTS ([a-z0-9_]+)/i);
    if (createTableMatch) {
      createdTables.add(createTableMatch[1]!);
      return [];
    }

    const createIndexMatch = sql.match(/^CREATE (?:UNIQUE )?INDEX IF NOT EXISTS ([a-z0-9_]+)/i);
    if (createIndexMatch) {
      createdIndexes.add(createIndexMatch[1]!);
      return [];
    }

    if (sql.startsWith("SELECT version FROM _schema_migrations")) {
      if (!createdTables.has("_schema_migrations")) {
        throw new Error('relation "_schema_migrations" does not exist');
      }
      const version = Number(params[0]);
      return target.migrations.filter((m) => m.version === version);
    }

    if (sql.startsWith("INSERT INTO _schema_migrations")) {
      const version = Number(params[0]);
      const name = String(params[1]);
      if (!target.migrations.some((m) => m.version === version)) {
        target.migrations.push({ version, name, applied_at: new Date().toISOString() });
      }
      return [];
    }

    // USERS
    if (sql.startsWith("INSERT INTO users") && sql.includes("WHERE NOT EXISTS")) {
      const [id, email, name, passwordHash, avatarUrl, createdAt, isGuest] = params;
      const dup = target.users.some(
        (u) => u.id === id || String(u.email).toLowerCase() === String(email).toLowerCase(),
      );
      if (!dup) {
        target.users.push({
          id,
          email: String(email).toLowerCase(),
          name,
          password_hash: passwordHash,
          avatar_url: avatarUrl ?? null,
          created_at: createdAt,
          is_guest: Boolean(isGuest),
        });
      }
      return [];
    }

    if (sql.startsWith("INSERT INTO users")) {
      const [id, email, name, passwordHash, avatarUrl, createdAt, isGuest] = params;
      const normalized = String(email).toLowerCase();
      const dup = target.users.find(
        (u) => u.id === id || String(u.email).toLowerCase() === normalized,
      );
      if (dup) {
        if (sql.includes("ON CONFLICT (id) DO UPDATE")) {
          Object.assign(dup, {
            email: normalized,
            name,
            password_hash: passwordHash,
            avatar_url: avatarUrl ?? null,
            created_at: createdAt,
            is_guest: Boolean(isGuest),
          });
          return [structuredClone(dup)];
        }
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }
      const row = {
        id,
        email: normalized,
        name,
        password_hash: passwordHash,
        avatar_url: avatarUrl ?? null,
        created_at: createdAt,
        is_guest: Boolean(isGuest),
      };
      target.users.push(row);
      return [structuredClone(row)];
    }

    if (sql.startsWith("SELECT * FROM users WHERE id = $1")) {
      return target.users.filter((u) => u.id === params[0]).slice(0, 1).map((r) => structuredClone(r));
    }

    if (sql.startsWith("SELECT * FROM users WHERE LOWER(email) = LOWER($1)")) {
      const targetEmail = String(params[0]).toLowerCase();
      return target.users
        .filter((u) => String(u.email).toLowerCase() === targetEmail)
        .slice(0, 1)
        .map((r) => structuredClone(r));
    }

    if (sql.startsWith("SELECT * FROM users ORDER BY created_at ASC")) {
      return [...target.users]
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
        .map((r) => structuredClone(r));
    }

    if (sql.startsWith("UPDATE users SET")) {
      const [id, email, name, passwordHash, avatarUrl, createdAt, isGuest] = params;
      const normalized = String(email).toLowerCase();
      const conflict = target.users.find(
        (u) => u.id !== id && String(u.email).toLowerCase() === normalized,
      );
      if (conflict) {
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }
      const idx = target.users.findIndex((u) => u.id === id);
      if (idx === -1) return [];
      target.users[idx] = {
        id,
        email: normalized,
        name,
        password_hash: passwordHash,
        avatar_url: avatarUrl ?? null,
        created_at: createdAt,
        is_guest: Boolean(isGuest),
      };
      return [structuredClone(target.users[idx]!)];
    }

    if (sql.startsWith("DELETE FROM users WHERE id = $1")) {
      const idx = target.users.findIndex((u) => u.id === params[0]);
      if (idx === -1) return [];
      const [removed] = target.users.splice(idx, 1);
      return [{ id: removed!.id }];
    }

    if (sql.startsWith("DELETE FROM users WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.users = target.users.filter((u) => keep.has(String(u.id)));
      return [];
    }

    // PROJECTS
    if (sql.startsWith("INSERT INTO projects")) {
      const [id, name, initial, type, status, updated, tone, description, ownerId, createdAt, updatedAt, tags] =
        params;
      const row = {
        id,
        name,
        initial,
        type,
        status,
        updated,
        tone,
        description: description ?? null,
        owner_id: ownerId ?? null,
        created_at: createdAt,
        updated_at: updatedAt,
        tags: cloneJsonParam(tags),
      };
      const existingIdx = target.projects.findIndex((p) => p.id === id);
      if (existingIdx !== -1) {
        if (sql.includes("ON CONFLICT (id) DO NOTHING")) return [];
        if (sql.includes("ON CONFLICT (id) DO UPDATE")) {
          target.projects[existingIdx] = row;
          return [structuredClone(row)];
        }
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }
      target.projects.push(row);
      return [structuredClone(row)];
    }

    if (sql.startsWith("SELECT * FROM projects WHERE id = $1")) {
      return target.projects.filter((p) => p.id === params[0]).slice(0, 1).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM projects WHERE owner_id = $1")) {
      return target.projects.filter((p) => p.owner_id === params[0]).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM projects ORDER BY created_at ASC")) {
      return target.projects.map((r) => structuredClone(r));
    }
    if (sql.startsWith("UPDATE projects SET")) {
      const [id, name, initial, type, status, updated, tone, description, ownerId, createdAt, updatedAt, tags] =
        params;
      const idx = target.projects.findIndex((p) => p.id === id);
      if (idx === -1) return [];
      target.projects[idx] = {
        id,
        name,
        initial,
        type,
        status,
        updated,
        tone,
        description: description ?? null,
        owner_id: ownerId ?? null,
        created_at: createdAt,
        updated_at: updatedAt,
        tags: cloneJsonParam(tags),
      };
      return [structuredClone(target.projects[idx]!)];
    }
    if (sql.startsWith("DELETE FROM projects WHERE id = $1")) {
      const idx = target.projects.findIndex((p) => p.id === params[0]);
      if (idx === -1) return [];
      const [removed] = target.projects.splice(idx, 1);
      return [{ id: removed!.id }];
    }
    if (sql.startsWith("DELETE FROM projects WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.projects = target.projects.filter((p) => keep.has(String(p.id)));
      return [];
    }

    // DESIGN INPUTS
    if (sql.startsWith("INSERT INTO design_inputs")) {
      const [id, projectId, kind, status, createdAt, updatedAt, source, file, website, figma, errorMessage] =
        params;
      const row = {
        id,
        project_id: projectId,
        kind,
        status,
        created_at: createdAt,
        updated_at: updatedAt ?? null,
        source: source ?? null,
        file: cloneJsonParam(file),
        website: cloneJsonParam(website),
        figma: cloneJsonParam(figma),
        error_message: errorMessage ?? null,
      };
      const idx = target.design_inputs.findIndex((i) => i.id === id);
      if (idx !== -1) {
        if (sql.includes("ON CONFLICT (id) DO UPDATE")) {
          target.design_inputs[idx] = row;
          return [structuredClone(row)];
        }
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }
      target.design_inputs.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM design_inputs WHERE id = $1")) {
      return target.design_inputs.filter((d) => d.id === params[0]).slice(0, 1).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM design_inputs WHERE project_id = $1")) {
      return target.design_inputs.filter((d) => d.project_id === params[0]).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM design_inputs ORDER BY created_at ASC")) {
      return target.design_inputs.map((r) => structuredClone(r));
    }
    if (sql.startsWith("UPDATE design_inputs SET")) {
      const [id, projectId, kind, status, createdAt, updatedAt, source, file, website, figma, errorMessage] =
        params;
      const idx = target.design_inputs.findIndex((d) => d.id === id);
      if (idx === -1) return [];
      target.design_inputs[idx] = {
        id,
        project_id: projectId,
        kind,
        status,
        created_at: createdAt,
        updated_at: updatedAt ?? null,
        source: source ?? null,
        file: cloneJsonParam(file),
        website: cloneJsonParam(website),
        figma: cloneJsonParam(figma),
        error_message: errorMessage ?? null,
      };
      return [structuredClone(target.design_inputs[idx]!)];
    }
    if (sql.startsWith("DELETE FROM design_inputs WHERE id = $1")) {
      const idx = target.design_inputs.findIndex((d) => d.id === params[0]);
      if (idx === -1) return [];
      const [removed] = target.design_inputs.splice(idx, 1);
      return [{ id: removed!.id }];
    }
    if (sql.startsWith("DELETE FROM design_inputs WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.design_inputs = target.design_inputs.filter((d) => keep.has(String(d.id)));
      return [];
    }

    // AUDITS
    if (sql.startsWith("INSERT INTO audits")) {
      const [
        id,
        projectId,
        inputIds,
        inputSource,
        userId,
        status,
        score,
        issueIds,
        recommendationIds,
        provider,
        createdAt,
        completedAt,
        errorMessage,
      ] = params;
      const row = {
        id,
        project_id: projectId,
        input_ids: cloneJsonParam(inputIds),
        input_source: inputSource ?? null,
        user_id: userId ?? null,
        status,
        score: cloneJsonParam(score),
        issue_ids: cloneJsonParam(issueIds),
        recommendation_ids: cloneJsonParam(recommendationIds),
        provider: provider ?? null,
        created_at: createdAt,
        completed_at: completedAt ?? null,
        error_message: errorMessage ?? null,
      };
      const idx = target.audits.findIndex((a) => a.id === id);
      if (idx !== -1) {
        if (sql.includes("ON CONFLICT (id) DO UPDATE")) {
          target.audits[idx] = row;
          return [structuredClone(row)];
        }
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }
      target.audits.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM audits WHERE id = $1")) {
      return target.audits.filter((a) => a.id === params[0]).slice(0, 1).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM audits WHERE project_id = $1")) {
      return target.audits.filter((a) => a.project_id === params[0]).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM audits ORDER BY created_at ASC")) {
      return target.audits.map((r) => structuredClone(r));
    }
    if (sql.startsWith("UPDATE audits SET")) {
      const [
        id,
        projectId,
        inputIds,
        inputSource,
        userId,
        status,
        score,
        issueIds,
        recommendationIds,
        provider,
        createdAt,
        completedAt,
        errorMessage,
      ] = params;
      const idx = target.audits.findIndex((a) => a.id === id);
      if (idx === -1) return [];
      target.audits[idx] = {
        id,
        project_id: projectId,
        input_ids: cloneJsonParam(inputIds),
        input_source: inputSource ?? null,
        user_id: userId ?? null,
        status,
        score: cloneJsonParam(score),
        issue_ids: cloneJsonParam(issueIds),
        recommendation_ids: cloneJsonParam(recommendationIds),
        provider: provider ?? null,
        created_at: createdAt,
        completed_at: completedAt ?? null,
        error_message: errorMessage ?? null,
      };
      return [structuredClone(target.audits[idx]!)];
    }
    if (sql.startsWith("DELETE FROM audits WHERE id = $1")) {
      const idx = target.audits.findIndex((a) => a.id === params[0]);
      if (idx === -1) return [];
      const [removed] = target.audits.splice(idx, 1);
      return [{ id: removed!.id }];
    }
    if (sql.startsWith("DELETE FROM audits WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.audits = target.audits.filter((a) => keep.has(String(a.id)));
      return [];
    }

    // ISSUES
    if (sql.startsWith("INSERT INTO issues")) {
      const [id, auditId, category, severity, title, summary, problem, whyItMatters, evidence, createdAt] =
        params;
      const row = {
        id,
        audit_id: auditId,
        category,
        severity,
        title,
        summary,
        problem,
        why_it_matters: whyItMatters,
        evidence: cloneJsonParam(evidence),
        created_at: createdAt,
      };
      const idx = target.issues.findIndex((i) => i.id === id);
      if (idx !== -1) {
        target.issues[idx] = row;
      } else {
        target.issues.push(row);
      }
      return [];
    }
    if (sql.startsWith("SELECT * FROM issues WHERE audit_id = $1")) {
      return target.issues.filter((i) => i.audit_id === params[0]).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM issues ORDER BY created_at ASC")) {
      return target.issues.map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM issues WHERE audit_id = $1")) {
      target.issues = target.issues.filter((i) => i.audit_id !== params[0]);
      return [];
    }
    if (sql.startsWith("DELETE FROM issues WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.issues = target.issues.filter((i) => keep.has(String(i.id)));
      return [];
    }

    // VERSIONS
    if (sql.startsWith("INSERT INTO versions")) {
      const [
        id,
        projectId,
        label,
        source,
        createdAt,
        createdBy,
        improvementId,
        designInputId,
        notes,
        score,
        issueCount,
        auditId,
        validationId,
        changes,
        isCurrentVersion,
        scoreDelta,
      ] = params;
      const row = {
        id,
        project_id: projectId,
        label,
        source,
        created_at: createdAt,
        created_by: createdBy ?? null,
        improvement_id: improvementId ?? null,
        design_input_id: designInputId ?? null,
        notes: notes ?? null,
        score: score ?? null,
        issue_count: issueCount ?? null,
        audit_id: auditId ?? null,
        validation_id: validationId ?? null,
        changes: cloneJsonParam(changes),
        is_current_version: isCurrentVersion ?? null,
        score_delta: scoreDelta ?? null,
      };
      const idx = target.versions.findIndex((v) => v.id === id);
      if (idx !== -1) {
        if (sql.includes("ON CONFLICT (id) DO UPDATE")) {
          target.versions[idx] = row;
          return [structuredClone(row)];
        }
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }
      target.versions.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM versions WHERE id = $1")) {
      return target.versions.filter((v) => v.id === params[0]).slice(0, 1).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM versions WHERE project_id = $1")) {
      return target.versions.filter((v) => v.project_id === params[0]).map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM versions ORDER BY created_at ASC")) {
      return target.versions.map((r) => structuredClone(r));
    }
    if (sql.startsWith("UPDATE versions SET")) {
      const [
        id,
        projectId,
        label,
        source,
        createdAt,
        createdBy,
        improvementId,
        designInputId,
        notes,
        score,
        issueCount,
        auditId,
        validationId,
        changes,
        isCurrentVersion,
        scoreDelta,
      ] = params;
      const idx = target.versions.findIndex((v) => v.id === id);
      if (idx === -1) return [];
      target.versions[idx] = {
        id,
        project_id: projectId,
        label,
        source,
        created_at: createdAt,
        created_by: createdBy ?? null,
        improvement_id: improvementId ?? null,
        design_input_id: designInputId ?? null,
        notes: notes ?? null,
        score: score ?? null,
        issue_count: issueCount ?? null,
        audit_id: auditId ?? null,
        validation_id: validationId ?? null,
        changes: cloneJsonParam(changes),
        is_current_version: isCurrentVersion ?? null,
        score_delta: scoreDelta ?? null,
      };
      return [structuredClone(target.versions[idx]!)];
    }
    if (sql.startsWith("DELETE FROM versions WHERE id = $1")) {
      const idx = target.versions.findIndex((v) => v.id === params[0]);
      if (idx === -1) return [];
      const [removed] = target.versions.splice(idx, 1);
      return [{ id: removed!.id }];
    }
    if (sql.startsWith("DELETE FROM versions WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.versions = target.versions.filter((v) => keep.has(String(v.id)));
      return [];
    }

    // EDITOR DOCUMENTS
    if (sql.startsWith("DELETE FROM editor_documents WHERE id = $1 OR")) {
      const [id, versionId] = params;
      target.editor_documents = target.editor_documents.filter(
        (d) => !(d.id === id || (versionId && d.version_id === versionId)),
      );
      return [];
    }
    if (sql.startsWith("DELETE FROM editor_documents WHERE version_id = $1")) {
      target.editor_documents = target.editor_documents.filter((d) => d.version_id !== params[0]);
      return [];
    }
    if (sql.startsWith("DELETE FROM editor_documents WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.editor_documents = target.editor_documents.filter((d) => keep.has(String(d.id)));
      return [];
    }
    if (sql.startsWith("INSERT INTO editor_documents")) {
      const [id, projectId, versionId, width, height, backgroundColor, elements, sourceDesignInputId, updatedAt] =
        params;
      const row = {
        id,
        project_id: projectId,
        version_id: versionId ?? null,
        width: Number(width),
        height: Number(height),
        background_color: backgroundColor,
        elements: cloneJsonParam(elements),
        source_design_input_id: sourceDesignInputId ?? null,
        updated_at: updatedAt,
      };
      const idx = target.editor_documents.findIndex((d) => d.id === id);
      if (idx !== -1) {
        if (sql.includes("ON CONFLICT (id) DO NOTHING")) return [];
        target.editor_documents[idx] = row;
      } else {
        target.editor_documents.push(row);
      }
      return [];
    }
    if (sql.startsWith("SELECT * FROM editor_documents WHERE version_id = $1")) {
      return target.editor_documents
        .filter((d) => d.version_id === params[0])
        .slice(0, 1)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM editor_documents WHERE project_id = $1")) {
      return target.editor_documents
        .filter((d) => d.project_id === params[0])
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
        .slice(0, 1)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM editor_documents ORDER BY updated_at ASC")) {
      return target.editor_documents.map((r) => structuredClone(r));
    }

    // CERTIFICATES
    if (sql.startsWith("INSERT INTO certificates")) {
      const [
        certificateId,
        projectId,
        projectName,
        auditedUrl,
        issuedAt,
        validatedAt,
        isValidated,
        baselineScore,
        currentScore,
        uiScore,
        uxScore,
        baselineDualAxis,
        currentDualAxis,
        resolvedCount,
        totalIssuesCount,
        resolvedIssues,
        originalDesignHash,
        approvedSnapshotId,
        approvedRevision,
        signature,
        version,
        issuerUserId,
        isDemo,
      ] = params;
      const row = {
        certificate_id: certificateId,
        project_id: projectId,
        project_name: projectName,
        audited_url: auditedUrl,
        issued_at: issuedAt,
        validated_at: validatedAt,
        is_validated: Boolean(isValidated),
        baseline_score: Number(baselineScore),
        current_score: Number(currentScore),
        ui_score: uiScore ?? null,
        ux_score: uxScore ?? null,
        baseline_dual_axis: cloneJsonParam(baselineDualAxis),
        current_dual_axis: cloneJsonParam(currentDualAxis),
        resolved_count: Number(resolvedCount),
        total_issues_count: Number(totalIssuesCount),
        resolved_issues: cloneJsonParam(resolvedIssues),
        original_design_hash: originalDesignHash,
        approved_snapshot_id: approvedSnapshotId,
        approved_revision: Number(approvedRevision),
        signature,
        version: Number(version),
        issuer_user_id: issuerUserId ?? null,
        is_demo: isDemo ?? null,
      };
      const idx = target.certificates.findIndex((c) => c.certificate_id === certificateId);
      if (idx !== -1) {
        if (sql.includes("ON CONFLICT (certificate_id) DO UPDATE")) {
          target.certificates[idx] = row;
          return [structuredClone(row)];
        }
        const err = new Error("duplicate key value violates unique constraint");
        (err as { code?: string }).code = "23505";
        throw err;
      }
      target.certificates.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM certificates WHERE certificate_id = $1")) {
      return target.certificates
        .filter((c) => c.certificate_id === params[0])
        .slice(0, 1)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM certificates WHERE project_id = $1 AND approved_snapshot_id = $2")) {
      return target.certificates
        .filter(
          (c) =>
            c.project_id === params[0] &&
            c.approved_snapshot_id === params[1] &&
            Number(c.approved_revision) === Number(params[2]) &&
            c.original_design_hash === params[3] &&
            Boolean(c.is_validated),
        )
        .slice(0, 1)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM certificates WHERE project_id = $1")) {
      return target.certificates
        .filter((c) => c.project_id === params[0])
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("SELECT * FROM certificates ORDER BY issued_at ASC")) {
      return target.certificates.map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM certificates WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.certificates = target.certificates.filter((c) => keep.has(String(c.certificate_id)));
      return [];
    }

    // BETA FEEDBACKS
    if (sql.startsWith("INSERT INTO beta_feedbacks")) {
      const [
        id,
        type,
        message,
        tryingToDo,
        category,
        rating,
        projectId,
        userId,
        userEmail,
        userName,
        route,
        workflowStep,
        appVersion,
        createdAt,
        status,
      ] = params;
      seqCounter += 1;
      const row = {
        seq: seqCounter,
        id,
        type,
        message,
        trying_to_do: tryingToDo ?? null,
        category: category ?? null,
        rating: rating ?? null,
        project_id: projectId ?? null,
        user_id: userId ?? null,
        user_email: userEmail ?? null,
        user_name: userName ?? null,
        route,
        workflow_step: workflowStep ?? null,
        app_version: appVersion,
        created_at: createdAt,
        status,
      };
      const idx = target.beta_feedbacks.findIndex((f) => f.id === id);
      if (idx !== -1) {
        target.beta_feedbacks[idx] = { ...row, seq: target.beta_feedbacks[idx]!.seq };
      } else {
        target.beta_feedbacks.push(row);
      }
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM beta_feedbacks")) {
      return [...target.beta_feedbacks]
        .sort((a, b) => {
          const cmp = String(b.created_at).localeCompare(String(a.created_at));
          return cmp !== 0 ? cmp : Number(b.seq) - Number(a.seq);
        })
        .slice(0, 500)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM beta_feedbacks WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.beta_feedbacks = target.beta_feedbacks.filter((f) => keep.has(String(f.id)));
      return [];
    }

    // BETA EVENTS
    if (sql.startsWith("INSERT INTO beta_events")) {
      const [id, event, projectId, createdAt] = params;
      seqCounter += 1;
      const row = { seq: seqCounter, id, event, project_id: projectId ?? null, created_at: createdAt };
      const idx = target.beta_events.findIndex((e) => e.id === id);
      if (idx !== -1) {
        target.beta_events[idx] = { ...row, seq: target.beta_events[idx]!.seq };
      } else {
        target.beta_events.push(row);
      }
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM beta_events")) {
      return [...target.beta_events]
        .sort((a, b) => {
          const cmp = String(b.created_at).localeCompare(String(a.created_at));
          return cmp !== 0 ? cmp : Number(b.seq) - Number(a.seq);
        })
        .slice(0, 1000)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM beta_events WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.beta_events = target.beta_events.filter((e) => keep.has(String(e.id)));
      return [];
    }

    // USER SESSIONS
    if (sql.startsWith("INSERT INTO user_sessions")) {
      const [sessionId, userId, userEmail, userName, loginAt, lastActiveAt, logoutAt] = params;
      const idx = target.user_sessions.findIndex((s) => s.session_id === sessionId);
      if (idx !== -1 && sql.includes("WHEN user_sessions.logout_at IS NOT NULL")) {
        const cur = target.user_sessions[idx]!;
        if (!cur.logout_at) {
          target.user_sessions[idx] = {
            ...cur,
            user_email: userEmail ?? cur.user_email ?? null,
            user_name: userName ?? cur.user_name ?? null,
            last_active_at: lastActiveAt,
          };
        }
        return [structuredClone(target.user_sessions[idx]!)];
      }
      const row = {
        session_id: sessionId,
        user_id: userId,
        user_email: userEmail ?? null,
        user_name: userName ?? null,
        login_at: loginAt,
        last_active_at: lastActiveAt,
        logout_at: logoutAt ?? null,
      };
      if (idx !== -1) {
        target.user_sessions[idx] = row;
      } else {
        target.user_sessions.push(row);
      }
      return [structuredClone(row)];
    }
    if (sql.startsWith("UPDATE user_sessions SET logout_at")) {
      const [sessionId, logoutAt] = params;
      const idx = target.user_sessions.findIndex((s) => s.session_id === sessionId);
      if (idx === -1) return [];
      target.user_sessions[idx] = {
        ...target.user_sessions[idx]!,
        logout_at: logoutAt,
        last_active_at: logoutAt,
      };
      return [structuredClone(target.user_sessions[idx]!)];
    }
    if (sql.startsWith("SELECT * FROM user_sessions")) {
      return [...target.user_sessions]
        .sort((a, b) => String(b.last_active_at).localeCompare(String(a.last_active_at)))
        .slice(0, 1000)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM user_sessions WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.user_sessions = target.user_sessions.filter((s) => keep.has(String(s.session_id)));
      return [];
    }

    // APP VISITS
    if (sql.startsWith("INSERT INTO app_visits")) {
      const [id, visitorKey, path, userId, startedAt, lastSeenAt, bucketKey] = params;
      if (sql.includes("ON CONFLICT (bucket_key) DO UPDATE")) {
        const idx = target.app_visits.findIndex((v) => v.bucket_key === bucketKey);
        if (idx !== -1) {
          const cur = target.app_visits[idx]!;
          target.app_visits[idx] = {
            ...cur,
            last_seen_at: lastSeenAt,
            user_id: cur.user_id ?? userId ?? null,
          };
          return [structuredClone(target.app_visits[idx]!)];
        }
      }
      const row = {
        id,
        visitor_key: visitorKey,
        path,
        user_id: userId ?? null,
        started_at: startedAt,
        last_seen_at: lastSeenAt,
        bucket_key: bucketKey,
      };
      const idIdx = target.app_visits.findIndex((v) => v.id === id);
      if (idIdx !== -1) {
        target.app_visits[idIdx] = row;
      } else {
        target.app_visits.push(row);
      }
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM app_visits")) {
      return [...target.app_visits]
        .sort((a, b) => String(b.last_seen_at).localeCompare(String(a.last_seen_at)))
        .slice(0, 5000)
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM app_visits WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.app_visits = target.app_visits.filter((v) => keep.has(String(v.id)));
      return [];
    }
    if (sql.startsWith("INSERT INTO figma_syncs")) {
      const row = {
        id: params[0],
        project_id: params[1],
        user_id: params[2],
        version_number: params[3],
        version_label: params[4],
        approved_snapshot_id: params[5],
        approved_revision: params[6],
        approved_design_hash: params[7],
        file_key: params[8],
        node_id: params[9],
        frame_name: params[10],
        sync_code: params[11],
        deep_link_url: params[12],
        web_url: params[13],
        mutation_count: params[14],
        status: params[15],
        error_message: params[16],
        idempotency_key: params[17],
        synced_at: params[18],
        expires_at: params[19],
      };
      const existing = target.figma_syncs.findIndex(
        (r) => r.id === row.id || (r.project_id === row.project_id && r.idempotency_key === row.idempotency_key),
      );
      if (existing >= 0) {
        target.figma_syncs[existing] = row;
      } else {
        target.figma_syncs.push(row);
      }
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM figma_syncs")) {
      if (sql.includes("WHERE project_id = $1 AND idempotency_key = $2")) {
        return target.figma_syncs
          .filter((r) => r.project_id === params[0] && r.idempotency_key === params[1])
          .slice(0, 1)
          .map((r) => structuredClone(r));
      }
      if (sql.includes("WHERE UPPER(sync_code) = UPPER($1)")) {
        const needle = String(params[0] ?? "").toUpperCase();
        return target.figma_syncs
          .filter((r) => String(r.sync_code).toUpperCase() === needle)
          .sort((a, b) => String(b.synced_at).localeCompare(String(a.synced_at)))
          .slice(0, 1)
          .map((r) => structuredClone(r));
      }
      if (sql.includes("WHERE project_id = $1")) {
        return target.figma_syncs
          .filter((r) => r.project_id === params[0])
          .sort((a, b) => String(b.synced_at).localeCompare(String(a.synced_at)))
          .map((r) => structuredClone(r));
      }
      return [...target.figma_syncs]
        .sort((a, b) => String(b.synced_at).localeCompare(String(a.synced_at)))
        .map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM figma_syncs WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.figma_syncs = target.figma_syncs.filter((f) => keep.has(String(f.id)));
      return [];
    }
    if (sql.startsWith("INSERT INTO code_generations")) {
      const row = {
        id: params[0],
        project_id: params[1],
        user_id: params[2],
        target: params[3],
        approved_snapshot_id: params[4],
        approved_revision: params[5],
        approved_design_hash: params[6],
        generated_code_version: params[7],
        file_count: params[8],
        status: params[9],
        error_message: params[10],
        generated_at: params[11],
      };
      const idx = target.code_generations.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.code_generations[idx] = row;
      else target.code_generations.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM code_generations")) {
      if (sql.includes("WHERE project_id = $1")) {
        return target.code_generations
          .filter((r) => r.project_id === params[0])
          .sort((a, b) => String(b.generated_at).localeCompare(String(a.generated_at)))
          .map((r) => structuredClone(r));
      }
      return [...target.code_generations].map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM code_generations WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.code_generations = target.code_generations.filter((c) => keep.has(String(c.id)));
      return [];
    }
    if (sql.startsWith("INSERT INTO design_systems")) {
      const row = {
        id: params[0],
        project_id: params[1],
        user_id: params[2],
        design_version_hash: params[3],
        pages_analyzed: params[4],
        consistency_score: params[5],
        issue_count: params[6],
        snapshot_json: cloneJsonParam(params[7]),
        analyzed_at: params[8],
      };
      const idx = target.design_systems.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.design_systems[idx] = row;
      else target.design_systems.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("SELECT * FROM design_systems")) {
      if (sql.includes("WHERE project_id = $1")) {
        return target.design_systems
          .filter((r) => r.project_id === params[0])
          .sort((a, b) => String(b.analyzed_at).localeCompare(String(a.analyzed_at)))
          .map((r) => structuredClone(r));
      }
      return [...target.design_systems].map((r) => structuredClone(r));
    }
    if (sql.startsWith("DELETE FROM design_systems WHERE NOT")) {
      const keep = new Set(params[0] as string[]);
      target.design_systems = target.design_systems.filter((d) => keep.has(String(d.id)));
      return [];
    }

    const handleSimpleTable = (
      table: Exclude<keyof MockTableStore, "migrations">,
      idField = "id",
      sortField?: string,
    ): Record<string, unknown>[] | null => {
      if (sql.startsWith(`SELECT * FROM ${table}`)) {
        let rows = [...target[table]];
        if (sql.includes("WHERE project_id = $1")) {
          rows = rows.filter((r) => r.project_id === params[0]);
        } else if (sql.includes("WHERE id = $1")) {
          rows = rows.filter((r) => r.id === params[0]);
        } else if (sql.includes("WHERE token_hash = $1")) {
          rows = rows.filter((r) => r.token_hash === params[0]);
        } else if (sql.includes("WHERE user_id = $1")) {
          rows = rows.filter((r) => r.user_id === params[0]);
        }
        if (sortField) {
          rows.sort((a, b) => String(b[sortField] ?? "").localeCompare(String(a[sortField] ?? "")));
        }
        return rows.map((r) => structuredClone(r));
      }
      if (sql.startsWith(`DELETE FROM ${table} WHERE NOT`)) {
        const keep = new Set(params[0] as string[]);
        target[table] = target[table].filter((r) => keep.has(String(r[idField])));
        return [];
      }
      return null;
    };

    for (const [tbl, sortKey] of [
      ["project_members", "created_at"],
      ["project_invitations", "created_at"],
      ["comment_threads", "updated_at"],
      ["comments", "created_at"],
      ["review_requests", "updated_at"],
      ["review_decisions", "decided_at"],
      ["activity_events", "created_at"],
      ["share_links", "created_at"],
      ["launch_readiness_reports", "generated_at"],
      ["final_launch_approvals", "approved_at"],
    ] as const) {
      if (sql.startsWith(`SELECT * FROM ${tbl}`) || sql.startsWith(`DELETE FROM ${tbl}`)) {
        const res = handleSimpleTable(tbl, "id", sortKey);
        if (res !== null) return res;
      }
    }

    if (sql.startsWith("INSERT INTO project_members")) {
      const row = { id: params[0], project_id: params[1], user_id: params[2], email: params[3], name: params[4], avatar_url: params[5], role: params[6], status: params[7], invited_by_user_id: params[8], joined_at: params[9], created_at: params[10], updated_at: params[11] };
      const idx = target.project_members.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.project_members[idx] = row;
      else target.project_members.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("INSERT INTO project_invitations")) {
      const row = { id: params[0], project_id: params[1], email: params[2], role: params[3], token_hash: params[4], status: params[5], invited_by_user_id: params[6], invited_by_name: params[7], expires_at: params[8], accepted_at: params[9], accepted_by_user_id: params[10], created_at: params[11] };
      const idx = target.project_invitations.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.project_invitations[idx] = row;
      else target.project_invitations.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("UPDATE project_invitations")) {
      const idx = target.project_invitations.findIndex((r) => r.id === params[0]);
      if (idx < 0) return [];
      target.project_invitations[idx] = { ...target.project_invitations[idx], status: params[1], ...(params[2] ? { accepted_at: params[2] } : {}), ...(params[3] ? { accepted_by_user_id: params[3] } : {}) };
      return [structuredClone(target.project_invitations[idx]!)];
    }
    if (sql.startsWith("INSERT INTO comment_threads")) {
      const row = { id: params[0], project_id: params[1], target_type: params[2], target_label: params[3], issue_id: params[4], element_id: params[5], page_id: params[6], version_id: params[7], is_blocking: params[8], status: params[9], created_by_user_id: params[10], created_by_name: params[11], created_at: params[12], updated_at: params[13], resolved_at: params[14], resolved_by_user_id: params[15], resolved_by_name: params[16] };
      const idx = target.comment_threads.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.comment_threads[idx] = row;
      else target.comment_threads.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("UPDATE comment_threads")) {
      const idx = target.comment_threads.findIndex((r) => r.id === params[0]);
      if (idx < 0) return [];
      target.comment_threads[idx] = { ...target.comment_threads[idx], status: params[1], updated_at: params[2], resolved_at: params[3], resolved_by_user_id: params[4], resolved_by_name: params[5] };
      return [structuredClone(target.comment_threads[idx]!)];
    }
    if (sql.startsWith("INSERT INTO comments")) {
      const row = { id: params[0], thread_id: params[1], project_id: params[2], author_user_id: params[3], author_name: params[4], author_email: params[5], author_role: params[6], body: params[7], mentions_json: cloneJsonParam(params[8]), created_at: params[9], updated_at: params[10] };
      target.comments.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("INSERT INTO review_requests")) {
      const row = { id: params[0], project_id: params[1], status: params[2], title: params[3], notes: params[4], requested_by_user_id: params[5], requested_by_name: params[6], reviewer_user_id: params[7], reviewer_name: params[8], reviewer_email: params[9], target_snapshot_id: params[10], target_revision: params[11], validated_score_at_request: params[12], requested_at: params[13], updated_at: params[14], latest_decision_id: params[15] };
      const idx = target.review_requests.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.review_requests[idx] = row;
      else target.review_requests.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("INSERT INTO review_decisions")) {
      const row = { id: params[0], review_request_id: params[1], project_id: params[2], decision: params[3], reviewer_user_id: params[4], reviewer_name: params[5], rationale: params[6], decided_at: params[7] };
      target.review_decisions.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("INSERT INTO activity_events")) {
      const row = { id: params[0], project_id: params[1], actor_user_id: params[2], actor_name: params[3], actor_role: params[4], event_type: params[5], summary: params[6], metadata_json: cloneJsonParam(params[7]), created_at: params[8] };
      target.activity_events.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("INSERT INTO share_links")) {
      const row = { id: params[0], project_id: params[1], token_hash: params[2], token_preview: params[3], scope: params[4], include_comments: params[5], label: params[6], created_by_user_id: params[7], created_by_name: params[8], expires_at: params[9], revoked_at: params[10], revoked_by_user_id: params[11], created_at: params[12] };
      const idx = target.share_links.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.share_links[idx] = row;
      else target.share_links.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("UPDATE share_links")) {
      const idx = target.share_links.findIndex((r) => r.id === params[0]);
      if (idx < 0) return [];
      target.share_links[idx] = { ...target.share_links[idx], revoked_at: params[1], revoked_by_user_id: params[2] };
      return [structuredClone(target.share_links[idx]!)];
    }
    if (sql.startsWith("INSERT INTO launch_readiness_reports")) {
      const row = { id: params[0], project_id: params[1], readiness_score: params[2], report_json: cloneJsonParam(params[3]), generated_at: params[4] };
      const idx = target.launch_readiness_reports.findIndex((r) => r.id === row.id);
      if (idx >= 0) target.launch_readiness_reports[idx] = row;
      else target.launch_readiness_reports.push(row);
      return [structuredClone(row)];
    }
    if (sql.startsWith("INSERT INTO final_launch_approvals")) {
      const row = { id: params[0], project_id: params[1], readiness_report_id: params[2], approved_by_user_id: params[3], approved_by_name: params[4], approved_at: params[5], approved_revision: params[6], approved_snapshot_id: params[7], decision: params[8], owner_override_reason: params[9] };
      const idx = target.final_launch_approvals.findIndex((r) => r.project_id === row.project_id || r.id === row.id);
      if (idx >= 0) target.final_launch_approvals[idx] = row;
      else target.final_launch_approvals.push(row);
      return [structuredClone(row)];
    }

    throw new Error(`Unhandled SQL in test mock: ${sql}`);
  }

  const executor: PostgresQueryExecutor = {
    async query<T extends Record<string, unknown> = Record<string, unknown>>(
      text: string,
      params: unknown[] = [],
    ): Promise<T[]> {
      return runSingleQuery(store, tablesCreated, indexesCreated, text, params) as T[];
    },

    async transaction<T extends Record<string, unknown> = Record<string, unknown>>(
      buildQueries: (tx: PostgresQueryTransaction) => PostgresQueuedQuery<T>[],
    ): Promise<T[][]> {
      txCount += 1;
      const queued = buildQueries({
        query<R extends Record<string, unknown> = Record<string, unknown>>(
          text: string,
          params: unknown[] = [],
        ): PostgresQueuedQuery<R> {
          return { text, params };
        },
      }) as Array<{ text: string; params?: unknown[] }>;

      const snapshotStore = structuredClone(store);
      const snapshotTables = new Set(tablesCreated);
      const snapshotIndexes = new Set(indexesCreated);
      try {
        const results: T[][] = [];
        for (const q of queued) {
          results.push(
            runSingleQuery(snapshotStore, snapshotTables, snapshotIndexes, q.text, q.params ?? []) as T[],
          );
        }
        // Commit
        Object.assign(store, snapshotStore);
        tablesCreated.clear();
        snapshotTables.forEach((t) => tablesCreated.add(t));
        indexesCreated.clear();
        snapshotIndexes.forEach((i) => indexesCreated.add(i));
        return results;
      } catch (err) {
        // Automatic rollback by keeping original store intact
        throw err;
      }
    },
  };

  return {
    executor,
    tablesCreated,
    indexesCreated,
    executedQueries,
    transactionCount: () => txCount,
    store,
  };
}

function withEnv<T>(
  updates: Record<string, string | undefined>,
  fn: () => Promise<T> | T,
): Promise<T> | T {
  const previous = new Map<string, string | undefined>();
  for (const [key, val] of Object.entries(updates)) {
    previous.set(key, process.env[key]);
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }

  const restore = () => {
    for (const [key, val] of previous.entries()) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  };

  try {
    const res = fn();
    if (res instanceof Promise) {
      return res.finally(restore);
    }
    restore();
    return res;
  } catch (err) {
    restore();
    throw err;
  }
}

describe("Neon PostgreSQL storage adapter and repositories", () => {
  it("initializes all schema tables idempotently without duplicating demo user or deleting real users", async () => {
    const mock = createFakePostgresExecutor();
    const adapter = new PostgresStorageAdapter(mock.executor);
    const db = new GocaraDatabase(adapter);

    // Concurrent cold-start init calls share initialization cleanly
    await Promise.all([db.init(), db.init(), db.init()]);

    assert.ok(mock.tablesCreated.has("_schema_migrations"));
    for (const table of [
      "users",
      "projects",
      "design_inputs",
      "audits",
      "issues",
      "versions",
      "editor_documents",
      "certificates",
      "beta_feedbacks",
      "beta_events",
      "user_sessions",
      "app_visits",
    ]) {
      assert.ok(mock.tablesCreated.has(table), `Missing table ${table}`);
    }
    assert.equal(mock.store.migrations.length, 1);
    assert.equal(mock.store.migrations[0]?.version, POSTGRES_SCHEMA_MIGRATION_VERSION);
    assert.equal(mock.store.users.length, 1);
    assert.equal(mock.store.users[0]?.email, "demo@gocara.design");
    assert.equal(mock.store.projects.length, 3);
    assert.equal(mock.store.editor_documents.length, 1);

    // Create a real production user, then initialize from a fresh instance simulating cold start
    await db.users.create({
      id: "usr-prod-1",
      email: "founder@gocara.design",
      name: "Founder",
      passwordHash: "hash-prod",
      createdAt: "2026-12-18T10:00:00.000Z",
      isGuest: false,
    });

    const coldStartDb = new GocaraDatabase(new PostgresStorageAdapter(mock.executor));
    await coldStartDb.init();
    await coldStartDb.init();

    const users = await coldStartDb.users.list();
    assert.equal(users.filter((u) => u.email === "demo@gocara.design").length, 1);
    assert.equal(users.some((u) => u.id === "usr-prod-1"), true);
    assert.equal(mock.store.migrations.length, 1);
  });

  it("supports full CRUD and cross-instance reads across all PostgreSQL repositories", async () => {
    const mock = createFakePostgresExecutor();
    const dbInstance1 = new GocaraDatabase(new PostgresStorageAdapter(mock.executor));
    const dbInstance2 = new GocaraDatabase(new PostgresStorageAdapter(mock.executor));
    await dbInstance1.init();

    // Users create/find/update/delete
    const createdUser = await dbInstance1.users.create({
      id: "usr-pg-1",
      email: "PG.User@Example.com",
      name: "Postgres User",
      passwordHash: "pbkdf2$hash",
      createdAt: "2026-12-18T11:00:00.000Z",
      isGuest: false,
    });
    assert.equal(createdUser.email, "pg.user@example.com");
    assert.equal((await dbInstance2.users.findByEmail("PG.USER@example.com"))?.id, "usr-pg-1");

    const updatedUser = await dbInstance2.users.update("usr-pg-1", {
      name: "Updated PG User",
      email: "updated.pg@example.com",
    });
    assert.equal(updatedUser?.name, "Updated PG User");
    assert.equal((await dbInstance1.users.findById("usr-pg-1"))?.email, "updated.pg@example.com");

    await assert.rejects(
      () =>
        dbInstance1.users.create({
          id: "usr-pg-dup",
          email: "updated.pg@example.com",
          name: "Dup",
          passwordHash: "hash",
          createdAt: "2026-12-18T11:01:00.000Z",
        }),
      /Email is already registered/,
    );

    // Projects preserve ownerId
    await dbInstance1.projects.create({
      id: "proj-pg-1",
      name: "Neon App",
      initial: "N",
      type: "WEBSITE",
      status: "In progress",
      updated: "Just now",
      tone: "lilac",
      ownerId: "usr-pg-1",
      tags: ["saas", "landing"],
      createdAt: "2026-12-18T11:05:00.000Z",
      updatedAt: "2026-12-18T11:05:00.000Z",
    });
    const owned = await dbInstance2.projects.findByOwner("usr-pg-1");
    assert.equal(owned.length, 1);
    assert.equal(owned[0]?.ownerId, "usr-pg-1");
    assert.deepEqual(owned[0]?.tags, ["saas", "landing"]);

    // Design inputs
    await dbInstance1.designInputs.create({
      id: "inp-pg-1",
      projectId: "proj-pg-1",
      kind: "website",
      status: "ready",
      website: { url: "https://example.com" },
      createdAt: "2026-12-18T11:06:00.000Z",
    });
    assert.equal((await dbInstance2.designInputs.findByProjectId("proj-pg-1"))[0]?.website?.url, "https://example.com");

    // Audits + Issues preserve inputSource / userId + atomic transaction saveIssues/delete
    await dbInstance1.audits.create({
      id: "aud-pg-1",
      projectId: "proj-pg-1",
      inputIds: ["inp-pg-1"],
      inputSource: "website-capture",
      userId: "usr-pg-1",
      status: "complete",
      issueIds: ["iss-pg-1"],
      recommendationIds: [],
      score: {
        overall: 86,
        categories: { "color-contrast": 80, typography: 90 },
        scale: { min: 0, max: 100 },
      },
      createdAt: "2026-12-18T11:07:00.000Z",
      completedAt: "2026-12-18T11:08:00.000Z",
    });
    await dbInstance1.audits.saveIssues([
      {
        id: "iss-pg-1",
        auditId: "aud-pg-1",
        category: "color-contrast",
        severity: "high",
        title: "Low contrast CTA",
        summary: "Contrast below 4.5:1",
        problem: "White on light grey",
        whyItMatters: "Hurts readability",
        createdAt: "2026-12-18T11:07:30.000Z",
      },
    ]);
    const loadedAudit = await dbInstance2.audits.findById("aud-pg-1");
    assert.equal(loadedAudit?.inputSource, "website-capture");
    assert.equal(loadedAudit?.userId, "usr-pg-1");
    assert.equal(loadedAudit?.score?.overall, 86);
    assert.equal((await dbInstance2.audits.findIssuesByAuditId("aud-pg-1")).length, 1);

    // Versions + EditorDocuments
    await dbInstance1.versions.create({
      id: "ver-pg-1",
      projectId: "proj-pg-1",
      label: "v1",
      source: "improvement",
      score: 86,
      createdAt: "2026-12-18T11:09:00.000Z",
    });
    await dbInstance1.versions.saveEditorDocument({
      id: "doc-pg-1",
      projectId: "proj-pg-1",
      versionId: "ver-pg-1",
      width: 1440,
      height: 900,
      backgroundColor: "#ffffff",
      elements: [{ id: "el-1", type: "text", x: 0, y: 0, width: 100, height: 30, text: "Hello" }],
      updatedAt: "2026-12-18T11:09:30.000Z",
    });
    const doc = await dbInstance2.versions.findEditorDocumentByVersionId("ver-pg-1");
    assert.equal(doc?.elements[0]?.text, "Hello");

    // Certificates
    await dbInstance1.certificates.create({
      certificateId: "cert-pg-1",
      projectId: "proj-pg-1",
      projectName: "Neon App",
      auditedUrl: "https://example.com",
      issuedAt: "2026-12-18T11:10:00.000Z",
      validatedAt: "2026-12-18T11:10:00.000Z",
      isValidated: true,
      baselineScore: 72,
      currentScore: 91,
      resolvedCount: 2,
      totalIssuesCount: 2,
      resolvedIssues: [{ id: "iss-pg-1", title: "Low contrast CTA" }],
      originalDesignHash: "hash-orig-1",
      approvedSnapshotId: "snap-1",
      approvedRevision: 1,
      signature: "sig-1",
      version: 1,
      issuerUserId: "usr-pg-1",
    });
    assert.equal(
      (await dbInstance2.certificates.findBySnapshot("proj-pg-1", "snap-1", 1, "hash-orig-1"))?.certificateId,
      "cert-pg-1",
    );

    // Beta feedback and events through BetaService
    const betaService = new BetaService(dbInstance1);
    const savedFeedback = await betaService.submitFeedback({
      type: "bug",
      message: "Postgres persistence works across instances",
      userId: "usr-pg-1",
      userEmail: "updated.pg@example.com",
      route: "/projects/proj-pg-1",
    });
    const fetchedFeedback = await dbInstance2.beta.listFeedback();
    assert.equal(fetchedFeedback[0]?.id, savedFeedback.id);
    assert.equal((await dbInstance2.beta.listEvents())[0]?.event, "feedback_submitted");

    // Session activity + logout preservation
    await dbInstance1.userSessions.recordLogin({
      sessionId: "sess-pg-1",
      userId: "usr-pg-1",
      userEmail: "updated.pg@example.com",
      userName: "Updated PG User",
      loginAt: "2026-12-18T11:11:00.000Z",
    });
    await dbInstance2.userSessions.touchActivity({
      sessionId: "sess-pg-1",
      userId: "usr-pg-1",
      activeAt: "2026-12-18T11:12:00.000Z",
    });
    await dbInstance1.userSessions.recordLogout("sess-pg-1", "2026-12-18T11:13:00.000Z");
    const sessions = await dbInstance2.userSessions.list();
    assert.equal(sessions[0]?.logoutAt, "2026-12-18T11:13:00.000Z");

    // Visits persist & deduplicate by bucketKey
    await dbInstance1.appVisits.recordVisit({
      id: "vis-pg-1",
      visitorKey: "visitor-a",
      path: "/",
      seenAt: "2026-12-18T11:14:00.000Z",
      bucketKey: "visitor-a:100",
    });
    await dbInstance2.appVisits.recordVisit({
      id: "vis-pg-2",
      visitorKey: "visitor-a",
      path: "/home",
      userId: "usr-pg-1",
      seenAt: "2026-12-18T11:15:00.000Z",
      bucketKey: "visitor-a:100",
    });
    const visits = await dbInstance2.appVisits.list();
    assert.equal(visits.length, 1);
    assert.equal(visits[0]?.userId, "usr-pg-1");

    // Deletes cascade cleanly and user deletion removes user
    assert.equal(await dbInstance1.audits.delete("aud-pg-1"), true);
    assert.equal((await dbInstance2.audits.findIssuesByAuditId("aud-pg-1")).length, 0);
    assert.equal(await dbInstance1.versions.delete("ver-pg-1"), true);
    assert.equal(await dbInstance2.versions.findEditorDocumentByVersionId("ver-pg-1"), null);
    assert.equal(await dbInstance1.users.delete("usr-pg-1"), true);
    assert.equal(await dbInstance2.users.findById("usr-pg-1"), null);
  });

  it("satisfies StorageAdapter read/write/update contract and sanitizes error messages", async () => {
    const mock = createFakePostgresExecutor();
    const adapter = new PostgresStorageAdapter(mock.executor);

    await adapter.update((data) => {
      data.projects.push({
        id: "proj-via-adapter",
        name: "Via Adapter",
        initial: "V",
        type: "WEBSITE",
        status: "Draft",
        updated: "Now",
        tone: "mint",
        createdAt: "2026-12-18T12:00:00.000Z",
        updatedAt: "2026-12-18T12:00:00.000Z",
      });
    });

    const snapshot = await adapter.read();
    assert.equal(snapshot.projects.some((p) => p.id === "proj-via-adapter"), true);

    const sanitized = sanitizeDatabaseErrorMessage(
      new Error(
        "connect failed for postgresql://neon_user:supersecret@ep-cool-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
      ),
    );
    assert.equal(sanitized.includes("supersecret"), false);
    assert.equal(sanitized.includes("postgresql://"), false);
    assert.ok(sanitized.includes("[redacted-db-url]"));

    // Verify all bootstrap DDL uses safe parameterized / static statements
    assert.ok(POSTGRES_BOOTSTRAP_STATEMENTS.length >= 13);
    assert.ok(mock.executedQueries.every((q) => !q.text.includes("DROP TABLE") && !q.text.includes("TRUNCATE")));
  });

  it("selects memory when GOCARA_DB_MEMORY=true, postgres when DATABASE_URL is set, and JSON fallback when absent", () => {
    // 1. GOCARA_DB_MEMORY=true overrides DATABASE_URL
    withEnv(
      {
        GOCARA_DB_MEMORY: "true",
        DATABASE_URL: "postgresql://example:placeholder@localhost:5432/gocara",
      },
      () => {
        const db = getDatabase({ forceNew: true });
        assert.ok(db.adapter instanceof MemoryStorageAdapter);
      },
    );

    // 2. DATABASE_URL selects PostgresStorageAdapter when memory mode is false
    withEnv(
      {
        GOCARA_DB_MEMORY: "false",
        DATABASE_URL: "postgresql://example:placeholder@localhost:5432/gocara",
      },
      () => {
        const db = getDatabase({ forceNew: true });
        assert.ok(db.adapter instanceof PostgresStorageAdapter);
      },
    );

    // 3. JSON fallback when DATABASE_URL is absent
    withEnv(
      {
        GOCARA_DB_MEMORY: undefined,
        DATABASE_URL: undefined,
      },
      () => {
        const db = getDatabase({ forceNew: true });
        assert.ok(db.adapter instanceof JsonFileStorageAdapter);
      },
    );

    // 4. Explicit test filePath selects JsonFileStorageAdapter even when DATABASE_URL exists
    withEnv(
      {
        GOCARA_DB_MEMORY: "false",
        DATABASE_URL: "postgresql://example:placeholder@localhost:5432/gocara",
      },
      () => {
        const customPath = ".tmp-explicit-selection/custom-gocara.json";
        const db = getDatabase({ forceNew: true, filePath: customPath });
        assert.ok(db.adapter instanceof JsonFileStorageAdapter);
        assert.equal(db.adapter.getResolvedPath(), path.resolve(customPath));
      },
    );
  });

  it("simulates end-to-end cross-instance auth, admin, projects, audits, feedback, and analytics over shared PostgreSQL", async () => {
    const mock = createFakePostgresExecutor();
    const dbA = new GocaraDatabase(new PostgresStorageAdapter(mock.executor));
    const dbB = new GocaraDatabase(new PostgresStorageAdapter(mock.executor));

    const storeA = new InMemoryUserStore(dbA.users);
    const storeB = new InMemoryUserStore(dbB.users);
    const authA = new AuthService(storeA);
    const authB = new AuthService(storeB);
    const projectsA = new ProjectService(dbA);
    const projectsB = new ProjectService(dbB);
    const betaA = new BetaService(dbA);

    const OWNER_SUB = "108888888888888888888";
    const nowMs = Date.now();

    await withEnv(
      {
        GOCARA_DB_MEMORY: "false",
        DATABASE_URL: "postgresql://example:placeholder@localhost:5432/gocara",
        GOCARA_ADMIN_GOOGLE_SUB: OWNER_SUB,
      },
      async () => {
        // 1. Instance A: Google OAuth admin sign-in + email/password signup + transient user for update/delete check
        const googleLogin = await authA.signInWithVerifiedOAuth({
          email: "gocara.design@gmail.com",
          name: "Gocara Owner",
          provider: "google",
          providerAccountId: OWNER_SUB,
        });
        assert.equal(googleLogin.status, "authenticated");
        if (googleLogin.status !== "authenticated") return;

        const passwordSignup = await authA.signUp({
          email: "cross.designer@example.com",
          password: "StrongPassword123!",
          name: "Cross Designer",
        });
        assert.equal(passwordSignup.status, "authenticated");
        if (passwordSignup.status !== "authenticated") return;

        const disposableSignup = await authA.signUp({
          email: "temp.delete@example.com",
          password: "StrongPassword123!",
          name: "Temp User",
        });
        assert.equal(disposableSignup.status, "authenticated");
        if (disposableSignup.status !== "authenticated") return;

        // Instance B verifies password login & stateless Google session against authoritative Postgres users
        const loginOnB = await authB.signIn({
          email: "cross.designer@example.com",
          password: "StrongPassword123!",
        });
        assert.equal(loginOnB.status, "authenticated");

        const verifiedAdminOnB = await authB.verifySession(googleLogin.sessionToken);
        assert.ok(verifiedAdminOnB !== null);
        assert.equal(verifiedAdminOnB.user.id, googleLogin.user.id);
        assert.equal(evaluateAdminRouteAccess("/admin", verifiedAdminOnB).allowed, true);

        // User update & deletion on A propagate immediately to B
        await storeA.updateUser(passwordSignup.user.id, { name: "Updated Cross Designer" });
        assert.equal(
          (await storeB.getUserByEmail("cross.designer@example.com"))?.name,
          "Updated Cross Designer",
        );

        await storeA.deleteUser(disposableSignup.user.id);
        assert.equal(await storeB.getUserById(disposableSignup.user.id), null);
        assert.equal(await storeB.getUserByEmail("temp.delete@example.com"), null);

        // 2. Instance A creates owner-scoped project -> Instance B lists & updates only for owner
        const ownedProject = await projectsA.createProject({
          name: "Cross Instance Site",
          type: "WEBSITE",
          ownerId: passwordSignup.user.id,
        });
        const ownerProjectsOnB = await projectsB.listProjects({ ownerId: passwordSignup.user.id });
        const otherProjectsOnB = await projectsB.listProjects({ ownerId: googleLogin.user.id });
        assert.equal(ownerProjectsOnB.some((p) => p.id === ownedProject.id), true);
        assert.equal(otherProjectsOnB.some((p) => p.id === ownedProject.id), false);

        // 3. Instance A persists designInput + audit + issues -> Instance B retrieves complete records
        const createdAt = new Date(nowMs - 60_000).toISOString();
        await dbA.designInputs.create({
          id: "inp-cross-1",
          projectId: ownedProject.id,
          kind: "website",
          status: "ready",
          source: "website-capture",
          website: { url: "https://example.org" },
          createdAt,
        });
        await dbA.audits.create({
          id: "aud-cross-1",
          projectId: ownedProject.id,
          inputIds: ["inp-cross-1"],
          inputSource: "website-capture",
          userId: passwordSignup.user.id,
          status: "complete",
          score: {
            overall: 88,
            categories: { "color-contrast": 84, typography: 92 },
            scale: { min: 0, max: 100 },
          },
          issueIds: ["iss-cross-1"],
          recommendationIds: ["rec-cross-1"],
          provider: "dual-axis-local",
          createdAt,
          completedAt: new Date(nowMs - 50_000).toISOString(),
        });
        await dbA.audits.saveIssues([
          {
            id: "iss-cross-1",
            auditId: "aud-cross-1",
            category: "color-contrast",
            severity: "high",
            title: "Button text contrast too low",
            summary: "Contrast ratio below 4.5:1",
            problem: "Light grey text on white button",
            whyItMatters: "Reduces CTA legibility",
            createdAt,
          },
        ]);

        const auditOnB = await dbB.audits.findById("aud-cross-1");
        const issuesOnB = await dbB.audits.findIssuesByAuditId("aud-cross-1");
        assert.equal(auditOnB?.projectId, ownedProject.id);
        assert.equal(auditOnB?.userId, passwordSignup.user.id);
        assert.equal(auditOnB?.inputSource, "website-capture");
        assert.deepEqual(auditOnB?.recommendationIds, ["rec-cross-1"]);
        assert.equal(issuesOnB.length, 1);
        assert.equal(issuesOnB[0]?.id, "iss-cross-1");

        // 4. Instance A records beta feedback + suggestion -> Instance B Admin reads via repositories
        await betaA.submitFeedback({
          type: "bug",
          message: "Cross-instance feedback persisted",
          userId: passwordSignup.user.id,
          userEmail: passwordSignup.user.email,
          userName: "Updated Cross Designer",
          route: `/projects/${ownedProject.id}`,
        });
        await betaA.submitFeedback({
          type: "feature-request",
          message: "Cross-instance suggestion persisted",
          userId: passwordSignup.user.id,
          userEmail: passwordSignup.user.email,
          userName: "Updated Cross Designer",
          route: "/projects",
        });

        // 5. Instance A records login, heartbeat, and deduplicated visits -> Instance B Admin aggregates
        const designerSession = (await authA.verifySession(passwordSignup.sessionToken))!;
        await recordUserLoginActivity(designerSession, dbA, nowMs - 120_000);
        await recordUserHeartbeat(designerSession, dbA, nowMs - 30_000);
        await recordAppVisit({ visitorKey: "vis-cross-1", path: "/", nowMs: nowMs - 40_000 }, dbA);
        await recordAppVisit({ visitorKey: "vis-cross-1", path: "/home", nowMs: nowMs - 10_000 }, dbA);
        await recordAppVisit({ visitorKey: "vis-cross-admin", path: "/admin", nowMs }, dbA);

        const [overviewOnB, activityRowsOnB, fbOnB, suggOnB, recentActOnB, protectedLoad] =
          await Promise.all([
            getAdminOverview(dbB, nowMs),
            getAdminUserActivity(dbB, nowMs),
            getAdminFeedback(dbB),
            getAdminSuggestions(dbB),
            getAdminActivity(dbB, 15),
            loadProtectedAdminDashboard({
              getSessionFn: async () => verifiedAdminOnB,
              db: dbB,
              nowMs,
            }),
          ]);

        assert.equal(overviewOnB.persistenceMode, "postgres");
        assert.equal(overviewOnB.totalSignups, 2);
        assert.equal(overviewOnB.totalVisits, 1);
        assert.equal(overviewOnB.activeNow, 1);
        assert.equal(overviewOnB.auditsRun.all, 1);
        assert.equal(overviewOnB.inputTypeSplit.websiteUrl.count, 1);
        assert.equal(activityRowsOnB.users.find((u) => u.email === "cross.designer@example.com")?.status, "online");

        assert.equal(fbOnB.total, 1);
        assert.equal(fbOnB.feedback[0]?.userEmail, "cross.designer@example.com");
        assert.equal(suggOnB.total, 1);
        assert.equal(suggOnB.suggestions[0]?.message, "Cross-instance suggestion persisted");
        assert.equal(recentActOnB.total, 4);
        assert.equal(protectedLoad.status, "authorized");
      },
    );
  });
});
