import type { SessionActivityRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema, UserSessionActivityRecord } from "../schema.ts";

const MAX_RETAINED_SESSIONS = 1000;

export class StorageSessionActivityRepository implements SessionActivityRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async recordLogin(entry: {
    sessionId: string;
    userId: string;
    userEmail?: string;
    userName?: string;
    loginAt: string;
  }): Promise<UserSessionActivityRecord> {
    let saved!: UserSessionActivityRecord;

    await this.adapter.update((data) => {
      if (!Array.isArray(data.userSessions)) {
        data.userSessions = [];
      }

      const existingIdx = data.userSessions.findIndex((s) => s.sessionId === entry.sessionId);
      const record: UserSessionActivityRecord = {
        sessionId: entry.sessionId,
        userId: entry.userId,
        ...(entry.userEmail ? { userEmail: entry.userEmail } : {}),
        ...(entry.userName ? { userName: entry.userName } : {}),
        loginAt: entry.loginAt,
        lastActiveAt: entry.loginAt,
      };

      if (existingIdx !== -1) {
        data.userSessions[existingIdx] = record;
      } else {
        data.userSessions.unshift(record);
        if (data.userSessions.length > MAX_RETAINED_SESSIONS) {
          data.userSessions = data.userSessions.slice(0, MAX_RETAINED_SESSIONS);
        }
      }
      saved = record;
    });

    return saved;
  }

  async touchActivity(entry: {
    sessionId: string;
    userId: string;
    userEmail?: string;
    userName?: string;
    fallbackLoginAt?: string;
    activeAt: string;
  }): Promise<UserSessionActivityRecord | null> {
    let saved: UserSessionActivityRecord | null = null;

    await this.adapter.update((data) => {
      if (!Array.isArray(data.userSessions)) {
        data.userSessions = [];
      }

      const existingIdx = data.userSessions.findIndex((s) => s.sessionId === entry.sessionId);
      if (existingIdx !== -1) {
        const current = data.userSessions[existingIdx]!;
        // Do not overwrite an explicitly logged-out session back to active
        if (current.logoutAt) {
          saved = current;
          return;
        }
        const updated: UserSessionActivityRecord = {
          ...current,
          ...(entry.userEmail ? { userEmail: entry.userEmail } : {}),
          ...(entry.userName ? { userName: entry.userName } : {}),
          lastActiveAt: entry.activeAt,
        };
        data.userSessions[existingIdx] = updated;
        saved = updated;
        return;
      }

      const created: UserSessionActivityRecord = {
        sessionId: entry.sessionId,
        userId: entry.userId,
        ...(entry.userEmail ? { userEmail: entry.userEmail } : {}),
        ...(entry.userName ? { userName: entry.userName } : {}),
        loginAt: entry.fallbackLoginAt || entry.activeAt,
        lastActiveAt: entry.activeAt,
      };
      data.userSessions.unshift(created);
      if (data.userSessions.length > MAX_RETAINED_SESSIONS) {
        data.userSessions = data.userSessions.slice(0, MAX_RETAINED_SESSIONS);
      }
      saved = created;
    });

    return saved;
  }

  async recordLogout(sessionId: string, logoutAt: string): Promise<UserSessionActivityRecord | null> {
    let saved: UserSessionActivityRecord | null = null;

    await this.adapter.update((data) => {
      if (!Array.isArray(data.userSessions)) {
        data.userSessions = [];
      }
      const existingIdx = data.userSessions.findIndex((s) => s.sessionId === sessionId);
      if (existingIdx === -1) return;

      const updated: UserSessionActivityRecord = {
        ...data.userSessions[existingIdx]!,
        logoutAt,
        lastActiveAt: logoutAt,
      };
      data.userSessions[existingIdx] = updated;
      saved = updated;
    });

    return saved;
  }

  async list(): Promise<UserSessionActivityRecord[]> {
    const data = await this.adapter.read();
    return Array.isArray(data.userSessions) ? [...data.userSessions] : [];
  }
}
