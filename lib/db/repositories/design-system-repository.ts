import type { DesignSystemRecord } from "../../domain/design-system.ts";
import type { DesignSystemRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema } from "../schema.ts";

export class StorageDesignSystemRepository implements DesignSystemRepository {
  private readonly adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async saveSnapshot(record: DesignSystemRecord): Promise<DesignSystemRecord> {
    const saved = structuredClone(record);
    await this.adapter.update((db) => {
      const list = db.designSystems ?? [];
      const idx = list.findIndex(
        (item) =>
          item.id === saved.id ||
          (item.projectId === saved.projectId && item.designVersionHash === saved.designVersionHash),
      );
      if (idx >= 0) {
        list[idx] = saved;
      } else {
        list.unshift(saved);
      }
      db.designSystems = list.slice(0, 200);
    });
    return structuredClone(saved);
  }

  async getLatestByProject(projectId: string): Promise<DesignSystemRecord | null> {
    const list = await this.listByProject(projectId);
    return list[0] ?? null;
  }

  async listByProject(projectId: string): Promise<DesignSystemRecord[]> {
    const db = await this.adapter.read();
    return (db.designSystems ?? [])
      .filter((item) => item.projectId === projectId)
      .sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt))
      .map((item) => structuredClone(item));
  }
}
