import { connection, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getSession, getSessionCookieOptions } from "@/lib/auth/server";
import { getAuthService, SESSION_COOKIE_NAME } from "@/lib/auth/service";
import { getDatabase } from "@/lib/db";
import {
  PluginHandoffError,
  redeemPluginBrowserHandoff,
  resolveCanonicalPluginHandoffOrigin,
} from "@/lib/figma/plugin-handoff";

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildHandoffErrorHtml(title: string, message: string, loginHref: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — Gocara</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: #f5f2ec;
      color: #111622;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: #ffffff;
      border: 1px solid #e4ded3;
      border-radius: 14px;
      padding: 28px 24px;
      box-shadow: 0 8px 24px rgba(17, 22, 34, 0.06);
    }
    .eyebrow {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #6b7280;
      margin-bottom: 10px;
    }
    h1 {
      margin: 0 0 10px 0;
      font-size: 20px;
      line-height: 1.3;
      color: #111622;
    }
    p {
      margin: 0 0 20px 0;
      font-size: 14px;
      line-height: 1.55;
      color: #4b5563;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 10px 16px;
      border-radius: 9px;
      background: #111622;
      color: #ffffff;
      text-decoration: none;
      font-size: 13.5px;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">Gocara Figma Plugin Handoff</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <a class="btn" href="${escapeHtml(loginHref)}">Open Gocara</a>
  </main>
</body>
</html>`;
}

function createErrorResponse(
  request: Request,
  status: number,
  code: string,
  message: string,
): NextResponse {
  const accept = request.headers.get("accept") ?? "";
  const origin = resolveCanonicalPluginHandoffOrigin(request.url, request.headers);
  const commonHeaders: Record<string, string> = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  };

  if (accept.includes("text/html")) {
    const title =
      code === "already_consumed"
        ? "This audit link has already been used"
        : code === "expired_handoff"
          ? "This audit link has expired"
          : code === "wrong_user"
            ? "Signed in with a different Gocara account"
            : "Unable to verify Figma plugin handoff";
    return new NextResponse(buildHandoffErrorHtml(title, message, `${origin}/home`), {
      status,
      headers: {
        ...commonHeaders,
        "Content-Type": "text/html; charset=utf-8",
      },
    });
  }

  return NextResponse.json(
    { ok: false, error: message, code },
    { status, headers: commonHeaders },
  );
}

export async function GET(request: Request) {
  await connection();
  const existingSession = await getSession();

  try {
    const parsedUrl = new URL(request.url);
    const rawHandoff = parsedUrl.searchParams.get("handoff");

    const db = getDatabase();
    const authService = getAuthService();

    const redeemed = await redeemPluginBrowserHandoff(db, {
      rawToken: rawHandoff,
      existingSession,
      issueSession: (user) => authService.issueSessionForVerifiedUser(user),
    });

    const canonicalOrigin = resolveCanonicalPluginHandoffOrigin(request.url, request.headers);
    const targetUrl = new URL(redeemed.redirectPath, canonicalOrigin);

    const response = NextResponse.redirect(targetUrl, {
      status: 302,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });

    if (redeemed.sessionToSet) {
      response.cookies.set(
        SESSION_COOKIE_NAME,
        redeemed.sessionToSet.sessionToken,
        getSessionCookieOptions(redeemed.sessionToSet.expiresAt),
      );
    }

    return response;
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof PluginHandoffError) {
      return createErrorResponse(request, error.status, error.code, error.message);
    }

    console.error("Plugin browser handoff failed.", error instanceof Error ? error.name : "UnknownError");
    return createErrorResponse(
      request,
      500,
      "handoff_failed",
      "Unable to open your Gocara audit right now. Please sign in and open your project from Gocara.",
    );
  }
}
