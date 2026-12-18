export * from "./types.ts";
export {
  AuthService,
  getAuthService,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  GUEST_TTL_MS,
  validateEmail,
  validatePassword,
} from "./service.ts";
export {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
} from "./crypto.ts";
export {
  GOOGLE_OAUTH_STATE_COOKIE,
  GOOGLE_OAUTH_STATE_TTL_MS,
  sanitizeAuthRedirectPath,
  getGoogleOAuthConfig,
  generateGoogleStateToken,
  buildGoogleAuthorizationUrl,
  createSignedGoogleOAuthStateCookie,
  verifySignedGoogleOAuthStateCookie,
  exchangeGoogleCodeForTokens,
  verifyGoogleIdentity,
} from "./google-oauth.ts";
export {
  DEFAULT_RESERVED_ADMIN_EMAIL,
  AdminUnauthorizedError,
  AdminForbiddenError,
  getConfiguredAdminGoogleSub,
  getReservedAdminEmails,
  isReservedAdminEmail,
  isAdminSession,
  assertAdminSession,
  isAdminPagePath,
  isAdminApiPath,
  evaluateAdminRouteAccess,
} from "./admin.ts";
