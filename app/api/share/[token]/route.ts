import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import { NO_STORE_HEADERS } from "@/lib/collaboration/api-guard";
import { validateShareTokenAccess } from "@/lib/collaboration/service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const db = getDatabase();
  await db.init();

  const check = await validateShareTokenAccess(db, token);
  if (!check.valid || !check.link) {
    return NextResponse.json(
      { ok: false, error: check.error ?? "Invalid share link." },
      { status: check.statusCode ?? 404, headers: NO_STORE_HEADERS },
    );
  }

  const link = check.link;
  const project = await db.projects.findById(link.projectId);
  if (!project) {
    return NextResponse.json(
      { ok: false, error: "Project unavailable for this share link." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const [reviews, threads, comments, launchReport, finalApproval, audits] = await Promise.all([
    db.collaboration.listReviewRequestsByProject(project.id),
    link.includeComments ? db.collaboration.listThreadsByProject(project.id) : Promise.resolve([]),
    link.includeComments ? db.collaboration.listCommentsByProject(project.id) : Promise.resolve([]),
    db.collaboration.getLatestLaunchReportByProject(project.id),
    db.collaboration.getFinalApprovalByProject(project.id),
    db.audits.findByProjectId(project.id),
  ]);

  const latestReview = reviews[0] ?? null;
  const latestAudit = audits[audits.length - 1] ?? null;

  // Strictly scope returned fields — never expose emails, member lists, auth tokens, or secrets
  return NextResponse.json(
    {
      ok: true,
      share: {
        scope: link.scope,
        label: link.label ?? null,
        expiresAt: link.expiresAt,
        includeComments: link.includeComments,
      },
      project: {
        name: project.name,
        type: project.type,
        status: project.status,
      },
      reviewStatus: latestReview?.status ?? "draft",
      reviewTitle: latestReview?.title ?? null,
      score:
        launchReport?.uxScore ??
        latestAudit?.score?.overall ??
        latestReview?.validatedScoreAtRequest ??
        null,
      validationStatus: launchReport?.validationStatus ?? "not-validated",
      launchReport: link.scope === "launch-report" ? launchReport : null,
      finalApproval: link.scope === "launch-report" ? finalApproval : null,
      comments: link.includeComments
        ? {
            threads: threads.map((t) => ({
              id: t.id,
              targetType: t.targetType,
              targetLabel: t.targetLabel,
              status: t.status,
              createdByName: t.createdByName,
              createdAt: t.createdAt,
              resolvedAt: t.resolvedAt ?? null,
            })),
            entries: comments.map((c) => ({
              id: c.id,
              threadId: c.threadId,
              authorName: c.authorName,
              authorRole: c.authorRole,
              body: c.body,
              createdAt: c.createdAt,
            })),
          }
        : null,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
