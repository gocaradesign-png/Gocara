import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import {
  FIGMA_OAUTH_TOKEN_COOKIE,
  clearUserFigmaOAuthCredential,
} from "@/lib/figma/figma-oauth";

export async function POST() {
  const session = await getSession();
  if (session && !session.user.isGuest) {
    clearUserFigmaOAuthCredential({ userId: session.user.id });
  }

  const response = NextResponse.json(
    { ok: true, connected: false },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set({
    name: FIGMA_OAUTH_TOKEN_COOKIE,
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
