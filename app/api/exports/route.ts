import { NextResponse } from "next/server";
import { getExportProvider } from "@/lib/export/registry";
import type { ExportResult } from "@/lib/export/types";
import { validateExportRequest } from "@/lib/export/validation";

const MAX_EXPORT_REQUEST_BYTES = 2 * 1024 * 1024;

function exportResponse(result: ExportResult) {
  const status = result.status === "unsupported"
    ? 501
    : result.status === "invalid_request"
      ? 400
      : result.status === "failed"
        ? 502
        : 200;
  return NextResponse.json(result, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readJsonBody(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new Error("invalid_request");
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && (!Number.isFinite(Number(contentLength)) || Number(contentLength) > MAX_EXPORT_REQUEST_BYTES)) {
    throw new Error("invalid_request");
  }
  if (!request.body) throw new Error("invalid_request");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_EXPORT_REQUEST_BYTES) {
        await reader.cancel();
        throw new Error("invalid_request");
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
  return JSON.parse(new TextDecoder().decode(body)) as unknown;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch {
    return exportResponse({ status: "invalid_request", reason: "The export request must be valid JSON." });
  }

  const validation = validateExportRequest(body);
  if (!validation.ok) {
    return exportResponse({ status: "invalid_request", reason: validation.reason });
  }

  const selection = getExportProvider();
  return exportResponse(await selection.provider.exportDesign(validation.request));
}
