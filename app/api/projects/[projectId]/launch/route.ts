import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db";
import {
  authorizeProjectRoute,
  NO_STORE_HEADERS,
} from "@/lib/collaboration/api-guard";
import { canPerformAction } from "@/lib/collaboration/permissions";
import { appendProjectActivity } from "@/lib/collaboration/service";
import {
  evaluateLaunchReadiness,
  type HumanReviewAcknowledgementMap,
} from "@/lib/launch/readiness";
import type { DualAxisScoreSummary } from "@/lib/domain/audit";
import type { FinalLaunchApproval } from "@/lib/domain/collaboration";
import type { DesignSystemSnapshot } from "@/lib/domain/design-system";
import type {
  DesignArtifactSnapshot,
  DesignValidationReport,
  DualPaneFixItem,
} from "@/lib/workspace/dual-pane-helpers";
import { isValidEditorDocument } from "@/lib/figma/sync-payload-schema";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";

const launchLimiter = new RateLimiter({ maxRequests: 30, windowMs: 60_000 });

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "viewProject");
  if (!auth.ok) return auth.response;

  const db = getDatabase();
  const [report, finalApproval] = await Promise.all([
    db.collaboration.getLatestLaunchReportByProject(projectId),
    db.collaboration.getFinalApprovalByProject(projectId),
  ]);

  return NextResponse.json(
    { ok: true, report, finalApproval },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const auth = await authorizeProjectRoute(projectId, "viewProject");
  if (!auth.ok) return auth.response;

  const rate = launchLimiter.consume(`launch:${auth.session.user.id}:${getClientIp(request)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many launch readiness requests. Try again shortly." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    currentScore?: unknown;
    currentDualAxis?: unknown;
    fixes?: unknown;
    updatedDesign?: unknown;
    approvedDesign?: unknown;
    validationReport?: unknown;
    designSystemSnapshot?: unknown;
    hasGeneratedCode?: unknown;
    humanAcknowledgements?: unknown;
    ownerOverride?: unknown;
    ownerOverrideReason?: unknown;
  } | null;

  const action =
    body?.action === "final-approval" ? "final-approval" : "evaluate";

  if (action === "final-approval" && !canPerformAction(auth.role, "finalLaunchApproval")) {
    return NextResponse.json(
      { ok: false, error: "Only the project owner can grant final launch approval." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  if (
    action === "evaluate" &&
    !canPerformAction(auth.role, "editDesign") &&
    !canPerformAction(auth.role, "acknowledgeHumanChecks")
  ) {
    return NextResponse.json(
      { ok: false, error: "Read-only viewers cannot mutate launch readiness state." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const updatedSnap = body?.updatedDesign as DesignArtifactSnapshot | undefined;
  if (!updatedSnap || !isValidEditorDocument(updatedSnap.document)) {
    return NextResponse.json(
      { ok: false, error: "Valid updatedDesign snapshot is required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const approvedSnap =
    body?.approvedDesign && typeof body.approvedDesign === "object"
      ? (body.approvedDesign as DesignArtifactSnapshot)
      : null;

  const db = getDatabase();
  const [reviews, threads, existingApproval] = await Promise.all([
    db.collaboration.listReviewRequestsByProject(projectId),
    db.collaboration.listThreadsByProject(projectId),
    db.collaboration.getFinalApprovalByProject(projectId),
  ]);

  const report = evaluateLaunchReadiness({
    projectId,
    projectName: auth.project.name,
    currentScore: typeof body?.currentScore === "number" ? body.currentScore : 0,
    currentDualAxis: body?.currentDualAxis as DualAxisScoreSummary,
    fixes: Array.isArray(body?.fixes) ? (body.fixes as DualPaneFixItem[]) : [],
    updatedDesign: updatedSnap,
    approvedDesign: approvedSnap,
    validationReport: (body?.validationReport ?? null) as DesignValidationReport | null,
    designSystemSnapshot: (body?.designSystemSnapshot ?? null) as DesignSystemSnapshot | null,
    latestReview: reviews[0] ?? null,
    threads,
    hasGeneratedCode: Boolean(body?.hasGeneratedCode),
    humanAcknowledgements: (body?.humanAcknowledgements ?? {}) as HumanReviewAcknowledgementMap,
    finalApproval: existingApproval,
  });

  if (action === "final-approval") {
    const wantsOverride = Boolean(body?.ownerOverride);
    const overrideReason =
      typeof body?.ownerOverrideReason === "string"
        ? body.ownerOverrideReason.trim()
        : "";

    if (!report.canApproveLaunch) {
      if (!(wantsOverride && report.canApproveWithOwnerOverride && overrideReason.length >= 6)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              report.blockers[0]?.title ??
              "Final approval requirements are not satisfied. Objective validation and zero blockers are mandatory.",
            report,
          },
          { status: 409, headers: NO_STORE_HEADERS },
        );
      }
    }

    const approvalRecord: FinalLaunchApproval = {
      id: `fla-${projectId}-${Date.now()}`,
      projectId,
      readinessReportId: report.id,
      approvedByUserId: auth.session.user.id,
      approvedByName: auth.session.user.name,
      approvedAt: new Date().toISOString(),
      approvedRevision: approvedSnap!.revision,
      approvedSnapshotId: approvedSnap!.id,
      decision: wantsOverride
        ? "approved-with-owner-override"
        : "approved",
      ...(wantsOverride ? { ownerOverrideReason: overrideReason } : {}),
    };

    const savedReport = await db.collaboration.saveLaunchReport({
      ...report,
      finalApproval: approvalRecord,
    });
    const savedApproval = await db.collaboration.saveFinalApproval(approvalRecord);

    await appendProjectActivity(db, {
      projectId,
      actorUserId: auth.session.user.id,
      actorName: auth.session.user.name,
      actorRole: auth.role,
      eventType: "final_approval_completed",
      summary: wantsOverride
        ? `Granted final launch approval (owner override: ${overrideReason}) at rev #${approvalRecord.approvedRevision}.`
        : `Granted final launch approval at rev #${approvalRecord.approvedRevision}.`,
      metadata: {
        readinessScore: savedReport.readinessScore,
        approvedRevision: approvalRecord.approvedRevision,
      },
    });

    return NextResponse.json(
      { ok: true, report: savedReport, finalApproval: savedApproval },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  const savedReport = await db.collaboration.saveLaunchReport(report);
  await appendProjectActivity(db, {
    projectId,
    actorUserId: auth.session.user.id,
    actorName: auth.session.user.name,
    actorRole: auth.role,
    eventType: "launch_readiness_completed",
    summary: `Evaluated Launch Readiness (${savedReport.readinessScore}% · ${savedReport.blockers.length} blocker${savedReport.blockers.length === 1 ? "" : "s"}).`,
    metadata: {
      readinessScore: savedReport.readinessScore,
      blockerCount: savedReport.blockers.length,
    },
  });

  return NextResponse.json(
    { ok: true, report: savedReport, finalApproval: existingApproval },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
