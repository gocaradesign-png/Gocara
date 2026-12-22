import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import {
  issuePluginBrowserHandoff,
  PluginHandoffError,
  resolveCanonicalPluginHandoffOrigin,
  resolveCanonicalPluginUser,
} from "@/lib/figma/plugin-handoff";
import {
  buildFigmaPluginCorsHeaders,
  extractBearerTokenFromRequest,
  verifyFigmaPluginToken,
} from "@/lib/figma/plugin-token";
import { auditRateLimiter, getClientIp } from "@/lib/security/rate-limiter";

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: buildFigmaPluginCorsHeaders(request),
  });
}

export async function POST(request: Request) {
  const corsHeaders = buildFigmaPluginCorsHeaders(request);

  try {
    const clientIp = getClientIp(request);
    const rateLimit = auditRateLimiter.consume(clientIp);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { ok: false, error: "Too many handoff requests. Please try again in a moment." },
        {
          status: 429,
          headers: {
            ...corsHeaders,
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        },
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { ok: false, error: "Expected application/json request body." },
        { status: 415, headers: corsHeaders },
      );
    }

    const bearerToken = extractBearerTokenFromRequest(request);
    const db = getDatabase();
    const handoffOrigin = resolveCanonicalPluginHandoffOrigin(request.url, request.headers);
    let authenticatedUser: { id: string; email: string; name: string } | null = null;

    if (bearerToken) {
      const claims = await verifyFigmaPluginToken(bearerToken, {
        expectedOrigin: handoffOrigin,
      });
      if (!claims) {
        return NextResponse.json(
          {
            ok: false,
            error: "Invalid, expired, or wrong-environment Gocara plugin token. Copy a fresh token from this Gocara environment and try again.",
          },
          { status: 401, headers: corsHeaders },
        );
      }
      authenticatedUser = await resolveCanonicalPluginUser(db, claims);
    } else {
      const session = await getSession();
      if (session && !session.user.isGuest) {
        authenticatedUser = {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
        };
      }
    }

    if (!authenticatedUser) {
      return NextResponse.json(
        {
          ok: false,
          error: "Authentication required. Connect your Gocara plugin token and try again.",
        },
        { status: 401, headers: corsHeaders },
      );
    }

    let body: unknown;
    try {
      body = (await request.json()) as unknown;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON body." },
        { status: 400, headers: corsHeaders },
      );
    }

    const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const projectId = typeof raw.projectId === "string" ? raw.projectId.trim() : "";
    const auditId = typeof raw.auditId === "string" ? raw.auditId.trim() : "";
    if (!projectId || !auditId) {
      return NextResponse.json(
        { ok: false, error: "Both projectId and auditId are required." },
        { status: 400, headers: corsHeaders },
      );
    }

    const issued = await issuePluginBrowserHandoff(db, {
      userId: authenticatedUser.id,
      projectId,
      auditId,
      origin: handoffOrigin,
    });

    return NextResponse.json(
      {
        ok: true,
        handoffUrl: issued.handoffUrl,
        handoffExpiresAt: issued.handoffExpiresAt,
      },
      { status: 200, headers: corsHeaders },
    );
  } catch (error) {
    if (error instanceof PluginHandoffError) {
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code },
        { status: error.status, headers: corsHeaders },
      );
    }

    console.error("Figma plugin handoff issuance failed.", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json(
      { ok: false, error: "Unable to open this Gocara audit right now." },
      { status: 500, headers: corsHeaders },
    );
  }
}
