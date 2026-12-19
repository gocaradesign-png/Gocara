import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import {
  analyzeProjectDesignSystem,
  computeDesignSystemVersionHash,
} from "@/lib/design-system/analyzer";
import type { DesignSystemRecord, PageDesignSnapshot } from "@/lib/domain/design-system";
import { isValidEditorDocument } from "@/lib/figma/sync-payload-schema";
import { isProjectAccessibleToUser } from "@/lib/projects/workspace-cookie";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const designSystemLimiter = new RateLimiter({ maxRequests: 30, windowMs: 60_000 });
const MAX_ANALYZED_PAGES = 25;

function validatePageSnapshot(value: unknown): value is PageDesignSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const cand = value as Partial<PageDesignSnapshot>;
  return (
    typeof cand.pageId === "string" &&
    cand.pageId.trim().length > 0 &&
    typeof cand.title === "string" &&
    typeof cand.route === "string" &&
    isValidEditorDocument(cand.document)
  );
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Authentication required to read Design System intelligence." },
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
  if (!project) {
    return NextResponse.json(
      { ok: false, error: "Project not found." },
      { status: 404, headers: NO_STORE },
    );
  }
  if (!isProjectAccessibleToUser(project, session.user.id)) {
    return NextResponse.json(
      { ok: false, error: "You do not have permission to access this project." },
      { status: 403, headers: NO_STORE },
    );
  }

  const history = await db.designSystems.listByProject(projectId);
  return NextResponse.json(
    { ok: true, latest: history[0] ?? null, history },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Authentication required to analyze project Design System." },
      { status: 401, headers: NO_STORE },
    );
  }

  const rateResult = designSystemLimiter.check(`ds:${session.user.id}:${getClientIp(request)}`);
  if (!rateResult.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many Design System analysis requests. Try again shortly." },
      { status: 429, headers: NO_STORE },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { ok: false, error: "Request body must be a JSON object." },
      { status: 400, headers: NO_STORE },
    );
  }

  const payload = body as {
    projectId?: unknown;
    projectName?: unknown;
    pages?: unknown;
  };

  if (typeof payload.projectId !== "string" || !payload.projectId.trim()) {
    return NextResponse.json(
      { ok: false, error: "projectId is required." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!Array.isArray(payload.pages)) {
    return NextResponse.json(
      { ok: false, error: "pages array is required." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (payload.pages.length > MAX_ANALYZED_PAGES) {
    return NextResponse.json(
      { ok: false, error: `Maximum ${MAX_ANALYZED_PAGES} pages supported per analysis.` },
      { status: 400, headers: NO_STORE },
    );
  }

  const validPages = payload.pages.filter(validatePageSnapshot);
  if (validPages.length !== payload.pages.length) {
    return NextResponse.json(
      { ok: false, error: "One or more pages failed strict EditorDocument schema validation." },
      { status: 400, headers: NO_STORE },
    );
  }

  const projectId = payload.projectId.trim();
  const projectName =
    typeof payload.projectName === "string" && payload.projectName.trim()
      ? payload.projectName.trim()
      : "Untitled Project";

  const db = getDatabase();
  await db.init();
  const project = await db.projects.findById(projectId);
  if (!project) {
    return NextResponse.json(
      { ok: false, error: "Project not found." },
      { status: 404, headers: NO_STORE },
    );
  }
  if (!isProjectAccessibleToUser(project, session.user.id)) {
    return NextResponse.json(
      { ok: false, error: "You do not have permission to modify this project." },
      { status: 403, headers: NO_STORE },
    );
  }

  // Strip heavy HTML strings from stored snapshot pages so DB footprint stays small
  const compactPages: PageDesignSnapshot[] = validPages.map((pg) => ({
    ...pg,
    document: pg.document.reconstruction?.capturedWebsiteSnapshot
      ? {
          ...pg.document,
          reconstruction: {
            ...pg.document.reconstruction,
            capturedWebsiteSnapshot: undefined,
          },
        }
      : pg.document,
  }));

  const versionHash = computeDesignSystemVersionHash(compactPages);
  const existing = await db.designSystems.getLatestByProject(projectId);
  if (existing && existing.designVersionHash === versionHash) {
    return NextResponse.json(
      { ok: true, snapshot: existing.snapshot, record: existing, cached: true },
      { status: 200, headers: NO_STORE },
    );
  }

  const snapshot = analyzeProjectDesignSystem({
    projectId,
    projectName,
    pages: compactPages,
  });

  const record: DesignSystemRecord = {
    id: `ds-${projectId}-${Date.now()}`,
    projectId,
    userId: session.user.id,
    designVersionHash: snapshot.designVersionHash,
    pagesAnalyzed: snapshot.pagesAnalyzed,
    consistencyScore: snapshot.consistency.overall,
    issueCount: snapshot.issues.length,
    snapshot,
    analyzedAt: snapshot.analyzedAt,
  };

  await db.designSystems.saveSnapshot(record);

  return NextResponse.json(
    { ok: true, snapshot, record, cached: false },
    { status: 200, headers: NO_STORE },
  );
}
