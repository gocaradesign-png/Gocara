import { NextResponse } from "next/server";
import { getAuthService, SESSION_COOKIE_NAME } from "@/lib/auth";
import { recordUserLoginActivity } from "@/lib/analytics/tracking";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json({ error: "Invalid content type. Expected application/json" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }

    const { email, password, name } = body;
    const authService = getAuthService();
    const result = await authService.signUp({ email, password, name });

    if (result.status === "error") {
      const status = result.reason.includes("already registered")
        ? 409
        : result.reason.includes("reserved")
        ? 403
        : 400;
      return NextResponse.json({ error: result.reason }, { status });
    }

    if (result.status === "authenticated") {
      const verifiedSession = await authService.verifySession(result.sessionToken);
      if (verifiedSession) {
        await recordUserLoginActivity(verifiedSession);
      }

      const response = NextResponse.json(
        { user: result.user },
        { status: 201, headers: { "Cache-Control": "no-store" } },
      );

      response.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: result.sessionToken,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        expires: new Date(result.expiresAt),
      });

      return response;
    }

    return NextResponse.json({ error: "Failed to sign up" }, { status: 500 });
  } catch {
    return NextResponse.json({ error: "An unexpected error occurred during signup" }, { status: 500 });
  }
}
