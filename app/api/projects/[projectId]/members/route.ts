import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  authorizeProjectRoute,
  NO_STORE_HEADERS,
} from "@/lib/collaboration/api-guard";
import {
  appendProjectActivity,
  inviteProjectMember,
} from "@/lib/collaboration/service";
import type { ProjectRole } from "@/lib/domain/collaboration";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";

const inviteLimiter = new RateLimiter({ maxRequests: 20, windowMs: 60_000 });
const INVITABLE_ROLES = new Set<Exclude<ProjectRole, "owner">>([
  "editor",
  "reviewer",
  "viewer",
]);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "manageMembers");
  if (!auth.ok) return auth.response;

  const rate = inviteLimiter.consume(`invite:${auth.session.user.id}:${getClientIp(request)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many invitations sent. Please try again shortly." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    email?: unknown;
    name?: unknown;
    role?: unknown;
    expiresInHours?: unknown;
  } | null;

  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json(
      { ok: false, error: "Valid collaborator email address is required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const role =
    typeof body?.role === "string" && INVITABLE_ROLES.has(body.role as Exclude<ProjectRole, "owner">)
      ? (body.role as Exclude<ProjectRole, "owner">)
      : null;
  if (!role) {
    return NextResponse.json(
      { ok: false, error: "Role must be editor, reviewer, or viewer." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();
  const { member, invitation, rawToken } = await inviteProjectMember(db, {
    projectId,
    email,
    name: typeof body?.name === "string" ? body.name : undefined,
    role,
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
      member,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
      },
      invitePath: `/invite/${rawToken}`,
    },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "manageMembers");
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as {
    memberId?: unknown;
    role?: unknown;
  } | null;

  const memberId = typeof body?.memberId === "string" ? body.memberId.trim() : "";
  const nextRole =
    typeof body?.role === "string" && INVITABLE_ROLES.has(body.role as Exclude<ProjectRole, "owner">)
      ? (body.role as Exclude<ProjectRole, "owner">)
      : null;

  if (!memberId || !nextRole) {
    return NextResponse.json(
      { ok: false, error: "memberId and valid non-owner role are required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();
  const target = await db.collaboration.findMemberById(projectId, memberId);
  if (!target || target.status === "removed") {
    return NextResponse.json(
      { ok: false, error: "Project member not found." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  if (target.role === "owner" || target.userId === auth.project.ownerId) {
    return NextResponse.json(
      { ok: false, error: "Project owner role cannot be transferred or downgraded here." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const updated = await db.collaboration.upsertMember({
    ...target,
    role: nextRole,
    updatedAt: new Date().toISOString(),
  });

  await appendProjectActivity(db, {
    projectId,
    actorUserId: auth.session.user.id,
    actorName: auth.session.user.name,
    actorRole: auth.role,
    eventType: "role_changed",
    summary: `Updated ${target.name} (${target.email}) role to ${nextRole}.`,
    metadata: { previousRole: target.role, nextRole },
  });

  return NextResponse.json(
    { ok: true, member: updated },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "manageMembers");
  if (!auth.ok) return auth.response;

  const memberId = request.nextUrl.searchParams.get("memberId")?.trim() ?? "";
  if (!memberId) {
    return NextResponse.json(
      { ok: false, error: "memberId query parameter is required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();
  const target = await db.collaboration.findMemberById(projectId, memberId);
  if (!target || target.status === "removed") {
    return NextResponse.json(
      { ok: false, error: "Project member not found." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  if (target.role === "owner" || target.userId === auth.project.ownerId) {
    return NextResponse.json(
      { ok: false, error: "Cannot remove the project owner." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const removed = await db.collaboration.upsertMember({
    ...target,
    status: "removed",
    updatedAt: new Date().toISOString(),
  });

  await appendProjectActivity(db, {
    projectId,
    actorUserId: auth.session.user.id,
    actorName: auth.session.user.name,
    actorRole: auth.role,
    eventType: "member_removed",
    summary: `Removed ${target.name} (${target.email}) from project.`,
  });

  return NextResponse.json(
    { ok: true, member: removed },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
