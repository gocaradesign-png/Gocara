import { NextResponse } from "next/server";
import { getVersionService } from "@/lib/versions/version-service";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; versionId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId, versionId } = await params;
    if (!projectId || !versionId) {
      return NextResponse.json({ error: "projectId and versionId are required" }, { status: 400 });
    }

    const service = getVersionService();
    const result = await service.restoreVersion(projectId, versionId);

    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to restore version";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
