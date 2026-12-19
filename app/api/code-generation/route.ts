import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import { CODE_TARGETS, type CodeTarget } from "@/lib/domain/code-generation";
import { generateProductionCodePackage } from "@/lib/handoff/code-generator";
import { computeFigmaDocumentHash } from "@/lib/figma/sync-status";
import { isValidEditorDocument } from "@/lib/figma/sync-payload-schema";
import { isProjectAccessibleToUser } from "@/lib/projects/workspace-cookie";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";
import {
  validateApprovedDesign,
  validateDesignImprovements,
  type DesignArtifactSnapshot,
  type DesignValidationReport,
  type DualPaneFixItem,
} from "@/lib/workspace/dual-pane-helpers";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const codegenRateLimiter = new RateLimiter({ maxRequests: 30, windowMs: 60_000 });

function isValidCodeTarget(value: unknown): value is CodeTarget {
  return typeof value === "string" && (CODE_TARGETS as readonly string[]).includes(value);
}

function isValidSnapshot(value: unknown): value is DesignArtifactSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const cand = value as Partial<DesignArtifactSnapshot>;
  return (
    typeof cand.id === "string" &&
    cand.id.trim().length > 0 &&
    typeof cand.revision === "number" &&
    Number.isFinite(cand.revision) &&
    isValidEditorDocument(cand.document)
  );
}

