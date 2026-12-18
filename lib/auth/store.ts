import type { StoredUser, User } from "./types.ts";
import type { UserRepository } from "../db/index.ts";
import { getDatabase } from "../db/index.ts";

const DEMO_USER_ID = "user-demo-northstar";
const DEMO_USER_EMAIL = "demo@gocara.design";
const DEMO_USER_PASSWORD_HASH =
  "pbkdf2$sha256$100000$a5ac18501084dc3d20d68d48ad82b8ab$96d9198439c3b8815f5868e6991db0cd1e9d5bfd7eecd97ea1c542af5902d435";

export class InMemoryUserStore {
  private usersByEmail = new Map<string, StoredUser>();
  private usersById = new Map<string, StoredUser>();
  private userRepo?: UserRepository;

  constructor(userRepo?: UserRepository) {
    this.userRepo = userRepo;
    if (!this.userRepo) {
      this.seedDemoUser();
    }
  }

  usesRepository(repo: UserRepository | undefined): boolean {
    return this.userRepo === repo;
  }

  private setCacheEntry(user: StoredUser): void {
    this.evictCacheEntry(user.id, user.email);
    this.usersByEmail.set(user.email.trim().toLowerCase(), user);
    this.usersById.set(user.id, user);
  }

  private evictCacheEntry(id: string, email?: string): void {
    const existingById = this.usersById.get(id);
    if (existingById) {
      this.usersByEmail.delete(existingById.email.trim().toLowerCase());
      this.usersById.delete(id);
    }
    if (email) {
      this.usersByEmail.delete(email.trim().toLowerCase());
    }
  }

  private seedDemoUser(): void {
    const demoUser: StoredUser = {
      id: DEMO_USER_ID,
      email: DEMO_USER_EMAIL,
      name: "Demo Designer",
      avatarUrl: undefined,
      createdAt: "2026-01-01T00:00:00.000Z",
      passwordHash: DEMO_USER_PASSWORD_HASH,
      isGuest: false,
    };
    this.setCacheEntry(demoUser);
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    if (!email) return null;
    const normalized = email.trim().toLowerCase();
    if (this.userRepo) {
      const fromDb = await this.userRepo.findByEmail(normalized);
      if (fromDb) {
        this.setCacheEntry(fromDb);
        return fromDb;
      }
      const cached = this.usersByEmail.get(normalized);
      if (cached) {
        this.evictCacheEntry(cached.id, normalized);
      }
      return null;
    }
    return this.usersByEmail.get(normalized) ?? null;
  }

  async getUserById(id: string): Promise<StoredUser | null> {
    if (!id) return null;
    if (this.userRepo) {
      const fromDb = await this.userRepo.findById(id);
      if (fromDb) {
        this.setCacheEntry(fromDb);
        return fromDb;
      }
      this.evictCacheEntry(id);
      return null;
    }
    return this.usersById.get(id) ?? null;
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    const normalizedEmail = user.email.trim().toLowerCase();

    if (this.userRepo) {
      const stored = await this.userRepo.create(user);
      this.setCacheEntry(stored);
      return stored;
    }

    if (this.usersByEmail.has(normalizedEmail)) {
      throw new Error("Email is already registered");
    }

    const stored: StoredUser = {
      ...user,
      email: normalizedEmail,
    };
    this.setCacheEntry(stored);
    return stored;
  }

  async updateUser(id: string, updates: Partial<StoredUser>): Promise<StoredUser | null> {
    if (this.userRepo) {
      const previous = await this.userRepo.findById(id);
      const updated = await this.userRepo.update(id, updates);
      if (previous) {
        this.evictCacheEntry(id, previous.email);
      } else {
        this.evictCacheEntry(id);
      }
      if (updated) {
        this.setCacheEntry(updated);
      }
      return updated;
    }

    const existing = this.usersById.get(id);
    if (!existing) return null;

    let nextEmail = existing.email;
    if (updates.email !== undefined) {
      nextEmail = updates.email.trim().toLowerCase();
      const clash = this.usersByEmail.get(nextEmail);
      if (clash && clash.id !== id) {
        throw new Error("Email is already registered");
      }
    }

    this.evictCacheEntry(id, existing.email);
    const updated: StoredUser = {
      ...existing,
      ...updates,
      email: nextEmail,
      id,
    };
    this.setCacheEntry(updated);
    return updated;
  }

  async deleteUser(id: string): Promise<boolean> {
    if (this.userRepo) {
      const previous = await this.userRepo.findById(id);
      const deleted = await this.userRepo.delete(id);
      this.evictCacheEntry(id, previous?.email);
      return deleted;
    }

    const existing = this.usersById.get(id);
    if (!existing) return false;
    this.evictCacheEntry(id, existing.email);
    return true;
  }

  /**
   * Build a stateless HMAC-verified user payload when a separate serverless instance
   * created the session cookie; in repository-backed mode this never writes into DB lookup caches.
   */
  hydrateVerifiedUser(user: User): StoredUser {
    const normalizedEmail = user.email.trim().toLowerCase();
    if (!this.userRepo) {
      const existing = this.usersById.get(user.id) ?? this.usersByEmail.get(normalizedEmail);
      if (existing) {
        return existing;
      }
    }

    const hydrated: StoredUser = {
      id: user.id,
      email: normalizedEmail,
      name: user.name,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      createdAt: user.createdAt,
      passwordHash: "",
      isGuest: Boolean(user.isGuest),
    };
    if (!this.userRepo) {
      this.setCacheEntry(hydrated);
    }
    return hydrated;
  }

  createGuestUser(): User {
    const randomSuffix = typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
    const id = `guest-${randomSuffix}`;
    const guestUser: User = {
      id,
      email: `guest-${randomSuffix}@guest.gocara.design`,
      name: "Guest Designer",
      createdAt: new Date().toISOString(),
      isGuest: true,
    };
    return guestUser;
  }

  reset(): void {
    this.usersByEmail.clear();
    this.usersById.clear();
    if (!this.userRepo) {
      this.seedDemoUser();
    }
  }
}

// Global singleton instance for in-memory persistence during dev server run
declare global {
  var __gocaraUserStore: InMemoryUserStore | undefined;
}

export function getUserStore(): InMemoryUserStore {
  const db = getDatabase();
  if (!globalThis.__gocaraUserStore || !globalThis.__gocaraUserStore.usesRepository(db.users)) {
    globalThis.__gocaraUserStore = new InMemoryUserStore(db.users);
  }
  return globalThis.__gocaraUserStore;
}
