import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { parseFigmaUrl } from "@/lib/domain";
import {
  FIGMA_OAUTH_TOKEN_COOKIE,
  resolveUserFigmaOAuthCredential,
} from "@/lib/figma/figma-oauth";
import { FigmaProviderError } from "@/lib/figma/provider";
import { getFigmaProvider } from "@/lib/figma/registry";

export const maxDuration = 30;

const MAX_IMPORT_REQUEST_BYTES = 4 * 1024;

class InvalidImportRequestError extends Error {}

function figmaErrorResponse(
  error: string,
  status: number,
  extra?: { headers?: Record<string, string>; diagnostics?: unknown },
) {
  return NextResponse.json(
    {
      error,
      ...(extra?.diagnostics ? { diagnostics: extra.diagnostics } : {}),
    },
    {
      status,
      headers: { "Cache-Control": "no-store", ...(extra?.headers ?? {}) },
    },
  );
}

async function readImportRequest(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new InvalidImportRequestError();
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_IMPORT_REQUEST_BYTES) {
    throw new InvalidImportRequestError();
  }
  if (!request.body) throw new InvalidImportRequestError();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMPORT_REQUEST_BYTES) {
        await reader.cancel();
        throw new InvalidImportRequestError();
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof InvalidImportRequestError) throw error;
    throw new InvalidImportRequestError();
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
    throw new InvalidImportRequestError();
  }
}

function providerErrorResponse(error: FigmaProviderError) {
  if (error.code === "not_configured") {
    return figmaErrorResponse("Figma is not configured on this server.", 503);
  }
  if (error.code === "unauthorized") {
    return figmaErrorResponse(
      "Your Figma connection expired or was rejected. Reconnect Figma and try again.",
      401,
    );
  }
  if (error.code === "not_found") {
    return figmaErrorResponse("The Figma file or node could not be found.", 404);
  }
  if (error.code === "not_available") {
    return figmaErrorResponse("Figma could not produce an image for this design.", 404);
  }
  if (error.code === "rate_limited") {
    const d = error.diagnostics;
    const parts: string[] = [];
    if (d?.path) parts.push(`endpoint ${d.path}`);
    if (d?.retryAfter) parts.push(`Retry-After ${d.retryAfter}s`);
    if (d?.figmaRateLimitType) parts.push(`type=${d.figmaRateLimitType}`);
    if (d?.figmaPlanTier) parts.push(`plan=${d.figmaPlanTier}`);
    if (d?.safeBodySnippet) parts.push(d.safeBodySnippet);

    const detailSuffix = parts.length ? ` (${parts.join("; ")})` : "";
    const safeRetryAfter =
      d?.retryAfter && /^[A-Za-z0-9 ,:-]{1,64}$/.test(d.retryAfter) ? d.retryAfter : undefined;
    const headers: Record<string, string> | undefined = safeRetryAfter
      ? { "Retry-After": safeRetryAfter }
      : undefined;

    return figmaErrorResponse(
      `The Figma API rate limit was reached${detailSuffix}. Try again later.`,
      429,
      { headers, diagnostics: d },
    );
  }
  if (error.code === "timeout") {
    return figmaErrorResponse("The Figma API request timed out. Try again later.", 504);
  }
  if (error.code === "unsupported") {
    return figmaErrorResponse("This Figma operation is not available yet.", 501);
  }
  return figmaErrorResponse(error.message || "The Figma API request failed. Try again later.", 502);
}

/**
 * Imports a rendered design representation of a Figma file or node.
 *
 * The request only accepts a Figma link that was validated by the shared Figma URL
 * parser. The credential always comes from the server environment and can never be
 * supplied by the client. The response carries the validated image bytes and safe
 * reference metadata; it never carries a token or a signed asset URL.
 */
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return figmaErrorResponse("Sign in to Gocara and connect Figma to import designs.", 401);
  }

  const credential = await resolveUserFigmaOAuthCredential({
    userId: session.user.id,
    cookieValue: request.cookies.get(FIGMA_OAUTH_TOKEN_COOKIE)?.value,
  });
  if (!credential) {
    return figmaErrorResponse("Connect your Figma account before importing Figma frames.", 401);
  }

  let body: unknown;
  try {
    body = await readImportRequest(request);
  } catch {
    return figmaErrorResponse("The Figma import request must be valid JSON.", 400);
  }

  const bodyObj = body as Record<string, unknown>;
  const keys = Object.keys(bodyObj);
  const validKeys = keys.every((k) => k === "url" || k === "includeStructure");
  if (!validKeys || typeof bodyObj.url !== "string") {
    return figmaErrorResponse("The Figma import request is incomplete or invalid.", 400);
  }
  const includeStructure = bodyObj.includeStructure === true;

  const validation = parseFigmaUrl(bodyObj.url);
  if (validation.status !== "valid") {
    return figmaErrorResponse(validation.errorMessage, 400);
  }

  const selection = getFigmaProvider({
    userAccessToken: credential.accessToken,
    requireUserOAuth: true,
  });
  if (selection.state !== "configured") {
    return figmaErrorResponse(
      selection.fallbackReason || "Connect your Figma account to import Figma designs.",
      503,
    );
  }

  try {
    const imported = await selection.provider.importDesign({
      fileKey: validation.fileKey,
      ...(validation.nodeId ? { nodeId: validation.nodeId } : {}),
      originalUrl: validation.originalUrl,
      normalizedUrl: validation.normalizedUrl,
    });

    if (includeStructure) {
      return NextResponse.json(
        {
          ok: true,
          source: imported.source,
          fileKey: imported.fileKey,
          nodeId: imported.nodeId,
          width: imported.width,
          height: imported.height,
          fileName: imported.fileName,
          mimeType: imported.mimeType,
          imageBase64: Buffer.from(imported.bytes).toString("base64"),
          ...(imported.extractedFrame ? { figmaFrame: imported.extractedFrame } : {}),
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    const responseBody = new Uint8Array(imported.bytes).buffer;
    return new NextResponse(responseBody, {
      headers: {
        "Content-Type": imported.mimeType,
        "Content-Length": String(imported.sizeBytes),
        "X-Figma-Source": imported.source,
        "X-Figma-File-Key": imported.fileKey,
        "X-Figma-Node-Id": imported.nodeId,
        ...(imported.width ? { "X-Import-Width": String(imported.width) } : {}),
        ...(imported.height ? { "X-Import-Height": String(imported.height) } : {}),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "attachment; filename=\"gocara-figma-import.png\"",
      },
    });
  } catch (error) {
    if (error instanceof FigmaProviderError) return providerErrorResponse(error);
    console.error("Figma import failed.", error instanceof Error ? error.name : "UnknownError");
    return figmaErrorResponse("The Figma API request failed. Try again later.", 500);
  }
}
