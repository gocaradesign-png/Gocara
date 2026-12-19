import { connection, NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import {
  FIGMA_OAUTH_TOKEN_COOKIE,
  buildFigmaConnectionStatus,
  inspectFigmaTokenCookie,
  resolveUserFigmaOAuthCredential,
} from "@/lib/figma/figma-oauth";

export async function GET(request: NextRequest) {
  await connection();
  const session = await getSession();

  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { connected: false, authorizationState: "not-connected" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const cookieVal = request.cookies.get(FIGMA_OAUTH_TOKEN_COOKIE)?.value;
  const inspected = await inspectFigmaTokenCookie(cookieVal, session.user.id);
  const credential =
    inspected.credential ??
    (await resolveUserFigmaOAuthCredential({
      userId: session.user.id,
      cookieValue: cookieVal,
    }));

  return NextResponse.json(
    buildFigmaConnectionStatus(credential, { expired: inspected.expired && !credential }),
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
