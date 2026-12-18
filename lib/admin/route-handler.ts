import "server-only";

import { NextResponse } from "next/server";
import { AdminForbiddenError, AdminUnauthorizedError } from "@/lib/auth/admin";
import { ForbiddenError, UnauthorizedError, requireAdmin } from "@/lib/auth/server";
import type { UserSession } from "@/lib/auth/types";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function createAdminGetHandler<T>(
  loader: (session: UserSession) => Promise<T>,
  authorize: () => Promise<UserSession> = requireAdmin,
) {
  return async function GET(): Promise<NextResponse> {
    try {
      const session = await authorize();
      const payload = await loader(session);
      return NextResponse.json(payload, { status: 200, headers: NO_STORE_HEADERS });
    } catch (err) {
      if (err instanceof UnauthorizedError || err instanceof AdminUnauthorizedError) {
        return NextResponse.json(
          { error: "Authentication required" },
          { status: 401, headers: NO_STORE_HEADERS },
        );
      }
      if (err instanceof ForbiddenError || err instanceof AdminForbiddenError) {
        return NextResponse.json(
          { error: "Forbidden: Admin access required" },
          { status: 403, headers: NO_STORE_HEADERS },
        );
      }
      return NextResponse.json(
        { error: "Failed to load admin data" },
        { status: 500, headers: NO_STORE_HEADERS },
      );
    }
  };
}
