import type { ProjectRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema, ProjectRecord } from "../schema.ts";

export class StorageProjectRepository implements ProjectRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<ProjectRecord | null> {
    const data = await this.adapter.read();
    return data.projects.find((p) => p.id === id) ?? null;
  }

  async findByOwner(ownerId: string): Promise<ProjectRecord[]> {
    const data = await this.adapter.read();
    return data.projects.filter((p) => p.ownerId === ownerId);
  }

  async create(project: ProjectRecord): Promise<ProjectRecord> {
    const record: ProjectRecord = {
      ...project,
      createdAt: project.createdAt || new Date().toISOString(),
      updatedAt: project.updatedAt || new Date().toISOString(),
    };

    await this.adapter.update((data) => {
      const existing = data.projects.find((p) => p.id === project.id);
      if (existing) {
        throw new Error(`Project with ID '${project.id}' already exists`);
      }
      data.projects.push(record);
    });

    return record;
  }

  async update(id: string, updates: Partial<ProjectRecord>): Promise<ProjectRecord | null> {
    let result: ProjectRecord | null = null;

    await this.adapter.update((data) => {
      const index = data.projects.findIndex((p) => p.id === id);
      if (index === -1) return;

      result = {
        ...data.projects[index]!,
        ...updates,
        id, // Preserve immutable ID
        updatedAt: new Date().toISOString(),
      };
      data.projects[index] = result;
    });

    return result;
  }

  async delete(id: string): Promise<boolean> {
    let deleted = false;
    await this.adapter.update((data) => {
      const initialLength = data.projects.length;
      data.projects = data.projects.filter((p) => p.id !== id);
      deleted = data.projects.length !== initialLength;
    });
    return deleted;
  }

  async list(): Promise<ProjectRecord[]> {
    const data = await this.adapter.read();
    return [...data.projects];
  }
}
