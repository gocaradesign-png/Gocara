import { NextResponse } from "next/server";
import { getVersionService } from "@/lib/versions/version-service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId } = await params;
    if (!projectId) {
      return NextResponse.json({ error: "projectId is required" }, { status: 400 });
    }

    const service = getVersionService();
    const versions = await service.getVersions(projectId);

    return NextResponse.json({ versions }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to fetch versions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<NextResponse> {
  try {
    const { projectId } = await params;
    if (!projectId) {
      return NextResponse.json({ error: "projectId is required" }, { status: 400 });
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json({ error: "Expected application/json" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }

    const { label, editorDocument, score, issueCount, auditId, validationId, designInputId, notes, changes } = body;
    if (!label || typeof label !== "string") {
      return NextResponse.json({ error: "Version label is required" }, { status: 400 });
    }

    if (!editorDocument || typeof editorDocument !== "object") {
      return NextResponse.json({ error: "editorDocument is required" }, { status: 400 });
    }

    const service = getVersionService();
    const version = await service.saveVersionSnapshot({
      projectId,
      label,
      editorDocument,
      score: typeof score === "number" ? score : undefined,
      issueCount: typeof issueCount === "number" ? issueCount : undefined,
      auditId: typeof auditId === "string" ? auditId : undefined,
      validationId: typeof validationId === "string" ? validationId : undefined,
      designInputId: typeof designInputId === "string" ? designInputId : undefined,
      notes: typeof notes === "string" ? notes : undefined,
      changes: Array.isArray(changes) ? changes : undefined,
    });

    return NextResponse.json({ version }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save version";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
