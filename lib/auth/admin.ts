import { constantTimeEqual } from "./crypto.ts";
import type { UserSession } from "./types.ts";

export const DEFAULT_RESERVED_ADMIN_EMAIL = "gocara.design@gmail.com";

export class AdminUnauthorizedError extends Error {
  constructor(message: string = "Authentication required") {
    super(message);
    this.name = "AdminUnauthorizedError";
  }
}

export class AdminForbiddenError extends Error {
  constructor(message: string = "Admin access denied") {
    super(message);
    this.name = "AdminForbiddenError";
  }
}

/**
 * Read the configured Google subject ID (`sub`) for the Gocara owner from server env.
 * Fails closed (returns null) when unset or blank.
 */
export function getConfiguredAdminGoogleSub(overrideValue?: string): string | null {
  const raw = overrideValue !== undefined ? overrideValue : process.env.GOCARA_ADMIN_GOOGLE_SUB;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Return the set of normalized email addresses reserved for the Gocara owner.
 * Reserved emails cannot be registered via standard password signup.
 */
export function getReservedAdminEmails(overrideAdminEmail?: string): Set<string> {
  const reserved = new Set<string>([DEFAULT_RESERVED_ADMIN_EMAIL]);
  const configured =
    overrideAdminEmail !== undefined ? overrideAdminEmail : process.env.GOCARA_ADMIN_EMAIL;
  if (typeof configured === "string") {
    for (const part of configured.split(",")) {
      const normalized = part.trim().toLowerCase();
      if (normalized) {
        reserved.add(normalized);
      }
    }
  }
  return reserved;
}

/**
 * Check whether an email address is reserved for the owner account.
 */
export function isReservedAdminEmail(email?: string, overrideAdminEmail?: string): boolean {
  if (!email || typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getReservedAdminEmails(overrideAdminEmail).has(normalized);
}

/**
 * Authorize an admin session using strict fail-closed verification:
 * 1. Valid non-guest authenticated session
 * 2. Signed with Google OAuth (`authMethod === "google"` and `provider === "google"`)
 * 3. `GOCARA_ADMIN_GOOGLE_SUB` configured on the server
 * 4. Verified Google subject ID (`googleSub`) matching `GOCARA_ADMIN_GOOGLE_SUB`
 *
 * Email alone is NEVER sufficient for admin authorization.
 */
export function isAdminSession(
  session: UserSession | null | undefined,
  configuredAdminSub?: string,
): boolean {
  if (!session || !session.user || session.user.isGuest) {
    return false;
  }

  const expectedSub = getConfiguredAdminGoogleSub(configuredAdminSub);
  if (!expectedSub) {
    return false;
  }

  if (session.authMethod !== "google" || session.provider !== "google") {
    return false;
  }

  const sessionSub = typeof session.googleSub === "string" ? session.googleSub.trim() : "";
  if (!sessionSub) {
    return false;
  }

  const encoder = new TextEncoder();
  return constantTimeEqual(encoder.encode(sessionSub), encoder.encode(expectedSub));
}

/**
 * Assert that a session belongs to the authenticated Gocara owner admin.
 * Throws AdminUnauthorizedError when unauthenticated or AdminForbiddenError otherwise.
 */
export function assertAdminSession(
  session: UserSession | null | undefined,
  configuredAdminSub?: string,
): UserSession {
  if (!session || !session.user || session.user.isGuest) {
    throw new AdminUnauthorizedError("You must be signed in to access this resource.");
  }

  if (!isAdminSession(session, configuredAdminSub)) {
    throw new AdminForbiddenError("Admin access is restricted to the verified Gocara owner.");
  }

  return session;
}

export function isAdminPagePath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function isAdminApiPath(pathname: string): boolean {
  return pathname === "/api/admin" || pathname.startsWith("/api/admin/");
}

export type AdminAccessDecision =
  | { allowed: true }
  | { allowed: false; action: "redirect-login"; status: 302 }
  | { allowed: false; action: "deny-json"; status: 401 | 403; error: string };

/**
 * Evaluate edge/proxy access control for `/admin` and `/api/admin/*`.
 * Fails closed whenever `GOCARA_ADMIN_GOOGLE_SUB` is absent or the session is not verified Google owner.
 */
export function evaluateAdminRouteAccess(
  pathname: string,
  session: UserSession | null | undefined,
  configuredAdminSub?: string,
): AdminAccessDecision {
  const isApi = isAdminApiPath(pathname);
  const isPage = isAdminPagePath(pathname);

  if (!isApi && !isPage) {
    return { allowed: true };
  }

  if (!session || !session.user || session.user.isGuest) {
    if (isApi) {
      return {
        allowed: false,
        action: "deny-json",
        status: 401,
        error: "Authentication required",
      };
    }
    return {
      allowed: false,
      action: "redirect-login",
      status: 302,
    };
  }

  if (!isAdminSession(session, configuredAdminSub)) {
    return {
      allowed: false,
      action: "deny-json",
      status: 403,
      error: "Admin access denied",
    };
  }

  return { allowed: true };
}
