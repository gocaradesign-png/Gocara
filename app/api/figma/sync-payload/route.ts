import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import {
  processSyncPayloadRequest,
  processGetSyncPayload,
} from "@/lib/figma/sync-payload-schema";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * POST /api/figma/sync-payload
 *
 * Receives the modified EditorDocument (and optional initial EditorDocument baseline),
 * calculates the node-level mutation diff manifest, and returns a secure 6-character
 * Sync Code and Figma deep-link.
 */
export async function POST(request: Request) {
  try {
    const sessionUser = await getSession();
    if (!sessionUser || sessionUser.user.isGuest) {
      return NextResponse.json(
        { ok: false, error: "Authentication required before creating a Figma sync payload." },
        { status: 401, headers: CORS_HEADERS },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON body in sync payload request." },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const result = processSyncPayloadRequest(body);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: CORS_HEADERS },
      );
    }

    const session = result.session;
    return NextResponse.json(
      {
        ok: true,
        syncCode: session.code,
        deepLinkUrl: session.deepLinkUrl,
        webUrl: session.webUrl,
        expiresAt: session.expiresAt,
        manifest: session.manifest,
      },
      { status: 200, headers: CORS_HEADERS },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to process Figma sync payload.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: CORS_HEADERS },
    );
  }
}

/**
 * GET /api/figma/sync-payload?code=ABC123
 *
 * Used by the Gocara Figma Bridge Plugin to fetch the pending mutation diff
 * manifest using the 6-character Sync Code.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");

  const result = processGetSyncPayload(code);
  if (result.ok) {
    const session = result.session;
    return NextResponse.json(
      {
        ok: true,
        syncCode: session.code,
        fileKey: session.fileKey,
        rootNodeId: session.rootNodeId,
        expiresAt: session.expiresAt,
        manifest: session.manifest,
      },
      { status: 200, headers: CORS_HEADERS },
    );
  }

  // Fallback to Neon/DB record when the Figma Bridge plugin hits another serverless instance
  if (code && code.trim()) {
    const db = getDatabase();
    await db.init();
    const persisted = await db.figmaSyncs.findBySyncCode(code);
    if (persisted && persisted.status === "synced" && Date.parse(persisted.expiresAt) > Date.now()) {
      return NextResponse.json(
        {
          ok: true,
          syncCode: persisted.syncCode,
          fileKey: persisted.fileKey,
          rootNodeId: persisted.nodeId,
          expiresAt: persisted.expiresAt,
          versionLabel: persisted.versionLabel,
          mutationCount: persisted.mutationCount,
        },
        { status: 200, headers: CORS_HEADERS },
      );
    }
  }

  return NextResponse.json(
    { ok: false, error: result.error },
    { status: result.status, headers: CORS_HEADERS },
  );
}
