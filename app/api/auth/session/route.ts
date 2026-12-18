import { NextResponse } from "next/server";
import { getAuthService, SESSION_COOKIE_NAME } from "@/lib/auth";
import { recordUserHeartbeat } from "@/lib/analytics/tracking";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const cookieHeader = request.headers.get("cookie") || "";
    const cookiesList = cookieHeader.split(";").map((c) => c.trim());
    const sessionCookie = cookiesList.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));

    if (!sessionCookie) {
      return NextResponse.json(
        { user: null, session: null },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const token = sessionCookie.slice(SESSION_COOKIE_NAME.length + 1);
    if (!token) {
      return NextResponse.json(
        { user: null, session: null },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const authService = getAuthService();
    const session = await authService.verifySession(token);

    if (!session) {
      // Clear stale/expired cookie
      const response = NextResponse.json(
        { user: null, session: null },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      response.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: "",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
        expires: new Date(0),
      });
      return response;
    }

    await recordUserHeartbeat(session);

    const { googleSub: _omittedGoogleSub, ...publicSession } = session;
    void _omittedGoogleSub;

    return NextResponse.json(
      { user: session.user, session: publicSession },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { user: null, session: null },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }
}
