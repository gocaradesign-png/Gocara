import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import type { UserSession } from "@/lib/auth/types";
import type { ProjectRole } from "@/lib/domain/collaboration";
import type { Project } from "@/lib/domain/project";
import {
  canPerformAction,
  resolveProjectAccess,
  type RolePermissionMatrix,
} from "@/lib/collaboration/permissions";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export type ProjectRouteAuthSuccess = {
  ok: true;
  session: UserSession;
  project: Project;
  role: ProjectRole;
  permissions: RolePermissionMatrix;
};

export type ProjectRouteAuthFailure = {
  ok: false;
  response: NextResponse;
};

export async function authorizeProjectRoute(
  projectId: string,
  requiredPermission: keyof RolePermissionMatrix = "viewProject",
): Promise<ProjectRouteAuthSuccess | ProjectRouteAuthFailure> {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Authentication required." },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const db = getDatabase();
  const access = await resolveProjectAccess(db, projectId, session.user);
  if (!access.project) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Project not found." },
        { status: 404, headers: NO_STORE_HEADERS },
      ),
    };
  }

  if (!access.allowed || !access.role || !access.permissions) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "You do not have access to this project." },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  if (!canPerformAction(access.role, requiredPermission)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: `Role "${access.role}" does not have permission (${requiredPermission}).`,
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  return {
    ok: true,
    session,
    project: access.project,
    role: access.role,
    permissions: access.permissions,
  };
}
