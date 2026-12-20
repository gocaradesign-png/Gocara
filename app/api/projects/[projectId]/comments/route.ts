import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  authorizeProjectRoute,
  NO_STORE_HEADERS,
} from "@/lib/collaboration/api-guard";
import {
  appendProjectActivity,
  createCommentThreadWithPost,
  replyToCommentThread,
} from "@/lib/collaboration/service";
import type { CommentTargetType } from "@/lib/domain/collaboration";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";

const commentLimiter = new RateLimiter({ maxRequests: 60, windowMs: 60_000 });
const VALID_TARGET_TYPES = new Set<CommentTargetType>([
  "issue",
  "page",
  "element",
  "audit",
  "recommendation",
  "design-system-issue",
  "review",
]);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "addComment");
  if (!auth.ok) return auth.response;

  const rate = commentLimiter.consume(`comment:${auth.session.user.id}:${getClientIp(request)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many comments posted. Please wait a moment." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    threadId?: unknown;
    targetType?: unknown;
    targetLabel?: unknown;
    issueId?: unknown;
    elementId?: unknown;
    pageId?: unknown;
    versionId?: unknown;
    isBlocking?: unknown;
    body?: unknown;
  } | null;

  const commentText = typeof body?.body === "string" ? body.body.trim() : "";
  if (!commentText || commentText.length > 2000) {
    return NextResponse.json(
      { ok: false, error: "Comment body is required (1–2000 characters)." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();

  if (typeof body?.threadId === "string" && body.threadId.trim()) {
    const reply = await replyToCommentThread(db, {
      projectId,
      threadId: body.threadId.trim(),
      body: commentText,
      actor: {
        id: auth.session.user.id,
        name: auth.session.user.name,
        email: auth.session.user.email,
        role: auth.role,
      },
    });
    if (!reply) {
      return NextResponse.json(
        { ok: false, error: "Comment thread not found." },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { ok: true, thread: reply.thread, comment: reply.comment },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  }

  const targetType =
    typeof body?.targetType === "string" && VALID_TARGET_TYPES.has(body.targetType as CommentTargetType)
      ? (body.targetType as CommentTargetType)
      : "review";

  const created = await createCommentThreadWithPost(db, {
    projectId,
    targetType,
    targetLabel:
      typeof body?.targetLabel === "string" && body.targetLabel.trim()
        ? body.targetLabel.trim().slice(0, 140)
        : "Design Review",
    issueId: typeof body?.issueId === "string" ? body.issueId.trim() : undefined,
    elementId: typeof body?.elementId === "string" ? body.elementId.trim() : undefined,
    pageId: typeof body?.pageId === "string" ? body.pageId.trim() : undefined,
    versionId: typeof body?.versionId === "string" ? body.versionId.trim() : undefined,
    isBlocking: Boolean(body?.isBlocking),
    body: commentText,
    actor: {
      id: auth.session.user.id,
      name: auth.session.user.name,
      email: auth.session.user.email,
      role: auth.role,
    },
  });

  return NextResponse.json(
    { ok: true, thread: created.thread, comment: created.comment },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "resolveComment");
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as {
    threadId?: unknown;
    action?: unknown;
  } | null;

  const threadId = typeof body?.threadId === "string" ? body.threadId.trim() : "";
  const action = body?.action === "resolve" || body?.action === "reopen" ? body.action : null;
  if (!threadId || !action) {
    return NextResponse.json(
      { ok: false, error: "threadId and action (resolve | reopen) are required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();
  const thread = await db.collaboration.findThreadById(threadId);
  if (!thread || thread.projectId !== projectId) {
    return NextResponse.json(
      { ok: false, error: "Comment thread not found." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const now = new Date().toISOString();
  const updated = await db.collaboration.updateThread(
    action === "resolve"
      ? {
          ...thread,
          status: "resolved",
          updatedAt: now,
          resolvedAt: now,
          resolvedByUserId: auth.session.user.id,
          resolvedByName: auth.session.user.name,
        }
      : {
          ...thread,
          status: "open",
          updatedAt: now,
        },
  );

  await appendProjectActivity(db, {
    projectId,
    actorUserId: auth.session.user.id,
    actorName: auth.session.user.name,
    actorRole: auth.role,
    eventType: action === "resolve" ? "comment_resolved" : "comment_reopened",
    summary:
      action === "resolve"
        ? `Resolved thread "${thread.targetLabel}".`
        : `Reopened thread "${thread.targetLabel}".`,
    metadata: { threadId: thread.id },
  });

  return NextResponse.json(
    { ok: true, thread: updated },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
