import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import {
  FIGMA_OAUTH_STATE_COOKIE,
  FIGMA_OAUTH_STATE_TTL_MS,
  buildFigmaAuthorizationUrl,
  buildSafeFigmaOAuthDiagnostics,
  createSignedFigmaOAuthStateCookie,
  generateFigmaStateToken,
  getFigmaOAuthConfig,
  sanitizeFigmaReturnPath,
} from "@/lib/figma/figma-oauth";

export async function GET(request: NextRequest) {
  const redirectTo = sanitizeFigmaReturnPath(request.nextUrl.searchParams.get("redirect"));
  const session = await getSession();

  if (!session || session.user.isGuest) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", redirectTo);
    const response = NextResponse.redirect(loginUrl, { status: 302 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const config = getFigmaOAuthConfig(request.url);
  if (!config) {
    console.warn(
      "[figma-oauth] OAuth start blocked: missing configuration.",
      buildSafeFigmaOAuthDiagnostics(null),
    );
    const returnUrl = new URL(redirectTo, request.url);
    returnUrl.searchParams.delete("figma_connected");
    returnUrl.searchParams.set("figma_error", "figma_not_configured");
    const response = NextResponse.redirect(returnUrl, { status: 302 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const state = generateFigmaStateToken();
  const stateCookie = await createSignedFigmaOAuthStateCookie({
    state,
    userId: session.user.id,
    redirectTo,
  });

  const authorizationUrl = buildFigmaAuthorizationUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
  });

  console.info(
    "[figma-oauth] Redirecting to Figma authorization.",
    buildSafeFigmaOAuthDiagnostics(config),
  );

  const response = NextResponse.redirect(authorizationUrl, { status: 302 });
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set({
    name: FIGMA_OAUTH_STATE_COOKIE,
    value: stateCookie,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/figma",
    maxAge: Math.floor(FIGMA_OAUTH_STATE_TTL_MS / 1000),
  });

  return response;
}
