import "server-only";
import { cookies } from "next/headers";
import type { User, UserSession } from "./types.ts";
import { getAuthService, SESSION_COOKIE_NAME } from "./service.ts";

export class UnauthorizedError extends Error {
  constructor(message: string = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function getSessionCookieOptions(expiresAt?: number) {
  const isProduction = process.env.NODE_ENV === "production";
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    ...(expiresAt ? { expires: new Date(expiresAt) } : {}),
  };
}

/**
 * Retrieve the current authenticated session from the request cookies.
 * Works inside Next.js Server Components, Server Actions, and Route Handlers.
 */
export async function getSession(): Promise<UserSession | null> {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME);
    if (!sessionCookie || !sessionCookie.value) {
      return null;
    }

    const authService = getAuthService();
    return await authService.verifySession(sessionCookie.value);
  } catch {
    return null;
  }
}

/**
 * Retrieve the current user from the session, or null if unauthenticated.
 */
export async function getCurrentUser(): Promise<User | null> {
  const session = await getSession();
  return session ? session.user : null;
}

/**
 * Require an authenticated session; throws UnauthorizedError if unauthenticated.
 */
export async function requireAuth(): Promise<UserSession> {
  const session = await getSession();
  if (!session) {
    throw new UnauthorizedError("You must be signed in to perform this action.");
  }
  return session;
}
