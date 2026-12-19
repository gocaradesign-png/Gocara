import { NextResponse } from "next/server";
import { getAiVisualRedesignProvider } from "@/lib/ai/ai-visual-redesign-registry";
import {
  AiVisualRedesignValidationError,
  MAX_AI_VISUAL_REDESIGN_BODY_BYTES,
  validateAiVisualRedesignRequest,
} from "@/lib/ai/ai-visual-redesign-validator";
import { auditRateLimiter, getClientIp } from "@/lib/security/rate-limiter";

export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = auditRateLimiter.check(getClientIp(request));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many redesign requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      { error: "Expected application/json request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const declaredLength = request.headers.get("content-length");
  if (
    declaredLength !== null &&
    Number.isFinite(Number(declaredLength)) &&
    Number(declaredLength) > MAX_AI_VISUAL_REDESIGN_BODY_BYTES
  ) {
    return NextResponse.json(
      { error: "Request payload exceeds the 512 KB limit." },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let rawBodyText: string;
  try {
    rawBodyText = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read request body." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (Buffer.byteLength(rawBodyText, "utf8") > MAX_AI_VISUAL_REDESIGN_BODY_BYTES) {
    return NextResponse.json(
      { error: "Request payload exceeds the 512 KB limit." },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBodyText);
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON request payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const validatedRequest = validateAiVisualRedesignRequest(parsedBody);
    const selection = getAiVisualRedesignProvider();
    const result = await selection.provider.planRedesign(validatedRequest);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AiVisualRedesignValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    console.error(
      "AI visual redesign planning failed.",
      error instanceof Error ? error.name : "UnknownError",
    );
    return NextResponse.json(
      { error: "Unable to generate AI visual redesign right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
