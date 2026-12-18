import { NextResponse } from "next/server";
import { getAuthService, SESSION_COOKIE_NAME } from "@/lib/auth";
import { recordUserLogoutActivity } from "@/lib/analytics/tracking";

export async function POST(request: Request): Promise<NextResponse> {
  const cookieHeader = request.headers.get("cookie") || "";
  const sessionCookie = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
  const token = sessionCookie ? sessionCookie.slice(SESSION_COOKIE_NAME.length + 1) : "";

  if (token) {
    const session = await getAuthService()
      .verifySession(token)
      .catch(() => null);
    if (session) {
      await recordUserLogoutActivity(session);
    }
  }

  const response = NextResponse.json(
    { success: true },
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
