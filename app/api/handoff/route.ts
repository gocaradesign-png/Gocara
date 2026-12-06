import { NextResponse } from "next/server";
import { getHandoffProvider } from "@/lib/handoff/registry";
import type { HandoffResult } from "@/lib/handoff/types";
import {
  isHandoffRequestSizeAllowed,
  validateHandoffRequest,
} from "@/lib/handoff/validation";

class InvalidHandoffBodyError extends Error {
  constructor(readonly reason: "invalid" | "too_large") {
    super(reason);
  }
}

function handoffResponse(result: HandoffResult) {
  const status = result.status === "unsupported"
    ? 501
    : result.status === "invalid_request"
      ? 400
      : result.status === "provider_error"
        ? 502
        : 200;
  return NextResponse.json(result, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readJsonBody(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new InvalidHandoffBodyError("invalid");
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const declaredLength = Number(contentLength);
    if (!Number.isInteger(declaredLength) || declaredLength < 0) {
      throw new InvalidHandoffBodyError("invalid");
    }
    if (!isHandoffRequestSizeAllowed(declaredLength)) {
      throw new InvalidHandoffBodyError("too_large");
    }
  }
  if (!request.body) throw new InvalidHandoffBodyError("invalid");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (!isHandoffRequestSizeAllowed(size)) {
        await reader.cancel();
        throw new InvalidHandoffBodyError("too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown;
  } catch {
    throw new InvalidHandoffBodyError("invalid");
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    const reason = error instanceof InvalidHandoffBodyError && error.reason === "too_large"
      ? "The handoff request exceeds the maximum allowed size."
      : "The handoff request must be valid JSON.";
    return handoffResponse({ status: "invalid_request", reason });
  }

  const validation = validateHandoffRequest(body);
  if (!validation.ok) {
    return handoffResponse({ status: "invalid_request", reason: validation.reason });
  }

  const selection = getHandoffProvider();
  try {
    return handoffResponse(await selection.provider.generateHandoff(validation.request));
  } catch (error) {
    console.error("Handoff provider failed.", error instanceof Error ? error.name : "UnknownError");
    return handoffResponse({
      status: "provider_error",
      projectId: validation.request.projectId,
      designInputId: validation.request.designInputId,
      target: validation.request.target,
      reason: "The handoff provider failed to complete the request.",
    });
  }
}
