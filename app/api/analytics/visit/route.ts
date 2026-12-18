import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import {
  VISIT_COOKIE_NAME,
  isTrackablePublicAppPath,
  normalizeTrackedPath,
  recordAppVisit,
} from "@/lib/analytics/tracking";

const VISIT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json().catch(() => null)) as { path?: unknown } | null;
    const rawPath = typeof body?.path === "string" ? body.path : "/";
    const path = normalizeTrackedPath(rawPath);

    if (!isTrackablePublicAppPath(path)) {
      return NextResponse.json(
        { recorded: false },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const cookieStore = await cookies();
    const existingVisitorKey = cookieStore.get(VISIT_COOKIE_NAME)?.value?.trim();
    const isNewCookie = !existingVisitorKey;
    const visitorKey =
      existingVisitorKey ||
      (typeof globalThis.crypto?.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

    const session = await getSession().catch(() => null);
    const result = await recordAppVisit({
      visitorKey,
      path,
      userId: session && !session.user.isGuest ? session.user.id : undefined,
    });

    const response = NextResponse.json(
      { recorded: result.recorded },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );

    if (isNewCookie) {
      response.cookies.set({
        name: VISIT_COOKIE_NAME,
        value: visitorKey,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: VISIT_COOKIE_MAX_AGE_SECONDS,
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      { recorded: false },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }
}
