import { NextResponse } from "next/server";
import { verifyPublicCertificate } from "@/lib/certificates/service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("t");

    const result = await verifyPublicCertificate({
      certificateId: id,
      token,
    });

    const statusCode =
      result.status === "VERIFIED"
        ? 200
        : result.status === "NOT_FOUND"
          ? 404
          : 422;

    return NextResponse.json(result, {
      status: statusCode,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      {
        status: "NOT_FOUND",
        verified: false,
        reason: "Unable to verify certificate at this time.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
