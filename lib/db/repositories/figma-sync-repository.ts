import type { FigmaSyncRecord } from "../../domain/figma.ts";
import type { FigmaSyncRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema } from "../schema.ts";

function cloneSyncRecord(record: FigmaSyncRecord): FigmaSyncRecord {
  return structuredClone(record);
}

export class StorageFigmaSyncRepository implements FigmaSyncRepository {
  private readonly adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async recordSync(record: FigmaSyncRecord): Promise<FigmaSyncRecord> {
    const saved = cloneSyncRecord(record);
    await this.adapter.update((data) => {
      const list = data.figmaSyncs ?? [];
      const existingIdx = list.findIndex((item) => item.id === saved.id);
      if (existingIdx >= 0) {
        list[existingIdx] = saved;
      } else {
        list.unshift(saved);
      }
      data.figmaSyncs = list;
    });
    return cloneSyncRecord(saved);
  }

  async listByProject(projectId: string): Promise<FigmaSyncRecord[]> {
    const data = await this.adapter.read();
    return (data.figmaSyncs ?? [])
      .filter((item) => item.projectId === projectId)
      .sort((a, b) => Date.parse(b.syncedAt) - Date.parse(a.syncedAt))
      .map(cloneSyncRecord);
  }

  async findByIdempotencyKey(
    projectId: string,
    idempotencyKey: string,
  ): Promise<FigmaSyncRecord | null> {
    const data = await this.adapter.read();
    const match = (data.figmaSyncs ?? []).find(
      (item) => item.projectId === projectId && item.idempotencyKey === idempotencyKey,
    );
    return match ? cloneSyncRecord(match) : null;
  }

  async findBySyncCode(syncCode: string): Promise<FigmaSyncRecord | null> {
    const normalized = syncCode.trim().toUpperCase();
    const data = await this.adapter.read();
    const match = (data.figmaSyncs ?? []).find(
      (item) => item.syncCode.toUpperCase() === normalized,
    );
    return match ? cloneSyncRecord(match) : null;
  }
}
