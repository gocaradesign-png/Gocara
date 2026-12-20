import { NextResponse } from "next/server";
import { getProjectService } from "@/lib/projects/service";
import {
  findAccessibleCookieProject,
  getWorkspaceProjectsCookieOptions,
  isProjectAccessibleToUser,
  readWorkspaceProjectsFromCookieHeader,
  removeProjectFromCookieList,
  serializeWorkspaceProjectsCookie,
  upsertProjectInCookieList,
} from "@/lib/projects/workspace-cookie";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import { canPerformAction, resolveProjectAccess } from "@/lib/collaboration/permissions";

async function resolveProjectWithCookieFallback(
  request: Request,
  projectId: string,
  viewer?: { id: string; email?: string; isGuest?: boolean } | null,
) {
  const service = getProjectService();
  let result = await service.getProject(projectId);
  const cookieProjects = await readWorkspaceProjectsFromCookieHeader(
    request.headers.get("cookie"),
  );

  if (!result) {
    const cookieProject = findAccessibleCookieProject(cookieProjects, projectId, viewer?.id);
    if (cookieProject) {
      await service.ensureProjectExists(cookieProject);
      result = await service.getProject(projectId);
    }
  }

  let role: "owner" | "editor" | "reviewer" | "viewer" | null = null;
  if (result) {
    if (isProjectAccessibleToUser(result.project, viewer?.id)) {
      role = "owner";
    } else if (viewer && !viewer.isGuest) {
      const access = await resolveProjectAccess(getDatabase(), projectId, viewer);
      if (access.allowed && access.role) {
        role = access.role;
      } else {
        return { service, result: null, cookieProjects, role: null };
      }
    } else {
      return { service, result: null, cookieProjects, role: null };
    }
  }

  return { service, result, cookieProjects, role };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId } = await params;
    const session = await getSession();
    const { result } = await resolveProjectWithCookieFallback(
      request,
      projectId,
      session?.user,
    );

    if (!result) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Failed to fetch project" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId } = await params;
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json({ error: "Expected application/json" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }

    const session = await getSession();
    const { service, result, cookieProjects, role } = await resolveProjectWithCookieFallback(
      request,
      projectId,
      session?.user,
    );

    if (!result) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    if (!canPerformAction(role, "editDesign")) {
      return NextResponse.json({ error: "Insufficient permissions to edit this project." }, { status: 403 });
    }

    const updated = await service.updateProject(projectId, body);
    if (!updated) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const signedCookieValue = await serializeWorkspaceProjectsCookie(
      upsertProjectInCookieList(cookieProjects, updated),
    );
    const response = NextResponse.json(
      { project: updated },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set({
      ...getWorkspaceProjectsCookieOptions(),
      value: signedCookieValue,
    });
    return response;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update project";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId } = await params;
    const { searchParams } = new URL(request.url);
    const archiveOnly = searchParams.get("archive") === "true";

    const session = await getSession();
    const { service, result, cookieProjects, role } = await resolveProjectWithCookieFallback(
      request,
      projectId,
      session?.user,
    );

    if (!result) {
      return NextResponse.json({ error: "Project not found or could not be deleted" }, { status: 404 });
    }
    if (role !== "owner") {
      return NextResponse.json({ error: "Only the project owner can archive or delete this project." }, { status: 403 });
    }

    const success = await service.deleteProject(projectId, archiveOnly);
    if (!success) {
      return NextResponse.json({ error: "Project not found or could not be deleted" }, { status: 404 });
    }

    const nextCookieProjects = archiveOnly
      ? upsertProjectInCookieList(cookieProjects, { ...result.project, status: "Archived" })
      : removeProjectFromCookieList(cookieProjects, projectId);
    const signedCookieValue = await serializeWorkspaceProjectsCookie(nextCookieProjects);

    const response = NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set({
      ...getWorkspaceProjectsCookieOptions(),
      value: signedCookieValue,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Failed to delete project" }, { status: 500 });
  }
}
