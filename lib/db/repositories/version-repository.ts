import type { VersionRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema, EditorDocumentRecord, VersionRecord } from "../schema.ts";

export class StorageVersionRepository implements VersionRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<VersionRecord | null> {
    const data = await this.adapter.read();
    return data.versions.find((v) => v.id === id) ?? null;
  }

  async findByProjectId(projectId: string): Promise<VersionRecord[]> {
    const data = await this.adapter.read();
    return data.versions.filter((v) => v.projectId === projectId);
  }

  async create(version: VersionRecord): Promise<VersionRecord> {
    const record: VersionRecord = {
      ...version,
      createdAt: version.createdAt || new Date().toISOString(),
    };

    await this.adapter.update((data) => {
      const existing = data.versions.find((v) => v.id === version.id);
      if (existing) {
        throw new Error(`Version with ID '${version.id}' already exists`);
      }
      data.versions.push(record);
    });

    return record;
  }

  async update(id: string, updates: Partial<VersionRecord>): Promise<VersionRecord | null> {
    let result: VersionRecord | null = null;

    await this.adapter.update((data) => {
      const index = data.versions.findIndex((v) => v.id === id);
      if (index === -1) return;

      result = {
        ...data.versions[index]!,
        ...updates,
        id,
      };
      data.versions[index] = result;
    });

    return result;
  }

  async saveEditorDocument(document: EditorDocumentRecord): Promise<void> {
    const record: EditorDocumentRecord = {
      ...document,
      updatedAt: new Date().toISOString(),
    };

    await this.adapter.update((data) => {
      const index = data.editorDocuments.findIndex(
        (d) => d.id === document.id || (document.versionId && d.versionId === document.versionId),
      );

      if (index !== -1) {
        data.editorDocuments[index] = record;
      } else {
        data.editorDocuments.push(record);
      }
    });
  }

  async findEditorDocumentByVersionId(versionId: string): Promise<EditorDocumentRecord | null> {
    const data = await this.adapter.read();
    return data.editorDocuments.find((d) => d.versionId === versionId) ?? null;
  }

  async findEditorDocumentByProjectId(projectId: string): Promise<EditorDocumentRecord | null> {
    const data = await this.adapter.read();
    const docs = data.editorDocuments.filter((d) => d.projectId === projectId);
    if (docs.length === 0) return null;
    return docs[docs.length - 1] ?? null;
  }

  async delete(id: string): Promise<boolean> {
    let deleted = false;
    await this.adapter.update((data) => {
      const initialLength = data.versions.length;
      data.versions = data.versions.filter((v) => v.id !== id);
      data.editorDocuments = data.editorDocuments.filter((d) => d.versionId !== id);
      deleted = data.versions.length !== initialLength;
    });
    return deleted;
  }
}
