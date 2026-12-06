import type { VersionRepository } from "../db/interfaces.ts";
import type { VersionRecord, EditorDocumentRecord } from "../db/schema.ts";
import { getDatabase, type GocaraDatabase } from "../db/index.ts";
import type { EditorDocument, ProjectVersion } from "../domain/index.ts";

export interface SaveVersionParams {
  projectId: string;
  label: string;
  editorDocument: EditorDocument;
  score?: number;
  issueCount?: number;
  auditId?: string;
  validationId?: string;
  designInputId?: string;
  notes?: string;
  changes?: string[];
  createdBy?: string;
  source?: "input" | "improvement" | "manual";
}

export interface ScoreDeltaInfo {
  delta: number;
  label: string;
  direction: "improved" | "regressed" | "unchanged";
}

/**
 * Pure calculation helper to determine UX score change between versions.
 */
export function computeScoreDelta(
  newScore?: number | null,
  previousScore?: number | null,
): ScoreDeltaInfo | null {
  if (
    newScore === undefined ||
    newScore === null ||
    !Number.isFinite(newScore) ||
    previousScore === undefined ||
    previousScore === null ||
    !Number.isFinite(previousScore)
  ) {
    return null;
  }

  const delta = Math.round(newScore - previousScore);
  const direction = delta > 0 ? "improved" : delta < 0 ? "regressed" : "unchanged";
  const label = delta > 0 ? `+${delta}` : String(delta);

  return { delta, label, direction };
}

export class VersionService {
  private readonly versionRepo: VersionRepository;

  constructor(versionRepo: VersionRepository) {
    this.versionRepo = versionRepo;
  }

  async saveVersionSnapshot(params: SaveVersionParams): Promise<ProjectVersion> {
    if (!params.projectId || typeof params.projectId !== "string" || !params.projectId.trim()) {
      throw new Error("A valid projectId is required to save a version snapshot.");
    }

    const trimmedLabel = params.label?.trim();
    if (!trimmedLabel || trimmedLabel.length === 0 || trimmedLabel.length > 100) {
      throw new Error("Version label must be between 1 and 100 characters.");
    }

    if (!params.editorDocument || !Array.isArray(params.editorDocument.elements)) {
      throw new Error("A valid EditorDocument is required to save a version snapshot.");
    }

    // Fetch existing versions for this project to compute score delta
    const existingVersions = await this.versionRepo.findByProjectId(params.projectId);
    existingVersions.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    // Most recent previous version
    const previousVersion = existingVersions[existingVersions.length - 1];
    const previousScore = previousVersion?.score;
    const scoreDelta = params.score !== undefined && previousScore !== undefined
      ? Math.round(params.score - previousScore)
      : null;

    // Unmark existing versions as current
    for (const v of existingVersions) {
      if (v.isCurrentVersion) {
        await this.versionRepo.update(v.id, { isCurrentVersion: false });
      }
    }

    const versionId = `version-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();

    const record: VersionRecord = {
      id: versionId,
      projectId: params.projectId,
      label: trimmedLabel,
      source: params.source ?? "improvement",
      createdAt: now,
      score: params.score,
      issueCount: params.issueCount,
      auditId: params.auditId,
      validationId: params.validationId,
      designInputId: params.designInputId ?? params.editorDocument.sourceDesignInputId,
      notes: params.notes,
      changes: params.changes ?? [],
      createdBy: params.createdBy,
      isCurrentVersion: true,
      scoreDelta,
    };

    await this.versionRepo.create(record);

    // Save associated EditorDocument
    const docRecord: EditorDocumentRecord = {
      id: `doc-${versionId}`,
      projectId: params.projectId,
      versionId,
      width: params.editorDocument.width,
      height: params.editorDocument.height,
      backgroundColor: params.editorDocument.backgroundColor,
      elements: params.editorDocument.elements,
      sourceDesignInputId: params.editorDocument.sourceDesignInputId,
      updatedAt: now,
    };

    await this.versionRepo.saveEditorDocument(docRecord);

    return {
      ...record,
      editorDocument: params.editorDocument,
      scoreDelta,
    };
  }

  async getVersions(projectId: string): Promise<ProjectVersion[]> {
    if (!projectId || typeof projectId !== "string" || !projectId.trim()) {
      return [];
    }

    const records = await this.versionRepo.findByProjectId(projectId);
    // Sort chronologically ascending to calculate progressive deltas
    records.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const result: ProjectVersion[] = [];
    for (let i = 0; i < records.length; i++) {
      const record = records[i]!;
      const prevRecord = i > 0 ? records[i - 1] : undefined;
      const scoreDelta = (record.score !== undefined && prevRecord?.score !== undefined)
        ? Math.round(record.score - prevRecord.score)
        : (record.scoreDelta ?? null);

      const docRecord = await this.versionRepo.findEditorDocumentByVersionId(record.id);
      const editorDoc: EditorDocument | undefined = docRecord
        ? {
            id: docRecord.id,
            width: docRecord.width,
            height: docRecord.height,
            backgroundColor: docRecord.backgroundColor,
            elements: docRecord.elements,
            sourceDesignInputId: docRecord.sourceDesignInputId,
          }
        : undefined;

      result.push({
        id: record.id,
        projectId: record.projectId,
        label: record.label,
        source: record.source,
        createdAt: record.createdAt,
        createdBy: record.createdBy,
        improvementId: record.improvementId,
        designInputId: record.designInputId,
        notes: record.notes,
        score: record.score,
        issueCount: record.issueCount,
        auditId: record.auditId,
        validationId: record.validationId,
        changes: record.changes,
        isCurrentVersion: record.isCurrentVersion,
        scoreDelta,
        editorDocument: editorDoc,
      });
    }

    // Return in reverse chronological order (newest first)
    return result.reverse();
  }

  async restoreVersion(
    projectId: string,
    versionId: string,
  ): Promise<{ version: ProjectVersion; editorDocument: EditorDocument }> {
    const version = await this.versionRepo.findById(versionId);
    if (!version || version.projectId !== projectId) {
      throw new Error(`Version '${versionId}' not found in project '${projectId}'.`);
    }

    const docRecord = await this.versionRepo.findEditorDocumentByVersionId(versionId);
    if (!docRecord) {
      throw new Error(`No EditorDocument snapshot found for version '${versionId}'.`);
    }

    const existingVersions = await this.versionRepo.findByProjectId(projectId);
    for (const v of existingVersions) {
      const isTarget = v.id === versionId;
      if (v.isCurrentVersion !== isTarget) {
        await this.versionRepo.update(v.id, { isCurrentVersion: isTarget });
      }
    }

    const editorDocument: EditorDocument = {
      id: docRecord.id,
      width: docRecord.width,
      height: docRecord.height,
      backgroundColor: docRecord.backgroundColor,
      elements: docRecord.elements,
      sourceDesignInputId: docRecord.sourceDesignInputId,
    };

    return {
      version: {
        ...version,
        isCurrentVersion: true,
        editorDocument,
      },
      editorDocument,
    };
  }

  async deleteVersion(projectId: string, versionId: string): Promise<boolean> {
    const version = await this.versionRepo.findById(versionId);
    if (!version || version.projectId !== projectId) {
      return false;
    }
    return this.versionRepo.delete(versionId);
  }
}

let defaultVersionService: VersionService | null = null;

export function getVersionService(db?: GocaraDatabase): VersionService {
  if (db) return new VersionService(db.versions);
  if (!defaultVersionService) {
    defaultVersionService = new VersionService(getDatabase().versions);
  }
  return defaultVersionService;
}
