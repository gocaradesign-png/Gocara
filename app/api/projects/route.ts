import { NextResponse } from "next/server";
import { getProjectService } from "@/lib/projects/service";
import {
  getWorkspaceProjectsCookieOptions,
  isProjectAccessibleToUser,
  readWorkspaceProjectsFromCookieHeader,
  serializeWorkspaceProjectsCookie,
  upsertProjectInCookieList,
} from "@/lib/projects/workspace-cookie";
import { getSession } from "@/lib/auth/server";
import { getBetaService } from "@/lib/beta/service";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || undefined;
    const status = searchParams.get("status") || undefined;
    const type = searchParams.get("type") || undefined;
    const sortBy = (searchParams.get("sortBy") as "updated" | "created" | "name") || undefined;

    const session = await getSession();
    const service = getProjectService();

    const cookieProjects = await readWorkspaceProjectsFromCookieHeader(
      request.headers.get("cookie"),
    );
    for (const cookieProject of cookieProjects) {
      if (isProjectAccessibleToUser(cookieProject, session?.user.id)) {
        await service.ensureProjectExists(cookieProject);
      }
    }

    const projects = await service.listProjects({
      ownerId: session?.user.id,
      search,
      status,
      type,
      sortBy,
    });

    return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Failed to list projects" }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json({ error: "Expected application/json" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }

    const { name, type, description, tone } = body;
    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Project name is required" }, { status: 400 });
    }

    const validTypes = ["WEBSITE", "MOBILE APP"];
    const projectType = validTypes.includes(type) ? type : "WEBSITE";

    const session = await getSession();
    const service = getProjectService();

    const project = await service.createProject({
      name,
      type: projectType,
      description,
      tone,
      ownerId: session?.user.id,
    });

    try {
      await getBetaService().recordUsageEvent("project_created", project.id);
    } catch {
      // Non-blocking local metric logging
    }

    const existingCookieProjects = await readWorkspaceProjectsFromCookieHeader(
      request.headers.get("cookie"),
    );
    const updatedCookieProjects = upsertProjectInCookieList(existingCookieProjects, project);
    const signedCookieValue = await serializeWorkspaceProjectsCookie(updatedCookieProjects);

    const response = NextResponse.json(
      { project },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set({
      ...getWorkspaceProjectsCookieOptions(),
      value: signedCookieValue,
    });
    return response;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create project";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
