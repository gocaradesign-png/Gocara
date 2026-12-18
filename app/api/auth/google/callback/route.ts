import { NextRequest, NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  SESSION_COOKIE_NAME,
  exchangeGoogleCodeForTokens,
  getAuthService,
  getGoogleOAuthConfig,
  verifyGoogleIdentity,
  verifySignedGoogleOAuthStateCookie,
} from "@/lib/auth";
import { recordUserLoginActivity } from "@/lib/analytics/tracking";

function buildLoginErrorResponse(request: NextRequest, errorCode: string): NextResponse {
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("error", errorCode);
  const response = NextResponse.redirect(loginUrl, { status: 302 });
  clearStateCookie(response);
  return response;
}

function clearStateCookie(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set({
    name: GOOGLE_OAUTH_STATE_COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const googleError = request.nextUrl.searchParams.get("error");
  if (googleError) {
    const mappedError =
      googleError === "access_denied" ? "google_cancelled" : "google_auth_failed";
    return buildLoginErrorResponse(request, mappedError);
  }

  const config = getGoogleOAuthConfig(request.url);
  if (!config) {
    return buildLoginErrorResponse(request, "google_not_configured");
  }

  const code = request.nextUrl.searchParams.get("code")?.trim();
  const returnedState = request.nextUrl.searchParams.get("state");
  const stateCookie = request.cookies.get(GOOGLE_OAUTH_STATE_COOKIE)?.value;

  const verifiedState = await verifySignedGoogleOAuthStateCookie(stateCookie, returnedState);
  if (!verifiedState || !code) {
    return buildLoginErrorResponse(request, "google_state_invalid");
  }

  try {
    const tokens = await exchangeGoogleCodeForTokens({
      code,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: config.redirectUri,
    });

    if (!tokens.id_token) {
      return buildLoginErrorResponse(request, "google_auth_failed");
    }

    const identity = await verifyGoogleIdentity({
      idToken: tokens.id_token,
      accessToken: tokens.access_token,
      expectedClientId: config.clientId,
    });

    const authService = getAuthService();
    const authResult = await authService.signInWithVerifiedOAuth({
      email: identity.email,
      name: identity.name,
      avatarUrl: identity.avatarUrl,
      provider: "google",
      providerAccountId: identity.sub,
    });

    if (
      authResult.status !== "authenticated" ||
      !authResult.sessionToken ||
      !authResult.expiresAt
    ) {
      return buildLoginErrorResponse(request, "google_auth_failed");
    }

    const verifiedSession = await authService.verifySession(authResult.sessionToken);
    if (verifiedSession) {
      await recordUserLoginActivity(verifiedSession);
    }

    const targetUrl = new URL(verifiedState.redirectTo, request.url);
    const response = NextResponse.redirect(targetUrl, { status: 302 });
    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: authResult.sessionToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: new Date(authResult.expiresAt),
    });

    return clearStateCookie(response);
  } catch (err) {
    const errorCode =
      err instanceof Error && err.message === "GOOGLE_EMAIL_UNVERIFIED"
        ? "google_email_unverified"
        : "google_auth_failed";
    return buildLoginErrorResponse(request, errorCode);
  }
}
