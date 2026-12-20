import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  authorizeProjectRoute,
  NO_STORE_HEADERS,
} from "@/lib/collaboration/api-guard";
import {
  appendProjectActivity,
  ensureOwnerMemberRecord,
  getCollaborationOverview,
} from "@/lib/collaboration/service";
import type { ActivityEventType } from "@/lib/domain/collaboration";

const ALLOWED_LOGGED_EVENTS = new Set<ActivityEventType>([
  "audit_completed",
  "issue_fixed",
  "manual_fix_applied",
  "ai_fix_applied",
  "design_recommendation_applied",
  "ai_redesign_applied",
  "design_system_fix_staged",
  "design_approved",
  "validation_passed",
  "validation_failed",
  "re_audit_completed",
  "export_generated",
  "figma_synced",
]);

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "viewProject");
  if (!auth.ok) return auth.response;

  const db = getDatabase();
  if (auth.role === "owner") {
    await ensureOwnerMemberRecord(db, projectId, {
      id: auth.session.user.id,
      email: auth.session.user.email,
      name: auth.session.user.name,
      avatarUrl: auth.session.user.avatarUrl,
    });
  }

  const overview = await getCollaborationOverview(db, projectId);
  return NextResponse.json(
    {
      ok: true,
      role: auth.role,
      permissions: auth.permissions,
      ...overview,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "editDesign");
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as {
    eventType?: unknown;
    summary?: unknown;
    metadata?: unknown;
  } | null;

  if (
    !body ||
    typeof body.eventType !== "string" ||
    !ALLOWED_LOGGED_EVENTS.has(body.eventType as ActivityEventType) ||
    typeof body.summary !== "string" ||
    !body.summary.trim()
  ) {
    return NextResponse.json(
      { ok: false, error: "Valid eventType and summary are required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const safeMeta: Record<string, string | number | boolean> = {};
  if (body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)) {
    for (const [k, v] of Object.entries(body.metadata)) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        safeMeta[k.slice(0, 40)] = typeof v === "string" ? v.slice(0, 120) : v;
      }
    }
  }

  const db = getDatabase();
  const event = await appendProjectActivity(db, {
    projectId,
    actorUserId: auth.session.user.id,
    actorName: auth.session.user.name,
    actorRole: auth.role,
    eventType: body.eventType as ActivityEventType,
    summary: body.summary.trim().slice(0, 220),
    ...(Object.keys(safeMeta).length > 0 ? { metadata: safeMeta } : {}),
  });

  return NextResponse.json(
    { ok: true, event },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}
