import type { BetaRepository, StorageAdapter } from "../interfaces.ts";
import type {
  BetaFeedbackRecord,
  BetaUsageEventRecord,
  DatabaseSchema,
} from "../schema.ts";

const MAX_RETAINED_FEEDBACKS = 500;
const MAX_RETAINED_EVENTS = 1000;

export class StorageBetaRepository implements BetaRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async createFeedback(record: BetaFeedbackRecord): Promise<BetaFeedbackRecord> {
    const saved = structuredClone(record);

    await this.adapter.update((data) => {
      if (!Array.isArray(data.betaFeedbacks)) {
        data.betaFeedbacks = [];
      }
      data.betaFeedbacks.unshift(saved);
      if (data.betaFeedbacks.length > MAX_RETAINED_FEEDBACKS) {
        data.betaFeedbacks = data.betaFeedbacks.slice(0, MAX_RETAINED_FEEDBACKS);
      }
    });

    return structuredClone(saved);
  }

  async listFeedback(): Promise<BetaFeedbackRecord[]> {
    const data = await this.adapter.read();
    return Array.isArray(data.betaFeedbacks)
      ? data.betaFeedbacks.map((item) => structuredClone(item))
      : [];
  }

  async recordEvent(record: BetaUsageEventRecord): Promise<BetaUsageEventRecord> {
    const saved = structuredClone(record);

    await this.adapter.update((data) => {
      if (!Array.isArray(data.betaEvents)) {
        data.betaEvents = [];
      }
      data.betaEvents.unshift(saved);
      if (data.betaEvents.length > MAX_RETAINED_EVENTS) {
        data.betaEvents = data.betaEvents.slice(0, MAX_RETAINED_EVENTS);
      }
    });

    return structuredClone(saved);
  }

  async listEvents(): Promise<BetaUsageEventRecord[]> {
    const data = await this.adapter.read();
    return Array.isArray(data.betaEvents)
      ? data.betaEvents.map((item) => structuredClone(item))
      : [];
  }
}
