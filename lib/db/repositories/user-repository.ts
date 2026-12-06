import type { UserRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema, UserRecord } from "../schema.ts";

export class StorageUserRepository implements UserRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const data = await this.adapter.read();
    return data.users.find((u) => u.id === id) ?? null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    if (!email) return null;
    const normalized = email.trim().toLowerCase();
    const data = await this.adapter.read();
    return data.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  }

  async create(user: UserRecord): Promise<UserRecord> {
    const normalizedEmail = user.email.trim().toLowerCase();
    const record: UserRecord = {
      ...user,
      email: normalizedEmail,
    };

    await this.adapter.update((data) => {
      const existing = data.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (existing) {
        throw new Error("Email is already registered");
      }
      data.users.push(record);
    });

    return record;
  }

  async update(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null> {
    let result: UserRecord | null = null;

    await this.adapter.update((data) => {
      const index = data.users.findIndex((u) => u.id === id);
      if (index === -1) return;

      if (updates.email) {
        const normalizedEmail = updates.email.trim().toLowerCase();
        const existing = data.users.find((u) => u.email.toLowerCase() === normalizedEmail && u.id !== id);
        if (existing) {
          throw new Error("Email is already registered");
        }
        updates.email = normalizedEmail;
      }

      result = {
        ...data.users[index]!,
        ...updates,
        id, // Preserve immutable ID
      };
      data.users[index] = result;
    });

    return result;
  }

  async delete(id: string): Promise<boolean> {
    let deleted = false;
    await this.adapter.update((data) => {
      const initialLength = data.users.length;
      data.users = data.users.filter((u) => u.id !== id);
      deleted = data.users.length !== initialLength;
    });
    return deleted;
  }

  async list(): Promise<UserRecord[]> {
    const data = await this.adapter.read();
    return [...data.users];
  }
}
