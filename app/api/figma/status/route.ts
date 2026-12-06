import { connection, NextResponse } from "next/server";
import { getFigmaIntegrationStatus } from "@/lib/figma/registry";

/**
 * Reports the truthful state of the server side Figma integration. The response never
 * contains a credential, a credential length, or any other secret.
 */
export async function GET() {
  // The credential state must be read at request time, never baked in at build time.
  await connection();
  const status = getFigmaIntegrationStatus();
  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store" },
  });
}
