import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import {
  FIGMA_OAUTH_TOKEN_COOKIE,
  buildFigmaConnectionStatus,
  inspectFigmaTokenCookie,
  resolveUserFigmaOAuthCredential,
} from "@/lib/figma/figma-oauth";
import { getFigmaProvider } from "@/lib/figma/registry";
import { isValidEditorDocument } from "@/lib/figma/sync-payload-schema";
import {
  executeControlledFigmaSync,
  sanitizeFigmaProviderFailure,
} from "@/lib/figma/sync-service";
import { isProjectAccessibleToUser } from "@/lib/projects/workspace-cookie";
import type { DesignArtifactSnapshot, DesignValidationReport } from "@/lib/workspace/dual-pane-helpers";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Authentication required to access Figma sync status." },
      { status: 401, headers: NO_STORE },
    );
  }

  const projectId = request.nextUrl.searchParams.get("projectId")?.trim();
  if (!projectId) {
    return NextResponse.json(
      { ok: false, error: "projectId query parameter is required." },
      { status: 400, headers: NO_STORE },
    );
  }

  const db = getDatabase();
  await db.init();
  const project = await db.projects.findById(projectId);
  if (project && !isProjectAccessibleToUser(project, session.user.id)) {
    return NextResponse.json(
      { ok: false, error: "You do not have access to this project." },
      { status: 403, headers: NO_STORE },
    );
  }

  const cookieVal = request.cookies.get(FIGMA_OAUTH_TOKEN_COOKIE)?.value;
  const inspected = await inspectFigmaTokenCookie(cookieVal, session.user.id);
  const credential =
    inspected.credential ??
    (await resolveUserFigmaOAuthCredential({
      userId: session.user.id,
      cookieValue: cookieVal,
    }));

  const history = await db.figmaSyncs.listByProject(projectId);

  return NextResponse.json(
    {
      ok: true,
      connection: buildFigmaConnectionStatus(credential, {
        expired: inspected.expired && !credential,
      }),
      history,
    },
    { status: 200, headers: NO_STORE },
  );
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

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, syncState: "not-connected", error: "Sign in to Gocara before syncing to Figma." },
      { status: 401, headers: NO_STORE },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { ok: false, error: "Request body must be an object." },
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

  if (!isValidEditorDocument(payload.originalDocument)) {
    return NextResponse.json(
      { ok: false, error: "Valid originalDocument is required." },
      { status: 400, headers: NO_STORE },
    );
  }

  const cookieVal = request.cookies.get(FIGMA_OAUTH_TOKEN_COOKIE)?.value;
  const inspected = await inspectFigmaTokenCookie(cookieVal, session.user.id);
  const credential =
    inspected.credential ??
    (await resolveUserFigmaOAuthCredential({
      userId: session.user.id,
      cookieValue: cookieVal,
    }));

  const db = getDatabase();
  await db.init();

  const verifyRemote =
    payload.verifyRemote === true && credential
      ? async (target: { fileKey: string; nodeId?: string }) => {
          const selection = getFigmaProvider({
            userAccessToken: credential.accessToken,
            requireUserOAuth: true,
          });
          if (selection.state !== "configured") {
            return {
              ok: false as const,
              status: 401,
              authorizationRequired: true,
              error: selection.fallbackReason || "Connect your Figma account before syncing.",
            };
          }
          try {
            const file = await selection.provider.inspectFile({ fileKey: target.fileKey });
            const node = target.nodeId
              ? await selection.provider.inspectNode({ fileKey: target.fileKey, nodeId: target.nodeId })
              : undefined;
            return { ok: true as const, fileName: file.name, frameName: node?.name };
          } catch (error) {
            const mapped = sanitizeFigmaProviderFailure(error);
            return {
              ok: false as const,
              status: mapped.status,
              authorizationRequired: mapped.authorizationRequired,
              error: mapped.message,
            };
          }
        }
      : undefined;

  const result = await executeControlledFigmaSync({
    db,
    userId: session.user.id,
    isGuest: session.user.isGuest,
    projectId,
    credential,
    authorizationExpired: inspected.expired && !credential,
    originalDocument: payload.originalDocument,
    approvedDesign: isValidSnapshot(payload.approvedDesign) ? payload.approvedDesign : null,
    updatedDesign: isValidSnapshot(payload.updatedDesign) ? payload.updatedDesign : null,
    validationReport: isValidReport(payload.validationReport) ? payload.validationReport : null,
    fileKey: typeof payload.fileKey === "string" ? payload.fileKey : undefined,
    nodeId: typeof payload.nodeId === "string" ? payload.nodeId : undefined,
    frameName: typeof payload.frameName === "string" ? payload.frameName : undefined,
    forceRetry: payload.forceRetry === true,
    verifyFigmaTarget: verifyRemote,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        syncState: result.syncState,
        error: result.error,
        record: result.record ?? null,
        syncSnapshot: result.syncSnapshot,
      },
      { status: result.status, headers: NO_STORE },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      idempotentReplay: result.idempotentReplay,
      record: result.record,
      syncSnapshot: result.syncSnapshot,
      syncCode: result.session.code,
      deepLinkUrl: result.session.deepLinkUrl,
      webUrl: result.session.webUrl,
      expiresAt: result.session.expiresAt,
      manifest: result.manifest,
    },
    { status: 200, headers: NO_STORE },
  );
}
