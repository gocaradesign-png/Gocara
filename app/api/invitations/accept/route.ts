import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import { NO_STORE_HEADERS } from "@/lib/collaboration/api-guard";
import { acceptProjectInvitation } from "@/lib/collaboration/service";
import { getClientIp, RateLimiter } from "@/lib/security/rate-limiter";

const acceptInviteLimiter = new RateLimiter({ maxRequests: 20, windowMs: 60_000 });

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Please sign in with your invited account email first." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const rate = acceptInviteLimiter.consume(`accept:${session.user.id}:${getClientIp(request)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many invitation requests. Try again shortly." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const rawToken = typeof body?.token === "string" ? body.token.trim() : "";
  if (!rawToken) {
    return NextResponse.json(
      { ok: false, error: "Invitation token is required." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const db = getDatabase();
  await db.init();
  const outcome = await acceptProjectInvitation(db, {
    rawToken,
    user: session.user,
  });

  if (!outcome.ok) {
    return NextResponse.json(
      { ok: false, error: outcome.error },
      { status: outcome.statusCode ?? 400, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      projectId: outcome.projectId,
      member: outcome.member,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
