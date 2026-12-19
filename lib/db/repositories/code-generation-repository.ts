import type { CodeGenerationRecord } from "../../domain/code-generation.ts";
import type { CodeGenerationRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema } from "../schema.ts";

function cloneRecord(record: CodeGenerationRecord): CodeGenerationRecord {
  return structuredClone(record);
}

export class StorageCodeGenerationRepository implements CodeGenerationRepository {
  private readonly adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async recordGeneration(record: CodeGenerationRecord): Promise<CodeGenerationRecord> {
    const saved = cloneRecord(record);
    await this.adapter.update((data) => {
      const list = data.codeGenerations ?? [];
      const idx = list.findIndex((item) => item.id === saved.id);
      if (idx >= 0) {
        list[idx] = saved;
      } else {
        list.unshift(saved);
      }
      data.codeGenerations = list;
    });
    return cloneRecord(saved);
  }

  async listByProject(projectId: string): Promise<CodeGenerationRecord[]> {
    const data = await this.adapter.read();
    return (data.codeGenerations ?? [])
      .filter((item) => item.projectId === projectId)
      .sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt))
      .map(cloneRecord);
  }
}