function isValidReport(value: unknown): value is DesignValidationReport {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const cand = value as Partial<DesignValidationReport>;
  return (
    typeof cand.approvedSnapshotId === "string" &&
    typeof cand.approvedRevision === "number" &&
    typeof cand.validatedScore === "number" &&
    typeof cand.summary === "object" &&
    cand.summary !== null
  );
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Authentication required to read code generation history." },
      { status: 401, headers: NO_STORE },
    );
  }

  const projectId = request.nextUrl.searchParams.get("projectId")?.trim();
  if (!projectId) {
    return NextResponse.json(
      { ok: false, error: "projectId is required." },
      { status: 400, headers: NO_STORE },
    );
  }

  const db = getDatabase();
  await db.init();
  const project = await db.projects.findById(projectId);
  if (project && !isProjectAccessibleToUser(project, session.user.id)) {
    return NextResponse.json(
      { ok: false, error: "You do not have permission to access this project." },
      { status: 403, headers: NO_STORE },
    );
  }

  const history = await db.codeGenerations.listByProject(projectId);
  return NextResponse.json(
    { ok: true, history },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Authentication required before generating production code." },
      { status: 401, headers: NO_STORE },
    );
  }

  const ip = getClientIp(request);
  const rate = codegenRateLimiter.check(`codegen:${session.user.id}:${ip}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many code generation requests. Wait a moment and retry." },
      { status: 429, headers: NO_STORE },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request payload." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { ok: false, error: "Code generation request must be a JSON object." },
      { status: 400, headers: NO_STORE },
    );
  }

  const payload = body as Record<string, unknown>;
  const projectId = typeof payload.projectId === "string" ? payload.projectId.trim() : "";
  if (!projectId) {
    return NextResponse.json(
      { ok: false, error: "projectId is required." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!isValidCodeTarget(payload.target)) {
    return NextResponse.json(
      { ok: false, error: "Invalid target framework requested." },
      { status: 400, headers: NO_STORE },
    );
  }
  const target = payload.target;

  const db = getDatabase();
  await db.init();
  const project = await db.projects.findById(projectId);
  if (project && !isProjectAccessibleToUser(project, session.user.id)) {
    return NextResponse.json(
      { ok: false, error: "You do not have permission to generate code for this project." },
      { status: 403, headers: NO_STORE },
    );
  }

  const projectName =
    (typeof payload.projectName === "string" && payload.projectName.trim()) ||
    project?.name ||
    "Gocara Design";

  const approvedDesign = isValidSnapshot(payload.approvedDesign) ? payload.approvedDesign : null;
  const updatedDesign = isValidSnapshot(payload.updatedDesign) ? payload.updatedDesign : null;
  const clientReport = isValidReport(payload.validationReport) ? payload.validationReport : null;

  if (!approvedDesign || !clientReport) {
    return NextResponse.json(
      {
        ok: false,
        status: "unavailable",
        error: "Approve and validate your design before generating production code.",
      },
      { status: 409, headers: NO_STORE },
    );
  }

  const designVersion =
    typeof payload.designVersion === "number" && Number.isFinite(payload.designVersion)
      ? payload.designVersion
      : approvedDesign.revision;

  if (designVersion !== approvedDesign.revision) {
    return NextResponse.json(
      {
        ok: false,
        status: "outdated",
        error: "Requested designVersion does not match the current approved revision.",
      },
      { status: 409, headers: NO_STORE },
    );
  }

  // Verify the submitted approved design honestly on the server instead of trusting client claims blindly
  let verifiedReport: DesignValidationReport = clientReport;
  if (
    isValidEditorDocument(payload.originalDocument) &&
    Array.isArray(payload.fixes) &&
    typeof payload.baselineScore === "number" &&
    Number.isFinite(payload.baselineScore)
  ) {
    const serverRevalidation = validateApprovedDesign(
      approvedDesign,
      payload.baselineScore,
      payload.fixes as DualPaneFixItem[],
      payload.originalDocument,
    );
    verifiedReport = serverRevalidation.report;
  } else {
    // Re-check document-level accessibility/contrast invariants
    const docSummary = validateDesignImprovements(
      approvedDesign.document,
      [],
      clientReport.validatedScore,
    );
    if (!docSummary.passed || clientReport.validationFailed || !clientReport.summary.passed) {
      return NextResponse.json(
        {
          ok: false,
          status: "unavailable",
          error: "Server verification failed: approved design did not pass validation checks.",
        },
        { status: 409, headers: NO_STORE },
      );
    }
  }

  // If project has a persisted certificate for this revision, verify snapshot hash continuity
  const certs = await db.certificates.findByProjectId(projectId);
  const matchingCert = certs.find(
    (c) =>
      c.approvedSnapshotId === approvedDesign.id &&
      c.approvedRevision === approvedDesign.revision,
  );
  if (matchingCert && !matchingCert.isValidated) {
    return NextResponse.json(
      {
        ok: false,
        status: "unavailable",
        error: "Server certificate state is not validated for this revision.",
      },
      { status: 409, headers: NO_STORE },
    );
  }

  const result = generateProductionCodePackage({
    projectId,
    projectName,
    target,
    approvedDesign,
    validationReport: verifiedReport,
    updatedDesign,
  });

  if (!result.allowed) {
    const approvedHash = computeFigmaDocumentHash(approvedDesign.document);
    await db.codeGenerations.recordGeneration({
      id: `codegen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      projectId,
      userId: session.user.id,
      target,
      approvedSnapshotId: approvedDesign.id,
      approvedRevision: approvedDesign.revision,
      approvedDesignHash: approvedHash,
      generatedCodeVersion: `v${approvedDesign.revision}`,
      fileCount: 0,
      status: "failed",
      errorMessage: result.reason,
      generatedAt: result.generatedAt,
    });
    return NextResponse.json(
      { ok: false, status: result.status, error: result.reason, result },
      { status: 409, headers: NO_STORE },
    );
  }

  const record = await db.codeGenerations.recordGeneration({
    id: `codegen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    projectId,
    userId: session.user.id,
    target,
    approvedSnapshotId: result.approvedSnapshotId!,
    approvedRevision: result.approvedRevision!,
    approvedDesignHash: result.approvedDesignHash!,
    generatedCodeVersion: result.generatedCodeVersion!,
    fileCount: result.files.length,
    status: "generated",
    generatedAt: result.generatedAt,
  });

  const history = await db.codeGenerations.listByProject(projectId);

  return NextResponse.json(
    {
      ok: true,
      result,
      handoff: result.handoff,
      record,
      history,
    },
    { status: 200, headers: NO_STORE },
  );
}
