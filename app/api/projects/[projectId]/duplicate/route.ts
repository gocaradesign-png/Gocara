import { NextResponse } from "next/server";
import { getProjectService } from "@/lib/projects/service";
import { getSession } from "@/lib/auth/server";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId } = await params;
    const session = await getSession();
    const service = getProjectService();

    const cloned = await service.duplicateProject(projectId, session?.user.id);
    return NextResponse.json({ project: cloned }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to duplicate project";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
