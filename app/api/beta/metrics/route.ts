import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { isValidBetaEventName } from "@/lib/beta/early-access";
import { getBetaService } from "@/lib/beta/service";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json({ error: "Expected application/json" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }

    const payload = body as Record<string, unknown>;
    if (!isValidBetaEventName(payload.event)) {
      return NextResponse.json({ error: "Unsupported event name" }, { status: 400 });
    }

    const service = getBetaService();
    const record = await service.recordUsageEvent(
      payload.event,
      typeof payload.projectId === "string" ? payload.projectId : undefined,
    );

    return NextResponse.json(
      { ok: true, id: record.id, event: record.event },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Failed to record beta metric" }, { status: 500 });
  }
}
