import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { recordUserHeartbeat } from "@/lib/analytics/tracking";

export async function POST(): Promise<NextResponse> {
  try {
    const session = await getSession();
    if (!session || session.user.isGuest) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    await recordUserHeartbeat(session);
    return NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { error: "Failed to record session heartbeat" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
