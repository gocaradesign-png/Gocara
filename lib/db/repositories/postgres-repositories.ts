import type {
  AuditRepository,
  BetaRepository,
  CertificateRepository,
  CodeGenerationRepository,
  DesignInputRepository,
  DesignSystemRepository,
  FigmaSyncRepository,
  ProjectRepository,
  SessionActivityRepository,
  UserRepository,
  VersionRepository,
  VisitRepository,
} from "../interfaces.ts";
import {
  isPostgresUniqueViolation,
  mapAppVisitRow,
  mapAuditRow,
  mapBetaEventRow,
  mapBetaFeedbackRow,
  mapCertificateRow,
  mapCodeGenerationRow,
  mapDesignInputRow,
  mapDesignSystemRow,
  mapEditorDocumentRow,
  mapFigmaSyncRow,
  mapIssueRow,
  mapProjectRow,
  mapUserRow,
  mapUserSessionRow,
  mapVersionRow,
  PostgresStorageAdapter,
  wrapSafeDatabaseError,
} from "../postgres-storage.ts";
import type { CodeGenerationRecord } from "../../domain/code-generation.ts";
import type { DesignSystemRecord } from "../../domain/design-system.ts";
import type { FigmaSyncRecord } from "../../domain/figma.ts";
import type {
  AppVisitRecord,
  AuditIssueRecord,
  AuditRecord,
  BetaFeedbackRecord,
  BetaUsageEventRecord,
  CertificateRecord,
  DesignInputRecord,
  EditorDocumentRecord,
  ProjectRecord,
  UserRecord,
  UserSessionActivityRecord,
  VersionRecord,
} from "../schema.ts";

export class PostgresUserRepository implements UserRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<UserRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM users WHERE id = $1 LIMIT 1`,
        [id],
      );
      return rows[0] ? mapUserRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find user by ID");
    }
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    if (!email) return null;
    await this.adapter.ensureInitialized();
    const normalized = email.trim().toLowerCase();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [normalized],
      );
      return rows[0] ? mapUserRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find user by email");
    }
  }

  async create(user: UserRecord): Promise<UserRecord> {
    await this.adapter.ensureInitialized();
    const normalizedEmail = user.email.trim().toLowerCase();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO users (id, email, name, password_hash, avatar_url, created_at, is_guest)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          user.id,
          normalizedEmail,
          user.name,
          user.passwordHash,
          user.avatarUrl ?? null,
          user.createdAt,
          Boolean(user.isGuest),
        ],
      );
      return mapUserRow(rows[0]!);
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new Error("Email is already registered");
      }
      throw wrapSafeDatabaseError(err, "Failed to create user");
    }
  }

  async update(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null> {
    await this.adapter.ensureInitialized();
    const existing = await this.findById(id);
    if (!existing) return null;

    const nextEmail =
      updates.email !== undefined ? updates.email.trim().toLowerCase() : existing.email;
    const merged: UserRecord = {
      ...existing,
      ...updates,
      email: nextEmail,
      id,
    };

    try {
      const rows = await this.adapter.executor.query(
        `UPDATE users
         SET email = $2,
             name = $3,
             password_hash = $4,
             avatar_url = $5,
             created_at = $6,
             is_guest = $7
         WHERE id = $1
         RETURNING *`,
        [
          id,
          merged.email,
          merged.name,
          merged.passwordHash,
          merged.avatarUrl ?? null,
          merged.createdAt,
          Boolean(merged.isGuest),
        ],
      );
      return rows[0] ? mapUserRow(rows[0]) : null;
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new Error("Email is already registered");
      }
      throw wrapSafeDatabaseError(err, "Failed to update user");
    }
  }

  async delete(id: string): Promise<boolean> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `DELETE FROM users WHERE id = $1 RETURNING id`,
        [id],
      );
      return rows.length > 0;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to delete user");
    }
  }

  async list(): Promise<UserRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM users ORDER BY created_at ASC`,
      );
      return rows.map(mapUserRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list users");
    }
  }
}

