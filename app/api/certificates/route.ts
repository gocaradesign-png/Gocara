import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import {
  CertificateValidationError,
  issueServerCertificate,
} from "@/lib/certificates/service";
import { getProjectService } from "@/lib/projects/service";
import {
  findAccessibleCookieProject,
  isProjectAccessibleToUser,
  readWorkspaceProjectsFromCookieHeader,
} from "@/lib/projects/workspace-cookie";

const MAX_CERTIFICATE_REQUEST_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session || session.user.isGuest) {
      return NextResponse.json(
        { error: "Authentication required to issue a verified certificate." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Request must use application/json." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const declaredLength = request.headers.get("content-length");
    if (
      declaredLength &&
      (!Number.isFinite(Number(declaredLength)) ||
        Number(declaredLength) > MAX_CERTIFICATE_REQUEST_BYTES)
    ) {
      return NextResponse.json(
        { error: "Certificate payload exceeds maximum allowed size." },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }

    const rawText = await request.text();
    if (rawText.length > MAX_CERTIFICATE_REQUEST_BYTES) {
      return NextResponse.json(
        { error: "Certificate payload exceeds maximum allowed size." },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const candidateObj =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    const projectId =
      typeof candidateObj?.projectId === "string" ? candidateObj.projectId.trim() : "";
    const isDemo = candidateObj?.isDemo === true || projectId === "northstar";

    if (projectId && !isDemo) {
      const projectService = getProjectService();
      const existing = await projectService.getProject(projectId);
      if (existing && !isProjectAccessibleToUser(existing.project, session.user.id)) {
        return NextResponse.json(
          { error: "You do not have permission to issue a certificate for this project." },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (!existing) {
        const cookieProjects = await readWorkspaceProjectsFromCookieHeader(
          request.headers.get("cookie"),
        );
        const cookieMatch = findAccessibleCookieProject(
          cookieProjects,
          projectId,
          session.user.id,
        );
        if (cookieMatch) {
          await projectService.ensureProjectExists(cookieMatch);
        }
      }
    }

    const issued = await issueServerCertificate(body, {
      issuerUserId: session.user.id,
    });

    return NextResponse.json(issued, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err: unknown) {
    if (err instanceof CertificateValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: "Failed to issue verified certificate." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
