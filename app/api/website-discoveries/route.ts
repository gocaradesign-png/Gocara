import { NextResponse } from "next/server";
import { MAX_DISCOVERED_WEBSITE_PAGES, normalizeWebsiteUrl } from "@/lib/domain";
import { validateSafeUrlSyntax } from "@/lib/security/ssrf-firewall";
import {
  discoverWebsitePages,
  getWebsiteDiscoveryProvider,
  WebsiteDiscoveryError,
} from "@/lib/website-capture/provider";

const MAX_DISCOVERY_REQUEST_BYTES = 16 * 1024;
const DISCOVERY_TIMEOUT_MS = 20_000;

export const maxDuration = 60;

class InvalidDiscoveryRequestError extends Error {
  constructor() {
    super("The website discovery request is invalid.");
    this.name = "InvalidDiscoveryRequestError";
  }
}

function discoveryErrorResponse(error: string, status: number) {
  return NextResponse.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readDiscoveryRequest(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new InvalidDiscoveryRequestError();
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && Number(declaredLength) > MAX_DISCOVERY_REQUEST_BYTES) {
    throw new InvalidDiscoveryRequestError();
  }
  if (!request.body) throw new InvalidDiscoveryRequestError();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_DISCOVERY_REQUEST_BYTES) {
        await reader.cancel();
        throw new InvalidDiscoveryRequestError();
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof InvalidDiscoveryRequestError) throw error;
    throw new InvalidDiscoveryRequestError();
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
    throw new InvalidDiscoveryRequestError();
  }
}

export async function POST(request: Request) {
  try {
    const body = await readDiscoveryRequest(request);
    if (typeof body !== "object" || body === null || Array.isArray(body) ||
      Object.keys(body).length !== 1 || !("url" in body) || typeof body.url !== "string") {
      return discoveryErrorResponse("Enter the saved website URL to discover pages.", 400);
    }
    const url = normalizeWebsiteUrl(body.url);
    if (!url || url !== body.url) {
      return discoveryErrorResponse("Enter the normalized saved website URL to discover pages.", 400);
    }

    const ssrfCheck = validateSafeUrlSyntax(url);
    if (!ssrfCheck.ok) {
      return discoveryErrorResponse(ssrfCheck.reason, ssrfCheck.errorCode === "PRIVATE_IP_BLOCKED" || ssrfCheck.errorCode === "LOCALHOST_BLOCKED" ? 403 : 400);
    }

    const pages = await discoverWebsitePages(
      getWebsiteDiscoveryProvider(),
      url,
      DISCOVERY_TIMEOUT_MS,
    );

    return NextResponse.json({ pages: pages.slice(0, MAX_DISCOVERED_WEBSITE_PAGES) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof InvalidDiscoveryRequestError) {
      return discoveryErrorResponse("The website discovery request must contain a normalized saved URL.", 400);
    }
    if (error instanceof WebsiteDiscoveryError) {
      if (error.code === "unavailable") {
        return discoveryErrorResponse(
          error.detail || "Website page discovery is unavailable because no discovery engine is configured.",
          503,
        );
      }
      if (error.code === "timeout") {
        return discoveryErrorResponse(
          error.detail || "Website page discovery timed out. Try again later.",
          504,
        );
      }
      if (error.code === "blocked") {
        return discoveryErrorResponse(
          error.detail || "Page discovery is limited to public pages on the saved website origin.",
          403,
        );
      }
      return discoveryErrorResponse(
        error.detail || "Website page discovery failed while loading the target URL. Try again later.",
        502,
      );
    }

    console.error("Website page discovery request failed.", error instanceof Error ? error.name : "UnknownError");
    return discoveryErrorResponse("Website page discovery failed. Try again later.", 500);
  }
}