export class PostgresProjectRepository implements ProjectRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<ProjectRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM projects WHERE id = $1 LIMIT 1`,
        [id],
      );
      return rows[0] ? mapProjectRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find project");
    }
  }

  async findByOwner(ownerId: string): Promise<ProjectRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM projects WHERE owner_id = $1 ORDER BY created_at ASC`,
        [ownerId],
      );
      return rows.map(mapProjectRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find owner projects");
    }
  }

  async create(project: ProjectRecord): Promise<ProjectRecord> {
    await this.adapter.ensureInitialized();
    const now = new Date().toISOString();
    const record: ProjectRecord = {
      ...project,
      createdAt: project.createdAt || now,
      updatedAt: project.updatedAt || now,
    };

    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO projects (id, name, initial, type, status, updated, tone, description, owner_id, created_at, updated_at, tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
         RETURNING *`,
        [
          record.id,
          record.name,
          record.initial,
          record.type,
          record.status,
          record.updated,
          record.tone,
          record.description ?? null,
          record.ownerId ?? null,
          record.createdAt,
          record.updatedAt,
          record.tags ? JSON.stringify(record.tags) : null,
        ],
      );
      return mapProjectRow(rows[0]!);
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new Error(`Project with ID '${project.id}' already exists`);
      }
      throw wrapSafeDatabaseError(err, "Failed to create project");
    }
  }

  async update(id: string, updates: Partial<ProjectRecord>): Promise<ProjectRecord | null> {
    await this.adapter.ensureInitialized();
    const existing = await this.findById(id);
    if (!existing) return null;

    const merged: ProjectRecord = {
      ...existing,
      ...updates,
      id,
      updatedAt: new Date().toISOString(),
    };

    try {
      const rows = await this.adapter.executor.query(
        `UPDATE projects
         SET name = $2,
             initial = $3,
             type = $4,
             status = $5,
             updated = $6,
             tone = $7,
             description = $8,
             owner_id = $9,
             created_at = $10,
             updated_at = $11,
             tags = $12::jsonb
         WHERE id = $1
         RETURNING *`,
        [
          id,
          merged.name,
          merged.initial,
          merged.type,
          merged.status,
          merged.updated,
          merged.tone,
          merged.description ?? null,
          merged.ownerId ?? null,
          merged.createdAt,
          merged.updatedAt,
          merged.tags ? JSON.stringify(merged.tags) : null,
        ],
      );
      return rows[0] ? mapProjectRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to update project");
    }
  }

  async delete(id: string): Promise<boolean> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `DELETE FROM projects WHERE id = $1 RETURNING id`,
        [id],
      );
      return rows.length > 0;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to delete project");
    }
  }

  async list(): Promise<ProjectRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM projects ORDER BY created_at ASC`,
      );
      return rows.map(mapProjectRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list projects");
    }
  }
}

export class PostgresDesignInputRepository implements DesignInputRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<DesignInputRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM design_inputs WHERE id = $1 LIMIT 1`,
        [id],
      );
      return rows[0] ? mapDesignInputRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find design input");
    }
  }

  async findByProjectId(projectId: string): Promise<DesignInputRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM design_inputs WHERE project_id = $1 ORDER BY created_at ASC`,
        [projectId],
      );
      return rows.map(mapDesignInputRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find project design inputs");
    }
  }

  async create(input: DesignInputRecord): Promise<DesignInputRecord> {
    await this.adapter.ensureInitialized();
    const record: DesignInputRecord = {
      ...input,
      createdAt: input.createdAt || new Date().toISOString(),
    };

    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO design_inputs (id, project_id, kind, status, created_at, updated_at, source, file, website, figma, error_message)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11)
         RETURNING *`,
        [
          record.id,
          record.projectId,
          record.kind,
          record.status,
          record.createdAt,
          record.updatedAt ?? null,
          record.source ?? null,
          record.file ? JSON.stringify(record.file) : null,
          record.website ? JSON.stringify(record.website) : null,
          record.figma ? JSON.stringify(record.figma) : null,
          record.errorMessage ?? null,
        ],
      );
      return mapDesignInputRow(rows[0]!);
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new Error(`DesignInput with ID '${input.id}' already exists`);
      }
      throw wrapSafeDatabaseError(err, "Failed to create design input");
    }
  }

  async update(
    id: string,
    updates: Partial<DesignInputRecord>,
  ): Promise<DesignInputRecord | null> {
    await this.adapter.ensureInitialized();
    const existing = await this.findById(id);
    if (!existing) return null;

    const merged: DesignInputRecord = {
      ...existing,
      ...updates,
      id,
      updatedAt: new Date().toISOString(),
    };

    try {
      const rows = await this.adapter.executor.query(
        `UPDATE design_inputs
         SET project_id = $2,
             kind = $3,
             status = $4,
             created_at = $5,
             updated_at = $6,
             source = $7,
             file = $8::jsonb,
             website = $9::jsonb,
             figma = $10::jsonb,
             error_message = $11
         WHERE id = $1
         RETURNING *`,
        [
          id,
          merged.projectId,
          merged.kind,
          merged.status,
          merged.createdAt,
          merged.updatedAt ?? null,
          merged.source ?? null,
          merged.file ? JSON.stringify(merged.file) : null,
          merged.website ? JSON.stringify(merged.website) : null,
          merged.figma ? JSON.stringify(merged.figma) : null,
          merged.errorMessage ?? null,
        ],
      );
      return rows[0] ? mapDesignInputRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to update design input");
    }
  }

  async list(): Promise<DesignInputRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM design_inputs ORDER BY created_at ASC`,
      );
      return rows.map(mapDesignInputRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list design inputs");
    }
  }

  async delete(id: string): Promise<boolean> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `DELETE FROM design_inputs WHERE id = $1 RETURNING id`,
        [id],
      );
      return rows.length > 0;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to delete design input");
    }
  }
}

