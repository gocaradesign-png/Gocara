import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  authorizeProjectRoute,
  NO_STORE_HEADERS,
} from "@/lib/collaboration/api-guard";
import {
  appendProjectActivity,
  createProjectShareLink,
} from "@/lib/collaboration/service";
import type { ShareLinkScope } from "@/lib/domain/collaboration";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";

const shareLimiter = new RateLimiter({ maxRequests: 25, windowMs: 60_000 });
const VALID_SCOPES = new Set<ShareLinkScope>([
  "project-view",
  "review-view",
  "launch-report",
]);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "manageShareLinks");
  if (!auth.ok) return auth.response;

  const rate = shareLimiter.consume(`share:${auth.session.user.id}:${getClientIp(request)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many share links created. Try again shortly." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    scope?: unknown;
    includeComments?: unknown;
    label?: unknown;
    expiresInHours?: unknown;
  } | null;

  const scope =
    typeof body?.scope === "string" && VALID_SCOPES.has(body.scope as ShareLinkScope)
      ? (body.scope as ShareLinkScope)
      : null;
  if (!scope) {
    return NextResponse.json(
      { ok: false, error: "scope must be project-view, review-view, or launch-report." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();
  const { shareLink, rawToken } = await createProjectShareLink(db, {
    projectId,
    scope,
    includeComments: Boolean(body?.includeComments),
    label: typeof body?.label === "string" ? body.label : undefined,
    expiresInHours:
      typeof body?.expiresInHours === "number" && Number.isFinite(body.expiresInHours)
        ? body.expiresInHours
        : 72,
    actor: {
      id: auth.session.user.id,
      name: auth.session.user.name,
      role: auth.role,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      shareLink: {
        id: shareLink.id,
        projectId: shareLink.projectId,
        tokenPreview: shareLink.tokenPreview,
        scope: shareLink.scope,
        includeComments: shareLink.includeComments,
        label: shareLink.label,
        createdByName: shareLink.createdByName,
        expiresAt: shareLink.expiresAt,
        createdAt: shareLink.createdAt,
      },
      sharePath: `/share/${rawToken}`,
    },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "manageShareLinks");
  if (!auth.ok) return auth.response;

  const linkId = request.nextUrl.searchParams.get("linkId")?.trim() ?? "";
  if (!linkId) {
    return NextResponse.json(
      { ok: false, error: "linkId query parameter is required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();
  const existing = (await db.collaboration.listShareLinksByProject(projectId)).find(
    (l) => l.id === linkId,
  );
  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "Share link not found." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const revoked = await db.collaboration.revokeShareLink(
    linkId,
    auth.session.user.id,
    new Date().toISOString(),
  );

  await appendProjectActivity(db, {
    projectId,
    actorUserId: auth.session.user.id,
    actorName: auth.session.user.name,
    actorRole: auth.role,
    eventType: "share_link_revoked",
    summary: `Revoked ${existing.scope} share link (${existing.tokenPreview}).`,
    metadata: { linkId: existing.id },
  });

  return NextResponse.json(
    { ok: true, shareLink: revoked },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
