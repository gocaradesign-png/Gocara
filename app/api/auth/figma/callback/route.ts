import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import {
  FIGMA_OAUTH_STATE_COOKIE,
  FIGMA_OAUTH_TOKEN_COOKIE,
  exchangeFigmaCodeForTokens,
  getFigmaOAuthConfig,
  sanitizeFigmaReturnPath,
  saveUserFigmaOAuthCredential,
  verifySignedFigmaOAuthStateCookie,
} from "@/lib/figma/figma-oauth";

function clearStateCookie(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set({
    name: FIGMA_OAUTH_STATE_COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/figma",
    maxAge: 0,
  });
  return response;
}

function buildReturnResponse(
  request: NextRequest,
  targetPath: string,
  statusParams: { figma_connected?: string; figma_error?: string },
): NextResponse {
  const safePath = sanitizeFigmaReturnPath(targetPath);
  const url = new URL(safePath, request.url);
  url.searchParams.delete("figma_connected");
  url.searchParams.delete("figma_error");
  if (statusParams.figma_connected) {
    url.searchParams.set("figma_connected", statusParams.figma_connected);
  }
  if (statusParams.figma_error) {
    url.searchParams.set("figma_error", statusParams.figma_error);
  }
  return clearStateCookie(NextResponse.redirect(url, { status: 302 }));
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "session_required");
    return clearStateCookie(NextResponse.redirect(loginUrl, { status: 302 }));
  }

  const stateCookie = request.cookies.get(FIGMA_OAUTH_STATE_COOKIE)?.value;
  const returnedState = request.nextUrl.searchParams.get("state");
  const verifiedState = await verifySignedFigmaOAuthStateCookie(
    stateCookie,
    returnedState,
    session.user.id,
  );
  const fallbackReturnPath = verifiedState?.redirectTo ?? "/projects";

  const figmaError = request.nextUrl.searchParams.get("error");
  if (figmaError) {
    const mappedError =
      figmaError === "access_denied" ? "figma_cancelled" : "figma_auth_failed";
    return buildReturnResponse(request, fallbackReturnPath, { figma_error: mappedError });
  }

  const config = getFigmaOAuthConfig(request.url);
  if (!config) {
    return buildReturnResponse(request, fallbackReturnPath, {
      figma_error: "figma_not_configured",
    });
  }

  const code = request.nextUrl.searchParams.get("code")?.trim();
  if (!verifiedState || !code) {
    return buildReturnResponse(request, fallbackReturnPath, {
      figma_error: "figma_state_invalid",
    });
  }

  try {
    const token = await exchangeFigmaCodeForTokens({
      code,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: config.redirectUri,
    });

    const { credential, cookieValue } = await saveUserFigmaOAuthCredential({
      userId: session.user.id,
      token,
    });

    const response = buildReturnResponse(request, verifiedState.redirectTo, {
      figma_connected: "1",
    });
    response.cookies.set({
      name: FIGMA_OAUTH_TOKEN_COOKIE,
      value: cookieValue,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: new Date(credential.expiresAt),
    });
    return response;
  } catch (error) {
    const rawReason = error instanceof Error ? error.message : "UnknownError";
    const firstLine = rawReason.split(/\r?\n/, 1)[0]?.trim() || "TokenExchangeError";
    const safeReason =
      /fig[dur]_|basic\s+|bearer\s+|client_secret|access_token|refresh_token|code=/i.test(firstLine)
        ? "Figma OAuth token exchange failed."
        : firstLine.slice(0, 160);
    console.warn("[figma-oauth] Token exchange failed in callback.", { reason: safeReason });
    return buildReturnResponse(request, verifiedState.redirectTo, {
      figma_error: "figma_auth_failed",
    });
  }
}