export class PostgresAuditRepository implements AuditRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<AuditRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM audits WHERE id = $1 LIMIT 1`,
        [id],
      );
      return rows[0] ? mapAuditRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find audit");
    }
  }

  async findByProjectId(projectId: string): Promise<AuditRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM audits WHERE project_id = $1 ORDER BY created_at ASC`,
        [projectId],
      );
      return rows.map(mapAuditRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find project audits");
    }
  }

  async create(audit: AuditRecord): Promise<AuditRecord> {
    await this.adapter.ensureInitialized();
    const record: AuditRecord = {
      ...audit,
      createdAt: audit.createdAt || new Date().toISOString(),
    };

    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO audits (id, project_id, input_ids, input_source, user_id, status, score, issue_ids, recommendation_ids, provider, created_at, completed_at, error_message)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11, $12, $13)
         RETURNING *`,
        [
          record.id,
          record.projectId,
          JSON.stringify(record.inputIds),
          record.inputSource ?? null,
          record.userId ?? null,
          record.status,
          record.score ? JSON.stringify(record.score) : null,
          JSON.stringify(record.issueIds),
          JSON.stringify(record.recommendationIds),
          record.provider ?? null,
          record.createdAt,
          record.completedAt ?? null,
          record.errorMessage ?? null,
        ],
      );
      return mapAuditRow(rows[0]!);
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new Error(`Audit with ID '${audit.id}' already exists`);
      }
      throw wrapSafeDatabaseError(err, "Failed to create audit");
    }
  }

  async update(id: string, updates: Partial<AuditRecord>): Promise<AuditRecord | null> {
    await this.adapter.ensureInitialized();
    const existing = await this.findById(id);
    if (!existing) return null;

    const merged: AuditRecord = {
      ...existing,
      ...updates,
      id,
    };

    try {
      const rows = await this.adapter.executor.query(
        `UPDATE audits
         SET project_id = $2,
             input_ids = $3::jsonb,
             input_source = $4,
             user_id = $5,
             status = $6,
             score = $7::jsonb,
             issue_ids = $8::jsonb,
             recommendation_ids = $9::jsonb,
             provider = $10,
             created_at = $11,
             completed_at = $12,
             error_message = $13
         WHERE id = $1
         RETURNING *`,
        [
          id,
          merged.projectId,
          JSON.stringify(merged.inputIds),
          merged.inputSource ?? null,
          merged.userId ?? null,
          merged.status,
          merged.score ? JSON.stringify(merged.score) : null,
          JSON.stringify(merged.issueIds),
          JSON.stringify(merged.recommendationIds),
          merged.provider ?? null,
          merged.createdAt,
          merged.completedAt ?? null,
          merged.errorMessage ?? null,
        ],
      );
      return rows[0] ? mapAuditRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to update audit");
    }
  }

  async saveIssues(issues: AuditIssueRecord[]): Promise<void> {
    if (!issues || issues.length === 0) return;
    await this.adapter.ensureInitialized();

    try {
      await this.adapter.executor.transaction((tx) =>
        issues.map((issue) =>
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
        ),
      );
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to save audit issues");
    }
  }

  async findIssuesByAuditId(auditId: string): Promise<AuditIssueRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM issues WHERE audit_id = $1 ORDER BY created_at ASC`,
        [auditId],
      );
      return rows.map(mapIssueRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find audit issues");
    }
  }

  async list(): Promise<AuditRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM audits ORDER BY created_at ASC`,
      );
      return rows.map(mapAuditRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list audits");
    }
  }

  async delete(id: string): Promise<boolean> {
    await this.adapter.ensureInitialized();
    try {
      const results = await this.adapter.executor.transaction((tx) => [
        tx.query(`DELETE FROM issues WHERE audit_id = $1`, [id]),
        tx.query(`DELETE FROM audits WHERE id = $1 RETURNING id`, [id]),
      ]);
      return (results[1]?.length ?? 0) > 0;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to delete audit");
    }
  }
}

export class PostgresVersionRepository implements VersionRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<VersionRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM versions WHERE id = $1 LIMIT 1`,
        [id],
      );
      return rows[0] ? mapVersionRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find version");
    }
  }

  async findByProjectId(projectId: string): Promise<VersionRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM versions WHERE project_id = $1 ORDER BY created_at ASC`,
        [projectId],
      );
      return rows.map(mapVersionRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find project versions");
    }
  }

  async create(version: VersionRecord): Promise<VersionRecord> {
    await this.adapter.ensureInitialized();
    const record: VersionRecord = {
      ...version,
      createdAt: version.createdAt || new Date().toISOString(),
    };

    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO versions (id, project_id, label, source, created_at, created_by, improvement_id, design_input_id, notes, score, issue_count, audit_id, validation_id, changes, is_current_version, score_delta)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16)
         RETURNING *`,
        [
          record.id,
          record.projectId,
          record.label,
          record.source,
          record.createdAt,
          record.createdBy ?? null,
          record.improvementId ?? null,
          record.designInputId ?? null,
          record.notes ?? null,
          record.score ?? null,
          record.issueCount ?? null,
          record.auditId ?? null,
          record.validationId ?? null,
          record.changes ? JSON.stringify(record.changes) : null,
          record.isCurrentVersion ?? null,
          record.scoreDelta ?? null,
        ],
      );
      return mapVersionRow(rows[0]!);
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new Error(`Version with ID '${version.id}' already exists`);
      }
      throw wrapSafeDatabaseError(err, "Failed to create version");
    }
  }

  async update(id: string, updates: Partial<VersionRecord>): Promise<VersionRecord | null> {
    await this.adapter.ensureInitialized();
    const existing = await this.findById(id);
    if (!existing) return null;

    const merged: VersionRecord = {
      ...existing,
      ...updates,
      id,
    };

    try {
      const rows = await this.adapter.executor.query(
        `UPDATE versions
         SET project_id = $2,
             label = $3,
             source = $4,
             created_at = $5,
             created_by = $6,
             improvement_id = $7,
             design_input_id = $8,
             notes = $9,
             score = $10,
             issue_count = $11,
             audit_id = $12,
             validation_id = $13,
             changes = $14::jsonb,
             is_current_version = $15,
             score_delta = $16
         WHERE id = $1
         RETURNING *`,
        [
          id,
          merged.projectId,
          merged.label,
          merged.source,
          merged.createdAt,
          merged.createdBy ?? null,
          merged.improvementId ?? null,
          merged.designInputId ?? null,
          merged.notes ?? null,
          merged.score ?? null,
          merged.issueCount ?? null,
          merged.auditId ?? null,
          merged.validationId ?? null,
          merged.changes ? JSON.stringify(merged.changes) : null,
          merged.isCurrentVersion ?? null,
          merged.scoreDelta ?? null,
        ],
      );
      return rows[0] ? mapVersionRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to update version");
    }
  }

  async saveEditorDocument(document: EditorDocumentRecord): Promise<void> {
    await this.adapter.ensureInitialized();
    const updatedAt = new Date().toISOString();

    try {
      await this.adapter.executor.transaction((tx) => [
        tx.query(
          `DELETE FROM editor_documents WHERE id = $1 OR ($2::text IS NOT NULL AND version_id = $2)`,
          [document.id, document.versionId ?? null],
        ),
        tx.query(
          `INSERT INTO editor_documents (id, project_id, version_id, width, height, background_color, elements, source_design_input_id, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
          [
            document.id,
            document.projectId,
            document.versionId ?? null,
            document.width,
            document.height,
            document.backgroundColor,
            JSON.stringify(document.elements),
            document.sourceDesignInputId ?? null,
            updatedAt,
          ],
        ),
      ]);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to save editor document");
    }
  }

  async findEditorDocumentByVersionId(versionId: string): Promise<EditorDocumentRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM editor_documents WHERE version_id = $1 LIMIT 1`,
        [versionId],
      );
      return rows[0] ? mapEditorDocumentRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find editor document by version");
    }
  }

  async findEditorDocumentByProjectId(projectId: string): Promise<EditorDocumentRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM editor_documents WHERE project_id = $1 ORDER BY updated_at DESC LIMIT 1`,
        [projectId],
      );
      return rows[0] ? mapEditorDocumentRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find editor document by project");
    }
  }

  async delete(id: string): Promise<boolean> {
    await this.adapter.ensureInitialized();
    try {
      const results = await this.adapter.executor.transaction((tx) => [
        tx.query(`DELETE FROM editor_documents WHERE version_id = $1`, [id]),
        tx.query(`DELETE FROM versions WHERE id = $1 RETURNING id`, [id]),
      ]);
      return (results[1]?.length ?? 0) > 0;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to delete version");
    }
  }
}

export class PostgresCertificateRepository implements CertificateRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async findById(certificateId: string): Promise<CertificateRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM certificates WHERE certificate_id = $1 LIMIT 1`,
        [certificateId],
      );
      return rows[0] ? mapCertificateRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find certificate");
    }
  }

  async findByProjectId(projectId: string): Promise<CertificateRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM certificates WHERE project_id = $1 ORDER BY issued_at ASC`,
        [projectId],
      );
      return rows.map(mapCertificateRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find project certificates");
    }
  }

  async findBySnapshot(
    projectId: string,
    approvedSnapshotId: string,
    approvedRevision: number,
    originalDesignHash: string,
  ): Promise<CertificateRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM certificates
         WHERE project_id = $1
           AND approved_snapshot_id = $2
           AND approved_revision = $3
           AND original_design_hash = $4
           AND is_validated = TRUE
         LIMIT 1`,
        [projectId, approvedSnapshotId, approvedRevision, originalDesignHash],
      );
      return rows[0] ? mapCertificateRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find certificate by snapshot");
    }
  }

  async create(certificate: CertificateRecord): Promise<CertificateRecord> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO certificates (certificate_id, project_id, project_name, audited_url, issued_at, validated_at, is_validated, baseline_score, current_score, ui_score, ux_score, baseline_dual_axis, current_dual_axis, resolved_count, total_issues_count, resolved_issues, original_design_hash, approved_snapshot_id, approved_revision, signature, version, issuer_user_id, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14, $15, $16::jsonb, $17, $18, $19, $20, $21, $22, $23)
         RETURNING *`,
        [
          certificate.certificateId,
          certificate.projectId,
          certificate.projectName,
          certificate.auditedUrl,
          certificate.issuedAt,
          certificate.validatedAt,
          certificate.isValidated,
          certificate.baselineScore,
          certificate.currentScore,
          certificate.uiScore ?? null,
          certificate.uxScore ?? null,
          certificate.baselineDualAxis ? JSON.stringify(certificate.baselineDualAxis) : null,
          certificate.currentDualAxis ? JSON.stringify(certificate.currentDualAxis) : null,
          certificate.resolvedCount,
          certificate.totalIssuesCount,
          JSON.stringify(certificate.resolvedIssues),
          certificate.originalDesignHash,
          certificate.approvedSnapshotId,
          certificate.approvedRevision,
          certificate.signature,
          certificate.version,
          certificate.issuerUserId ?? null,
          certificate.isDemo ?? null,
        ],
      );
      return mapCertificateRow(rows[0]!);
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new Error(`Certificate '${certificate.certificateId}' already exists`);
      }
      throw wrapSafeDatabaseError(err, "Failed to create certificate");
    }
  }
}

export class PostgresBetaRepository implements BetaRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async createFeedback(record: BetaFeedbackRecord): Promise<BetaFeedbackRecord> {
    await this.adapter.ensureInitialized();
    const copy = structuredClone(record);
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO beta_feedbacks (id, type, message, trying_to_do, category, rating, project_id, user_id, user_email, user_name, route, workflow_step, app_version, created_at, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING *`,
        [
          copy.id,
          copy.type,
          copy.message,
          copy.tryingToDo ?? null,
          copy.category ?? null,
          copy.rating ?? null,
          copy.projectId ?? null,
          copy.userId ?? null,
          copy.userEmail ?? null,
          copy.userName ?? null,
          copy.route,
          copy.workflowStep ?? null,
          copy.appVersion,
          copy.createdAt,
          copy.status,
        ],
      );
      return mapBetaFeedbackRow(rows[0]!);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to store beta feedback");
    }
  }

  async listFeedback(): Promise<BetaFeedbackRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM beta_feedbacks ORDER BY created_at DESC, seq DESC LIMIT 500`,
      );
      return rows.map(mapBetaFeedbackRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list beta feedback");
    }
  }

  async recordEvent(record: BetaUsageEventRecord): Promise<BetaUsageEventRecord> {
    await this.adapter.ensureInitialized();
    const copy = structuredClone(record);
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO beta_events (id, event, project_id, created_at)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [copy.id, copy.event, copy.projectId ?? null, copy.createdAt],
      );
      return mapBetaEventRow(rows[0]!);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to store beta event");
    }
  }

  async listEvents(): Promise<BetaUsageEventRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM beta_events ORDER BY created_at DESC, seq DESC LIMIT 1000`,
      );
      return rows.map(mapBetaEventRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list beta events");
    }
  }
}

