import type { AuditRepository, StorageAdapter } from "../interfaces.ts";
import type { AuditIssueRecord, AuditRecord, DatabaseSchema } from "../schema.ts";

export class StorageAuditRepository implements AuditRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<AuditRecord | null> {
    const data = await this.adapter.read();
    return data.audits.find((a) => a.id === id) ?? null;
  }

  async findByProjectId(projectId: string): Promise<AuditRecord[]> {
    const data = await this.adapter.read();
    return data.audits.filter((a) => a.projectId === projectId);
  }

  async create(audit: AuditRecord): Promise<AuditRecord> {
    const record: AuditRecord = {
      ...audit,
      createdAt: audit.createdAt || new Date().toISOString(),
    };

    await this.adapter.update((data) => {
      const existing = data.audits.find((a) => a.id === audit.id);
      if (existing) {
        throw new Error(`Audit with ID '${audit.id}' already exists`);
      }
      data.audits.push(record);
    });

    return record;
  }

  async update(id: string, updates: Partial<AuditRecord>): Promise<AuditRecord | null> {
    let result: AuditRecord | null = null;

    await this.adapter.update((data) => {
      const index = data.audits.findIndex((a) => a.id === id);
      if (index === -1) return;

      result = {
        ...data.audits[index]!,
        ...updates,
        id,
      };
      data.audits[index] = result;
    });

    return result;
  }

  async saveIssues(issues: AuditIssueRecord[]): Promise<void> {
    if (!issues || issues.length === 0) return;

    await this.adapter.update((data) => {
      for (const issue of issues) {
        const index = data.issues.findIndex((i) => i.id === issue.id);
        if (index !== -1) {
          data.issues[index] = issue;
        } else {
          data.issues.push(issue);
        }
      }
    });
  }

  async findIssuesByAuditId(auditId: string): Promise<AuditIssueRecord[]> {
    const data = await this.adapter.read();
    return data.issues.filter((i) => i.auditId === auditId);
  }

  async list(): Promise<AuditRecord[]> {
    const data = await this.adapter.read();
    return [...data.audits];
  }

  async delete(id: string): Promise<boolean> {
    let deleted = false;
    await this.adapter.update((data) => {
      const initialLength = data.audits.length;
      data.audits = data.audits.filter((a) => a.id !== id);
      data.issues = data.issues.filter((i) => i.auditId !== id);
      deleted = data.audits.length !== initialLength;
    });
    return deleted;
  }
}
