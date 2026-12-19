import { NextResponse } from "next/server";
import { getDesignRecommendationProvider } from "@/lib/ai/design-recommendation-registry";
import {
  DesignRecommendationValidationError,
  MAX_DESIGN_RECOMMENDATION_BODY_BYTES,
  validateDesignRecommendationRequest,
} from "@/lib/ai/design-recommendation-validator";
import { auditRateLimiter, getClientIp } from "@/lib/security/rate-limiter";

export async function POST(request: Request): Promise<NextResponse> {
  const rateLimit = auditRateLimiter.check(getClientIp(request));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many design recommendation requests. Please wait a moment." },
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
    Number(declaredLength) > MAX_DESIGN_RECOMMENDATION_BODY_BYTES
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

  if (Buffer.byteLength(rawBodyText, "utf8") > MAX_DESIGN_RECOMMENDATION_BODY_BYTES) {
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
    const validatedInput = validateDesignRecommendationRequest(parsedBody);
    const selection = getDesignRecommendationProvider();
    const recommendations = await selection.provider.recommend(validatedInput);

    return NextResponse.json(recommendations, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof DesignRecommendationValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    console.error(
      "Design recommendation request failed.",
      error instanceof Error ? error.name : "UnknownError",
    );
    return NextResponse.json(
      { error: "Unable to generate design recommendations right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