export class PostgresSessionActivityRepository implements SessionActivityRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async recordLogin(entry: {
    sessionId: string;
    userId: string;
    userEmail?: string;
    userName?: string;
    loginAt: string;
  }): Promise<UserSessionActivityRecord> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO user_sessions (session_id, user_id, user_email, user_name, login_at, last_active_at, logout_at)
         VALUES ($1, $2, $3, $4, $5, $6, NULL)
         ON CONFLICT (session_id) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           user_email = EXCLUDED.user_email,
           user_name = EXCLUDED.user_name,
           login_at = EXCLUDED.login_at,
           last_active_at = EXCLUDED.last_active_at,
           logout_at = NULL
         RETURNING *`,
        [
          entry.sessionId,
          entry.userId,
          entry.userEmail ?? null,
          entry.userName ?? null,
          entry.loginAt,
          entry.loginAt,
        ],
      );
      return mapUserSessionRow(rows[0]!);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to record session login");
    }
  }

  async touchActivity(entry: {
    sessionId: string;
    userId: string;
    userEmail?: string;
    userName?: string;
    fallbackLoginAt?: string;
    activeAt: string;
  }): Promise<UserSessionActivityRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO user_sessions (session_id, user_id, user_email, user_name, login_at, last_active_at, logout_at)
         VALUES ($1, $2, $3, $4, $5, $6, NULL)
         ON CONFLICT (session_id) DO UPDATE SET
           user_email = CASE
             WHEN user_sessions.logout_at IS NOT NULL THEN user_sessions.user_email
             ELSE COALESCE(EXCLUDED.user_email, user_sessions.user_email)
           END,
           user_name = CASE
             WHEN user_sessions.logout_at IS NOT NULL THEN user_sessions.user_name
             ELSE COALESCE(EXCLUDED.user_name, user_sessions.user_name)
           END,
           last_active_at = CASE
             WHEN user_sessions.logout_at IS NOT NULL THEN user_sessions.last_active_at
             ELSE EXCLUDED.last_active_at
           END
         RETURNING *`,
        [
          entry.sessionId,
          entry.userId,
          entry.userEmail ?? null,
          entry.userName ?? null,
          entry.fallbackLoginAt || entry.activeAt,
          entry.activeAt,
        ],
      );
      return rows[0] ? mapUserSessionRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to update session activity");
    }
  }

  async recordLogout(
    sessionId: string,
    logoutAt: string,
  ): Promise<UserSessionActivityRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `UPDATE user_sessions
         SET logout_at = $2,
             last_active_at = $2
         WHERE session_id = $1
         RETURNING *`,
        [sessionId, logoutAt],
      );
      return rows[0] ? mapUserSessionRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to record session logout");
    }
  }

  async list(): Promise<UserSessionActivityRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM user_sessions ORDER BY last_active_at DESC LIMIT 1000`,
      );
      return rows.map(mapUserSessionRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list user sessions");
    }
  }
}

export class PostgresVisitRepository implements VisitRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async recordVisit(entry: {
    id: string;
    visitorKey: string;
    path: string;
    userId?: string;
    seenAt: string;
    bucketKey: string;
  }): Promise<AppVisitRecord> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO app_visits (id, visitor_key, path, user_id, started_at, last_seen_at, bucket_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (bucket_key) DO UPDATE SET
           last_seen_at = EXCLUDED.last_seen_at,
           user_id = COALESCE(app_visits.user_id, EXCLUDED.user_id)
         RETURNING *`,
        [
          entry.id,
          entry.visitorKey,
          entry.path,
          entry.userId ?? null,
          entry.seenAt,
          entry.seenAt,
          entry.bucketKey,
        ],
      );
      return mapAppVisitRow(rows[0]!);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to record visit");
    }
  }

  async list(): Promise<AppVisitRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM app_visits ORDER BY last_seen_at DESC LIMIT 5000`,
      );
      return rows.map(mapAppVisitRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list visits");
    }
  }
}

export class PostgresFigmaSyncRepository implements FigmaSyncRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async recordSync(record: FigmaSyncRecord): Promise<FigmaSyncRecord> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO figma_syncs (id, project_id, user_id, version_number, version_label, approved_snapshot_id, approved_revision, approved_design_hash, file_key, node_id, frame_name, sync_code, deep_link_url, web_url, mutation_count, status, error_message, idempotency_key, synced_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         ON CONFLICT (project_id, idempotency_key) DO UPDATE SET
           status = EXCLUDED.status,
           error_message = EXCLUDED.error_message,
           mutation_count = EXCLUDED.mutation_count,
           sync_code = EXCLUDED.sync_code,
           deep_link_url = EXCLUDED.deep_link_url,
           web_url = EXCLUDED.web_url,
           synced_at = EXCLUDED.synced_at,
           expires_at = EXCLUDED.expires_at
         RETURNING *`,
        [
          record.id,
          record.projectId,
          record.userId,
          record.versionNumber,
          record.versionLabel,
          record.approvedSnapshotId,
          record.approvedRevision,
          record.approvedDesignHash,
          record.fileKey,
          record.nodeId ?? null,
          record.frameName ?? null,
          record.syncCode,
          record.deepLinkUrl ?? null,
          record.webUrl ?? null,
          record.mutationCount,
          record.status,
          record.errorMessage ?? null,
          record.idempotencyKey,
          record.syncedAt,
          record.expiresAt,
        ],
      );
      return mapFigmaSyncRow(rows[0]!);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to record Figma sync");
    }
  }

  async listByProject(projectId: string): Promise<FigmaSyncRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM figma_syncs WHERE project_id = $1 ORDER BY synced_at DESC LIMIT 100`,
        [projectId],
      );
      return rows.map(mapFigmaSyncRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list Figma sync history");
    }
  }

  async findByIdempotencyKey(
    projectId: string,
    idempotencyKey: string,
  ): Promise<FigmaSyncRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM figma_syncs WHERE project_id = $1 AND idempotency_key = $2 LIMIT 1`,
        [projectId, idempotencyKey],
      );
      return rows[0] ? mapFigmaSyncRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to find Figma sync record");
    }
  }

  async findBySyncCode(syncCode: string): Promise<FigmaSyncRecord | null> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM figma_syncs WHERE UPPER(sync_code) = UPPER($1) ORDER BY synced_at DESC LIMIT 1`,
        [syncCode.trim()],
      );
      return rows[0] ? mapFigmaSyncRow(rows[0]) : null;
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to look up Figma sync code");
    }
  }
}

export class PostgresCodeGenerationRepository implements CodeGenerationRepository {
  private adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async recordGeneration(record: CodeGenerationRecord): Promise<CodeGenerationRecord> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO code_generations (id, project_id, user_id, target, approved_snapshot_id, approved_revision, approved_design_hash, generated_code_version, file_count, status, error_message, generated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           error_message = EXCLUDED.error_message,
           file_count = EXCLUDED.file_count,
           generated_at = EXCLUDED.generated_at
         RETURNING *`,
        [
          record.id,
          record.projectId,
          record.userId,
          record.target,
          record.approvedSnapshotId,
          record.approvedRevision,
          record.approvedDesignHash,
          record.generatedCodeVersion,
          record.fileCount,
          record.status,
          record.errorMessage ?? null,
          record.generatedAt,
        ],
      );
      return mapCodeGenerationRow(rows[0]!);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to record code generation");
    }
  }

  async listByProject(projectId: string): Promise<CodeGenerationRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM code_generations WHERE project_id = $1 ORDER BY generated_at DESC LIMIT 100`,
        [projectId],
      );
      return rows.map(mapCodeGenerationRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list code generations");
    }
  }
}

export class PostgresDesignSystemRepository implements DesignSystemRepository {
  private readonly adapter: PostgresStorageAdapter;

  constructor(adapter: PostgresStorageAdapter) {
    this.adapter = adapter;
  }

  async saveSnapshot(record: DesignSystemRecord): Promise<DesignSystemRecord> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `INSERT INTO design_systems (id, project_id, user_id, design_version_hash, pages_analyzed, consistency_score, issue_count, snapshot_json, analyzed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (id) DO UPDATE SET
           design_version_hash = EXCLUDED.design_version_hash,
           pages_analyzed = EXCLUDED.pages_analyzed,
           consistency_score = EXCLUDED.consistency_score,
           issue_count = EXCLUDED.issue_count,
           snapshot_json = EXCLUDED.snapshot_json,
           analyzed_at = EXCLUDED.analyzed_at
         RETURNING *`,
        [
          record.id,
          record.projectId,
          record.userId,
          record.designVersionHash,
          record.pagesAnalyzed,
          record.consistencyScore,
          record.issueCount,
          JSON.stringify(record.snapshot),
          record.analyzedAt,
        ],
      );
      return mapDesignSystemRow(rows[0]!);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to save design system snapshot");
    }
  }

  async getLatestByProject(projectId: string): Promise<DesignSystemRecord | null> {
    const list = await this.listByProject(projectId);
    return list[0] ?? null;
  }

  async listByProject(projectId: string): Promise<DesignSystemRecord[]> {
    await this.adapter.ensureInitialized();
    try {
      const rows = await this.adapter.executor.query(
        `SELECT * FROM design_systems WHERE project_id = $1 ORDER BY analyzed_at DESC LIMIT 50`,
        [projectId],
      );
      return rows.map(mapDesignSystemRow);
    } catch (err) {
      throw wrapSafeDatabaseError(err, "Failed to list design system snapshots");
    }
  }
}

export function createPostgresRepositories(adapter: PostgresStorageAdapter) {
  return {
    users: new PostgresUserRepository(adapter),
    projects: new PostgresProjectRepository(adapter),
    audits: new PostgresAuditRepository(adapter),
    versions: new PostgresVersionRepository(adapter),
    designInputs: new PostgresDesignInputRepository(adapter),
    certificates: new PostgresCertificateRepository(adapter),
    userSessions: new PostgresSessionActivityRepository(adapter),
    appVisits: new PostgresVisitRepository(adapter),
    beta: new PostgresBetaRepository(adapter),
    figmaSyncs: new PostgresFigmaSyncRepository(adapter),
    codeGenerations: new PostgresCodeGenerationRepository(adapter),
    designSystems: new PostgresDesignSystemRepository(adapter),
  };
}
