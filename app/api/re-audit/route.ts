import { NextResponse } from "next/server";
import { parseAndValidateReauditPayload } from "@/lib/audit/score-explanation";
import { validateApprovedDesign } from "@/lib/workspace/dual-pane-helpers";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = parseAndValidateReauditPayload(rawBody);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const {
      baselineAuditId,
      baselineScore,
      baselineDualAxis,
      originalDocument,
      approvedDesign,
      fixes,
    } = parsed.data;

    const { report, verifiedFixes } = validateApprovedDesign(
      approvedDesign,
      baselineScore,
      fixes,
      originalDocument,
      baselineDualAxis,
    );

    if (baselineAuditId && report.scoreExplanation) {
      report.scoreExplanation = {
        ...report.scoreExplanation,
        baselineAuditId,
      };
    }

    return NextResponse.json(
      {
        report,
        verifiedFixes,
        scoreExplanation: report.scoreExplanation ?? null,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to complete design re-audit.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
