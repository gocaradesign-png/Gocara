import { NextRequest, NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  GOOGLE_OAUTH_STATE_TTL_MS,
  buildGoogleAuthorizationUrl,
  createSignedGoogleOAuthStateCookie,
  generateGoogleStateToken,
  getGoogleOAuthConfig,
  sanitizeAuthRedirectPath,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  const config = getGoogleOAuthConfig(request.url);
  if (!config) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "google_not_configured");
    const response = NextResponse.redirect(loginUrl, { status: 302 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const redirectTo = sanitizeAuthRedirectPath(request.nextUrl.searchParams.get("redirect"));
  const state = generateGoogleStateToken();
  const stateCookie = await createSignedGoogleOAuthStateCookie({ state, redirectTo });

  const authorizationUrl = buildGoogleAuthorizationUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
  });

  const response = NextResponse.redirect(authorizationUrl, { status: 302 });
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set({
    name: GOOGLE_OAUTH_STATE_COOKIE,
    value: stateCookie,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: Math.floor(GOOGLE_OAUTH_STATE_TTL_MS / 1000),
  });

  return response;
}
