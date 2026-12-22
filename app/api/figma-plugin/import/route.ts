import { NextResponse } from "next/server";
import { AuditResponseValidationError, validateAuditResponse } from "@/lib/ai/audit-response-validator";
import { AiProviderUnavailableError } from "@/lib/ai/provider";
import { getAiProvider } from "@/lib/ai/registry";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import {
  PluginHandoffError,
  resolveCanonicalPluginHandoffOrigin,
  resolveCanonicalPluginUser,
} from "@/lib/figma/plugin-handoff";
import {
  executeFigmaPluginImport,
  FigmaPluginImportError,
  MAX_PLUGIN_IMPORT_PAYLOAD_BYTES,
} from "@/lib/figma/plugin-import";
import {
  buildFigmaPluginCorsHeaders,
  extractBearerTokenFromRequest,
  verifyFigmaPluginToken,
} from "@/lib/figma/plugin-token";
import { auditRateLimiter, getClientIp } from "@/lib/security/rate-limiter";

async function readBoundedJsonBody(request: Request): Promise<unknown> {
  const declaredLength = request.headers.get("content-length");
  if (
    declaredLength !== null &&
    Number.isFinite(Number(declaredLength)) &&
    Number(declaredLength) > MAX_PLUGIN_IMPORT_PAYLOAD_BYTES
  ) {
    throw new FigmaPluginImportError("Figma plugin payload exceeds the maximum allowed size.", 413);
  }

  if (!request.body) {
    throw new FigmaPluginImportError("Request body is required.", 400);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_PLUGIN_IMPORT_PAYLOAD_BYTES) {
        await reader.cancel();
        throw new FigmaPluginImportError("Figma plugin payload exceeds the maximum allowed size.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder().decode(merged);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new FigmaPluginImportError("Invalid JSON body in Figma plugin import request.", 400);
  }
}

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
        { ok: false, error: "Too many import requests. Please try again in a moment." },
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
          error: "Authentication required. Paste your Gocara Plugin Token from Gocara → Use Gocara Figma Plugin.",
        },
        { status: 401, headers: corsHeaders },
      );
    }

    const body = await readBoundedJsonBody(request);
    const aiSelection = getAiProvider();
    const result = await executeFigmaPluginImport(body, {
      db,
      user: authenticatedUser,
      handoffOrigin,
      aiSelection,
      validateAuditResponse,
    });

    return NextResponse.json(
      {
        ...result,
        fullAuditUrl: `${handoffOrigin}${result.auditUrl}`,
      },
      { status: 200, headers: corsHeaders },
    );
  } catch (error) {
    if (error instanceof FigmaPluginImportError || error instanceof PluginHandoffError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.status, headers: corsHeaders },
      );
    }
    if (error instanceof AuditResponseValidationError) {
      return NextResponse.json(
        { ok: false, error: "The audit provider returned an invalid response." },
        { status: 502, headers: corsHeaders },
      );
    }
    if (error instanceof AiProviderUnavailableError) {
      return NextResponse.json(
        { ok: false, error: "The configured audit provider is currently unavailable." },
        { status: 503, headers: corsHeaders },
      );
    }

    console.error("Figma plugin import failed.", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json(
      { ok: false, error: "Unable to import the selected Figma frame right now." },
      { status: 500, headers: corsHeaders },
    );
  }
}
