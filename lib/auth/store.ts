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
    this.seedDemoUser();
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
    this.usersByEmail.set(demoUser.email.toLowerCase(), demoUser);
    this.usersById.set(demoUser.id, demoUser);
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    if (!email) return null;
    const normalized = email.trim().toLowerCase();
    if (this.userRepo) {
      const fromDb = await this.userRepo.findByEmail(normalized);
      if (fromDb) {
        this.usersByEmail.set(normalized, fromDb);
        this.usersById.set(fromDb.id, fromDb);
        return fromDb;
      }
    }
    return this.usersByEmail.get(normalized) ?? null;
  }

  async getUserById(id: string): Promise<StoredUser | null> {
    if (!id) return null;
    if (this.userRepo) {
      const fromDb = await this.userRepo.findById(id);
      if (fromDb) {
        this.usersByEmail.set(fromDb.email.toLowerCase(), fromDb);
        this.usersById.set(fromDb.id, fromDb);
        return fromDb;
      }
    }
    return this.usersById.get(id) ?? null;
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    const normalizedEmail = user.email.trim().toLowerCase();
    if (this.usersByEmail.has(normalizedEmail)) {
      throw new Error("Email is already registered");
    }

    let stored: StoredUser;
    if (this.userRepo) {
      stored = await this.userRepo.create(user);
    } else {
      stored = {
        ...user,
        email: normalizedEmail,
      };
    }

    this.usersByEmail.set(normalizedEmail, stored);
    this.usersById.set(stored.id, stored);
    return stored;
  }

  /**
   * Cache a stateless HMAC-verified user inside the current worker instance when a
   * separate serverless function created the user and issued their session cookie.
   */
  hydrateVerifiedUser(user: User): StoredUser {
    const normalizedEmail = user.email.trim().toLowerCase();
    const existing = this.usersById.get(user.id) ?? this.usersByEmail.get(normalizedEmail);
    if (existing) {
      return existing;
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
    this.usersByEmail.set(normalizedEmail, hydrated);
    this.usersById.set(hydrated.id, hydrated);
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
    this.seedDemoUser();
  }
}

// Global singleton instance for in-memory persistence during dev server run
declare global {
  var __gocaraUserStore: InMemoryUserStore | undefined;
}

export function getUserStore(): InMemoryUserStore {
  if (!globalThis.__gocaraUserStore) {
    const db = getDatabase();
    globalThis.__gocaraUserStore = new InMemoryUserStore(db.users);
  }
  return globalThis.__gocaraUserStore;
}
