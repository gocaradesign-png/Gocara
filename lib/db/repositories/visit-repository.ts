import type { StorageAdapter, VisitRepository } from "../interfaces.ts";
import type { AppVisitRecord, DatabaseSchema } from "../schema.ts";

const MAX_RETAINED_VISITS = 5000;

export class StorageVisitRepository implements VisitRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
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
    let saved!: AppVisitRecord;

    await this.adapter.update((data) => {
      if (!Array.isArray(data.appVisits)) {
        data.appVisits = [];
      }

      const existingIdx = data.appVisits.findIndex((v) => v.bucketKey === entry.bucketKey);
      if (existingIdx !== -1) {
        const current = data.appVisits[existingIdx]!;
        const updated: AppVisitRecord = {
          ...current,
          lastSeenAt: entry.seenAt,
          ...(entry.userId && !current.userId ? { userId: entry.userId } : {}),
        };
        data.appVisits[existingIdx] = updated;
        saved = updated;
        return;
      }

      const created: AppVisitRecord = {
        id: entry.id,
        visitorKey: entry.visitorKey,
        path: entry.path,
        ...(entry.userId ? { userId: entry.userId } : {}),
        startedAt: entry.seenAt,
        lastSeenAt: entry.seenAt,
        bucketKey: entry.bucketKey,
      };
      data.appVisits.unshift(created);
      if (data.appVisits.length > MAX_RETAINED_VISITS) {
        data.appVisits = data.appVisits.slice(0, MAX_RETAINED_VISITS);
      }
      saved = created;
    });

    return saved;
  }

  async list(): Promise<AppVisitRecord[]> {
    const data = await this.adapter.read();
    return Array.isArray(data.appVisits) ? [...data.appVisits] : [];
  }
}
