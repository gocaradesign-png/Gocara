import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { canPerformAction, resolveProjectAccess } from "@/lib/collaboration/permissions";
import { getDatabase } from "@/lib/db";
import { resolveCanonicalPluginHandoffOrigin } from "@/lib/figma/plugin-handoff";
import { createFigmaPluginToken } from "@/lib/figma/plugin-token";
import { isProjectAccessibleToUser } from "@/lib/projects/workspace-cookie";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return NextResponse.json(
      { ok: false, error: "Sign in to Gocara to generate a Figma plugin connection token." },
      { status: 401, headers: NO_STORE },
    );
  }

  try {
    let requestedProjectId: string | undefined;
    try {
      const body = (await request.json()) as unknown;
      if (body && typeof body === "object" && !Array.isArray(body)) {
        const rawProjectId = (body as Record<string, unknown>).projectId;
        if (typeof rawProjectId === "string" && rawProjectId.trim()) {
          requestedProjectId = rawProjectId.trim().slice(0, 128);
        }
      }
    } catch {
      // Optional JSON body: callers without a body still issue user-scoped tokens
    }

    let boundProjectId: string | undefined;
    if (requestedProjectId) {
      const db = getDatabase();
      await db.init();
      const existing = await db.projects.findById(requestedProjectId);
      if (existing) {
        let allowed = isProjectAccessibleToUser(existing, session.user.id);
        if (!allowed) {
          const access = await resolveProjectAccess(db, requestedProjectId, {
            id: session.user.id,
            email: session.user.email,
          });
          allowed = Boolean(
            access.allowed && access.role && canPerformAction(access.role, "editDesign"),
          );
        }
        if (allowed) {
          boundProjectId = existing.id;
        }
      }
    }

    const targetOrigin = resolveCanonicalPluginHandoffOrigin(request.url, request.headers);
    const issued = await createFigmaPluginToken(
      {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
      },
      {
        targetOrigin,
        ...(boundProjectId ? { projectId: boundProjectId } : {}),
      },
    );

    return NextResponse.json(
      {
        ok: true,
        token: issued.token,
        expiresAt: issued.expiresAt,
        targetOrigin,
        ...(boundProjectId ? { projectId: boundProjectId } : {}),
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
