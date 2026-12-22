import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { createFigmaPluginToken } from "@/lib/figma/plugin-token";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST() {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Sign in to Gocara to generate a Figma plugin connection token." },
      { status: 401, headers: NO_STORE },
    );
  }

  try {
    const issued = await createFigmaPluginToken({
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    });

    return NextResponse.json(
      {
        ok: true,
        token: issued.token,
        expiresAt: issued.expiresAt,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unable to issue a Figma plugin token right now." },
      { status: 500, headers: NO_STORE },
    );
  }
}
