import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/server";
import { parseFigmaUrl } from "@/lib/domain";
import {
  FIGMA_OAUTH_TOKEN_COOKIE,
  resolveUserFigmaOAuthCredential,
} from "@/lib/figma/figma-oauth";
import { FigmaProviderError } from "@/lib/figma/provider";
import { getFigmaProvider } from "@/lib/figma/registry";

const MAX_INSPECT_REQUEST_BYTES = 4 * 1024;

class InvalidInspectRequestError extends Error {}

function figmaErrorResponse(error: string, status: number) {
  return NextResponse.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readInspectRequest(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new InvalidInspectRequestError();
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_INSPECT_REQUEST_BYTES) {
    throw new InvalidInspectRequestError();
  }
  if (!request.body) throw new InvalidInspectRequestError();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_INSPECT_REQUEST_BYTES) {
        await reader.cancel();
        throw new InvalidInspectRequestError();
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof InvalidInspectRequestError) throw error;
    throw new InvalidInspectRequestError();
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
    throw new InvalidInspectRequestError();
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
  if (error.code === "rate_limited") {
    return figmaErrorResponse("The Figma API rate limit was reached. Try again later.", 429);
  }
  if (error.code === "timeout") {
    return figmaErrorResponse("The Figma API request timed out. Try again later.", 504);
  }
  if (error.code === "unsupported") {
    return figmaErrorResponse("This Figma operation is not available yet.", 501);
  }
  return figmaErrorResponse("The Figma API request failed. Try again later.", 502);
}

/**
 * Inspects a Figma file and, when the link contains one, a single node inside it.
 * The request only accepts a Figma link: the credential always comes from the server
 * environment and can never be supplied by the client.
 */
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session || session.user.isGuest) {
    return figmaErrorResponse("Sign in to Gocara and connect Figma to inspect designs.", 401);
  }

  const credential = await resolveUserFigmaOAuthCredential({
    userId: session.user.id,
    cookieValue: request.cookies.get(FIGMA_OAUTH_TOKEN_COOKIE)?.value,
  });
  if (!credential) {
    return figmaErrorResponse("Connect your Figma account before inspecting Figma frames.", 401);
  }

  let body: unknown;
  try {
    body = await readInspectRequest(request);
  } catch {
    return figmaErrorResponse("The Figma inspection request must be valid JSON.", 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body) ||
    Object.keys(body).length !== 1 || !("url" in body) || typeof body.url !== "string") {
    return figmaErrorResponse("The Figma inspection request is incomplete or invalid.", 400);
  }

  const validation = parseFigmaUrl(body.url);
  if (validation.status !== "valid") {
    return figmaErrorResponse(validation.errorMessage, 400);
  }

  const selection = getFigmaProvider({
    userAccessToken: credential.accessToken,
    requireUserOAuth: true,
  });
  if (selection.state !== "configured") {
    return figmaErrorResponse(
      selection.fallbackReason || "Connect your Figma account to inspect Figma designs.",
      503,
    );
  }

  try {
    const file = await selection.provider.inspectFile({
      fileKey: validation.fileKey,
    });
    const node = validation.nodeId
      ? await selection.provider.inspectNode({
        fileKey: validation.fileKey,
        nodeId: validation.nodeId,
      })
      : undefined;

    return NextResponse.json({
      file,
      ...(node ? { node } : {}),
      provider: { id: selection.provider.id, state: selection.state },
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof FigmaProviderError) return providerErrorResponse(error);
    console.error("Figma inspection failed.", error instanceof Error ? error.name : "UnknownError");
    return figmaErrorResponse("The Figma API request failed. Try again later.", 500);
  }
}
