import type { AuthCredentials, AuthMethod, AuthProvider, AuthResult, StoredUser, User, UserSession } from "./types.ts";
import { createSessionToken, hashPassword, verifyPassword, verifySessionToken } from "./crypto.ts";
import { isReservedAdminEmail } from "./admin.ts";
import { getUserStore, InMemoryUserStore } from "./store.ts";

export const SESSION_COOKIE_NAME = "gocara_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const GUEST_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export function validateEmail(email?: string): { ok: boolean; reason?: string } {
  if (!email || typeof email !== "string" || !email.trim()) {
    return { ok: false, reason: "Email is required" };
  }
  if (!EMAIL_REGEX.test(email.trim())) {
    return { ok: false, reason: "Please provide a valid email address" };
  }
  return { ok: true };
}

export function validatePassword(password?: string): { ok: boolean; reason?: string } {
  if (!password || typeof password !== "string") {
    return { ok: false, reason: "Password is required" };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reason: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long` };
  }
  return { ok: true };
}

export class AuthService implements AuthProvider {
  readonly id = "gocara-credentials-provider";
  private store: InMemoryUserStore;

  constructor(store?: InMemoryUserStore) {
    this.store = store ?? getUserStore();
  }

  usesStore(store: InMemoryUserStore): boolean {
    return this.store === store;
  }

  async signIn(credentials: AuthCredentials): Promise<AuthResult> {
    if (credentials.isGuest) {
      return {
        status: "unauthenticated",
        reason: "Registered Gocara account required. Guest sessions are disabled.",
      };
    }

    const emailValidation = validateEmail(credentials.email);
    if (!emailValidation.ok) {
      return { status: "unauthenticated", reason: emailValidation.reason! };
    }
    const email = credentials.email!;

    if (!credentials.password) {
      return { status: "unauthenticated", reason: "Password is required" };
    }

    const storedUser = await this.store.getUserByEmail(email);
    if (!storedUser) {
      return { status: "unauthenticated", reason: "Invalid email or password" };
    }

    const isMatch = await verifyPassword(credentials.password, storedUser.passwordHash);
    if (!isMatch) {
      return { status: "unauthenticated", reason: "Invalid email or password" };
    }

    const user = this.sanitizeUser(storedUser);
    const session = this.buildSession(user, SESSION_TTL_MS, {
      authMethod: "password",
      provider: "password",
    });
    const sessionToken = await createSessionToken(session);

    return {
      status: "authenticated",
      user,
      sessionToken,
      expiresAt: session.expiresAt,
    };
  }

  async signUp(credentials: AuthCredentials): Promise<AuthResult> {
    const emailValidation = validateEmail(credentials.email);
    if (!emailValidation.ok) {
      return { status: "error", reason: emailValidation.reason! };
    }
    const email = credentials.email!;

    if (isReservedAdminEmail(email)) {
      return {
        status: "error",
        reason: "This email address is reserved and cannot be registered with a password.",
      };
    }

    const passwordValidation = validatePassword(credentials.password);
    if (!passwordValidation.ok) {
      return { status: "error", reason: passwordValidation.reason! };
    }

    const existingUser = await this.store.getUserByEmail(email);
    if (existingUser) {
      return { status: "error", reason: "Email is already registered" };
    }

    const passwordHash = await hashPassword(credentials.password!);
    const id = `user-${typeof globalThis.crypto?.randomUUID === "function" ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2, 10)}`;
    const name = credentials.name?.trim() || email.split("@")[0] || "Designer";

    const storedUser: StoredUser = {
      id,
      email: email.trim().toLowerCase(),
      name,
      createdAt: new Date().toISOString(),
      passwordHash,
      isGuest: false,
    };

    await this.store.createUser(storedUser);

    const user = this.sanitizeUser(storedUser);
    const session = this.buildSession(user, SESSION_TTL_MS, {
      authMethod: "password",
      provider: "password",
    });
    const sessionToken = await createSessionToken(session);

    return {
      status: "authenticated",
      user,
      sessionToken,
      expiresAt: session.expiresAt,
    };
  }

  /**
   * Sign in or register a user backed by a server-verified external OAuth identity (e.g. Google).
   */
  async signInWithVerifiedOAuth(profile: {
    email: string;
    name?: string;
    avatarUrl?: string;
    provider: "google";
    providerAccountId?: string;
  }): Promise<AuthResult> {
    const emailValidation = validateEmail(profile.email);
    if (!emailValidation.ok) {
      return { status: "error", reason: emailValidation.reason! };
    }

    const normalizedEmail = profile.email.trim().toLowerCase();
    let storedUser = await this.store.getUserByEmail(normalizedEmail);

    if (storedUser) {
      if (storedUser.isGuest) {
        return {
          status: "unauthenticated",
          reason: "Guest sessions cannot sign in with OAuth.",
        };
      }
    } else {
      // Generate an unguessable random credential hash so OAuth-created accounts cannot log in via password guessing
      const randomBytes = new Uint8Array(32);
      if (typeof globalThis.crypto?.getRandomValues === "function") {
        globalThis.crypto.getRandomValues(randomBytes);
      }
      const randomSecret = Array.from(randomBytes, (b) => b.toString(16).padStart(2, "0")).join("");
      const passwordHash = await hashPassword(randomSecret);
      const sanitizedAccountId = profile.providerAccountId
        ?.trim()
        .replaceAll(/[^a-zA-Z0-9_-]/g, "");
      const id = sanitizedAccountId
        ? `user-${profile.provider}-${sanitizedAccountId}`
        : `user-${typeof globalThis.crypto?.randomUUID === "function" ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2, 10)}`;
      const name = profile.name?.trim() || normalizedEmail.split("@")[0] || "Designer";

      const newUser: StoredUser = {
        id,
        email: normalizedEmail,
        name,
        ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
        createdAt: new Date().toISOString(),
        passwordHash,
        isGuest: false,
      };

      storedUser = await this.store.createUser(newUser);
    }

    const user = this.sanitizeUser(storedUser);
    const googleSub = profile.providerAccountId?.trim() || undefined;
    const session = this.buildSession(user, SESSION_TTL_MS, {
      authMethod: profile.provider,
      provider: profile.provider,
      ...(googleSub ? { googleSub } : {}),
    });
    const sessionToken = await createSessionToken(session);

    return {
      status: "authenticated",
      user,
      sessionToken,
      expiresAt: session.expiresAt,
    };
  }

  async createGuestSession(): Promise<AuthResult> {
    return {
      status: "unauthenticated",
      reason: "Guest sessions are disabled. Please sign in or create a Gocara account.",
    };
  }

  async verifySession(sessionToken: string): Promise<UserSession | null> {
    const session = await verifySessionToken(sessionToken);
    if (!session || session.user.isGuest) return null;

    // Verify against local store if present, otherwise accept the HMAC-verified
    // stateless session across isolated serverless instances and cache locally.
    const byId = await this.store.getUserById(session.user.id);
    if (byId) {
      if (byId.isGuest) return null;
      return session;
    }

    const byEmail = await this.store.getUserByEmail(session.user.email);
    if (byEmail) {
      if (byEmail.isGuest) return null;
      return {
        ...session,
        user: this.sanitizeUser(byEmail),
      };
    }

    this.store.hydrateVerifiedUser(session.user);
    return session;
  }

  /**
   * Issue a normal Gocara browser session for an already server-verified registered user
   * (e.g., via single-use Figma plugin handoff). Leaves authMethod unset so Google-only admin checks remain fail-closed.
   */
  async issueSessionForVerifiedUser(user: User): Promise<{
    user: User;
    sessionToken: string;
    expiresAt: number;
    sessionId: string;
  }> {
    if (!user || !user.id || user.isGuest) {
      throw new Error("A registered non-guest Gocara user is required to establish a session.");
    }

    const sanitized: User = {
      id: user.id,
      email: user.email,
      name: user.name,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      createdAt: user.createdAt,
      isGuest: false,
    };

    const session = this.buildSession(sanitized, SESSION_TTL_MS);
    const sessionToken = await createSessionToken(session);

    return {
      user: sanitized,
      sessionToken,
      expiresAt: session.expiresAt,
      sessionId: session.sessionId,
    };
  }

  private sanitizeUser(storedUser: StoredUser): User {
    return {
      id: storedUser.id,
      email: storedUser.email,
      name: storedUser.name,
      avatarUrl: storedUser.avatarUrl,
      createdAt: storedUser.createdAt,
      isGuest: storedUser.isGuest,
    };
  }

  private buildSession(
    user: User,
    ttlMs: number,
    metadata: { authMethod?: AuthMethod; provider?: AuthMethod; googleSub?: string } = {},
  ): UserSession {
    const now = Date.now();
    const randomSuffix = typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10);
    return {
      user,
      sessionId: `sess-${randomSuffix}`,
      issuedAt: now,
      expiresAt: now + ttlMs,
      ...(metadata.authMethod ? { authMethod: metadata.authMethod } : {}),
      ...(metadata.provider ? { provider: metadata.provider } : {}),
      ...(metadata.googleSub ? { googleSub: metadata.googleSub } : {}),
    };
  }
}

// Global default instance
let defaultAuthService: AuthService | null = null;

export function getAuthService(): AuthService {
  const store = getUserStore();
  if (!defaultAuthService || !defaultAuthService.usesStore(store)) {
    defaultAuthService = new AuthService(store);
  }
  return defaultAuthService;
}
