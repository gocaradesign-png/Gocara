import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  authorizeProjectRoute,
  NO_STORE_HEADERS,
} from "@/lib/collaboration/api-guard";
import { canPerformAction } from "@/lib/collaboration/permissions";
import {
  appendProjectActivity,
  decideProjectReviewRequest,
  submitProjectReviewRequest,
} from "@/lib/collaboration/service";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";

const reviewLimiter = new RateLimiter({ maxRequests: 30, windowMs: 60_000 });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "requestReview");
  if (!auth.ok) return auth.response;

  const rate = reviewLimiter.consume(`review:${auth.session.user.id}:${getClientIp(request)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many review requests. Try again shortly." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    notes?: unknown;
    reviewerUserId?: unknown;
    reviewerName?: unknown;
    reviewerEmail?: unknown;
    targetSnapshotId?: unknown;
    targetRevision?: unknown;
    validatedScoreAtRequest?: unknown;
  } | null;

  const db = getDatabase();
  const review = await submitProjectReviewRequest(db, {
    projectId,
    title:
      typeof body?.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 140)
        : "Design Review Request",
    notes: typeof body?.notes === "string" ? body.notes.trim().slice(0, 1000) : undefined,
    reviewerUserId: typeof body?.reviewerUserId === "string" ? body.reviewerUserId : undefined,
    reviewerName: typeof body?.reviewerName === "string" ? body.reviewerName : undefined,
    reviewerEmail: typeof body?.reviewerEmail === "string" ? body.reviewerEmail : undefined,
    targetSnapshotId: typeof body?.targetSnapshotId === "string" ? body.targetSnapshotId : undefined,
    targetRevision:
      typeof body?.targetRevision === "number" && Number.isFinite(body.targetRevision)
        ? body.targetRevision
        : undefined,
    validatedScoreAtRequest:
      typeof body?.validatedScoreAtRequest === "number" && Number.isFinite(body.validatedScoreAtRequest)
        ? body.validatedScoreAtRequest
        : undefined,
    actor: {
      id: auth.session.user.id,
      name: auth.session.user.name,
      role: auth.role,
    },
  });

  return NextResponse.json(
    { ok: true, review },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "viewProject");
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => null)) as {
    reviewRequestId?: unknown;
    action?: unknown;
    rationale?: unknown;
  } | null;

  const reviewRequestId =
    typeof body?.reviewRequestId === "string" ? body.reviewRequestId.trim() : "";
  const action =
    body?.action === "approved" ||
    body?.action === "changes-requested" ||
    body?.action === "withdraw"
      ? body.action
      : null;

  if (!reviewRequestId || !action) {
    return NextResponse.json(
      { ok: false, error: "reviewRequestId and valid action are required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();

  if (action === "withdraw") {
    if (!canPerformAction(auth.role, "requestReview")) {
      return NextResponse.json(
        { ok: false, error: "Only editors or owners can withdraw a review request." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    const existing = await db.collaboration.findReviewRequestById(reviewRequestId);
    if (!existing || existing.projectId !== projectId) {
      return NextResponse.json(
        { ok: false, error: "Review request not found." },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    const updated = await db.collaboration.saveReviewRequest({
      ...existing,
      status: "cancelled",
      updatedAt: new Date().toISOString(),
    });
    await appendProjectActivity(db, {
      projectId,
      actorUserId: auth.session.user.id,
      actorName: auth.session.user.name,
      actorRole: auth.role,
      eventType: "review_withdrawn",
      summary: `Withdrew review request "${existing.title}".`,
      metadata: { reviewRequestId: existing.id },
    });
    return NextResponse.json(
      { ok: true, review: updated },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  if (!canPerformAction(auth.role, "submitReviewDecision")) {
    return NextResponse.json(
      { ok: false, error: "Only assigned reviewers or project owners can approve or request changes." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const outcome = await decideProjectReviewRequest(db, {
    projectId,
    reviewRequestId,
    decision: action,
    rationale: typeof body?.rationale === "string" ? body.rationale.slice(0, 1000) : "",
    actor: {
      id: auth.session.user.id,
      name: auth.session.user.name,
      role: auth.role,
    },
  });

  if (!outcome) {
    return NextResponse.json(
      { ok: false, error: "Review request not found." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { ok: true, review: outcome.review, decision: outcome.decision },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
