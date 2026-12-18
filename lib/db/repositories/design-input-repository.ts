import type { DesignInputRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema, DesignInputRecord } from "../schema.ts";

export class StorageDesignInputRepository implements DesignInputRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<DesignInputRecord | null> {
    const data = await this.adapter.read();
    return data.designInputs.find((i) => i.id === id) ?? null;
  }

  async findByProjectId(projectId: string): Promise<DesignInputRecord[]> {
    const data = await this.adapter.read();
    return data.designInputs.filter((i) => i.projectId === projectId);
  }

  async create(input: DesignInputRecord): Promise<DesignInputRecord> {
    const record: DesignInputRecord = {
      ...input,
      createdAt: input.createdAt || new Date().toISOString(),
    };

    await this.adapter.update((data) => {
      const existing = data.designInputs.find((i) => i.id === input.id);
      if (existing) {
        throw new Error(`DesignInput with ID '${input.id}' already exists`);
      }
      data.designInputs.push(record);
    });

    return record;
  }

  async update(id: string, updates: Partial<DesignInputRecord>): Promise<DesignInputRecord | null> {
    let result: DesignInputRecord | null = null;

    await this.adapter.update((data) => {
      const index = data.designInputs.findIndex((i) => i.id === id);
      if (index === -1) return;

      result = {
        ...data.designInputs[index]!,
        ...updates,
        id,
        updatedAt: new Date().toISOString(),
      };
      data.designInputs[index] = result;
    });

    return result;
  }

  async list(): Promise<DesignInputRecord[]> {
    const data = await this.adapter.read();
    return [...data.designInputs];
  }

  async delete(id: string): Promise<boolean> {
    let deleted = false;
    await this.adapter.update((data) => {
      const initialLength = data.designInputs.length;
      data.designInputs = data.designInputs.filter((i) => i.id !== id);
      deleted = data.designInputs.length !== initialLength;
    });
    return deleted;
  }
}
