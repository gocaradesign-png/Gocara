import { NextResponse } from "next/server";
import { getProjectService } from "@/lib/projects/service";
import {
  findAccessibleCookieProject,
  getWorkspaceProjectsCookieOptions,
  isProjectAccessibleToUser,
  readWorkspaceProjectsFromCookieHeader,
  serializeWorkspaceProjectsCookie,
  upsertProjectInCookieList,
} from "@/lib/projects/workspace-cookie";
import { getSession } from "@/lib/auth/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId } = await params;
    const session = await getSession();
    const service = getProjectService();

    const cookieProjects = await readWorkspaceProjectsFromCookieHeader(
      request.headers.get("cookie"),
    );

    let source = await service.getProject(projectId);
    if (!source) {
      const cookieProject = findAccessibleCookieProject(cookieProjects, projectId, session?.user.id);
      if (cookieProject) {
        await service.ensureProjectExists(cookieProject);
        source = await service.getProject(projectId);
      }
    }

    if (!source || !isProjectAccessibleToUser(source.project, session?.user.id)) {
      return NextResponse.json({ error: `Project '${projectId}' not found` }, { status: 404 });
    }

    const cloned = await service.duplicateProject(projectId, session?.user.id);
    const signedCookieValue = await serializeWorkspaceProjectsCookie(
      upsertProjectInCookieList(cookieProjects, cloned),
    );

    const response = NextResponse.json(
      { project: cloned },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set({
      ...getWorkspaceProjectsCookieOptions(),
      value: signedCookieValue,
    });
    return response;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to duplicate project";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
