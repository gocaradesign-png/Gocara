import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getBetaService } from "@/lib/beta/service";
import type { BetaFeedbackType } from "@/lib/db/schema";

export async function GET(): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const service = getBetaService();
    const feedbacks = await service.listFeedback(session.user.id);
    return NextResponse.json(
      { feedbacks, storage: "local" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Failed to read local feedback records" }, { status: 500 });
  }
}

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
    const service = getBetaService();
    const feedback = await service.submitFeedback({
      type: (typeof payload.type === "string" ? payload.type : "general") as BetaFeedbackType,
      message: typeof payload.message === "string" ? payload.message : "",
      tryingToDo: typeof payload.tryingToDo === "string" ? payload.tryingToDo : undefined,
      category: typeof payload.category === "string" ? payload.category : undefined,
      rating: typeof payload.rating === "number" ? payload.rating : undefined,
      projectId: typeof payload.projectId === "string" ? payload.projectId : undefined,
      userId: session.user.id,
      userEmail: session.user.email,
      userName: session.user.name,
      route: typeof payload.route === "string" ? payload.route : "/",
      workflowStep: typeof payload.workflowStep === "string" ? payload.workflowStep : undefined,
    });

    return NextResponse.json(
      {
        feedback,
        savedLocally: true,
        notice: "Feedback recorded locally for Gocara Early Access review.",
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to save feedback";
    const status = message.includes("at least") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
