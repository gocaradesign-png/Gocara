export type AuthMethod = "password" | "google";

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  createdAt: string;
  isGuest?: boolean;
}

export interface UserSession {
  user: User;
  sessionId: string;
  expiresAt: number; // Unix timestamp in milliseconds
  issuedAt: number; // Unix timestamp in milliseconds
  authMethod?: AuthMethod;
  provider?: AuthMethod;
  googleSub?: string;
}

export interface AuthCredentials {
  email?: string;
  password?: string;
  name?: string;
  isGuest?: boolean;
}

export type AuthResult =
  | {
    status: "authenticated";
    user: User;
    sessionToken: string;
    expiresAt: number;
  }
  | {
    status: "unauthenticated";
    reason: string;
  }
  | {
    status: "error";
    reason: string;
  };

export interface StoredUser extends User {
  passwordHash: string;
}

export interface AuthProvider {
  readonly id: string;
  signIn(credentials: AuthCredentials): Promise<AuthResult>;
  signUp(credentials: AuthCredentials): Promise<AuthResult>;
  createGuestSession(): Promise<AuthResult>;
  verifySession(sessionToken: string): Promise<UserSession | null>;
}
