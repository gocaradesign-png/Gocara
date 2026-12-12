import "server-only";

import type { FigmaFileSummary, FigmaImportedImage, FigmaNodeSummary } from "@/lib/domain";
import {
  FigmaProviderError,
  type FigmaDesignImportRequest,
  type FigmaFileInspectionRequest,
  type FigmaNodeInspectionRequest,
  type FigmaProvider,
} from "@/lib/figma/provider";
import {
  FigmaResponseValidationError,
  extractFigmaFrameData,
  findFirstRenderableNode,
  readFigmaFileMetadata,
  readFigmaImageUrl,
  readFigmaNodePayload,
  validateFigmaFileResponse,
  validateFigmaNodeResponse,
} from "@/lib/figma/figma-response-validator";
import {
  downloadFigmaImage,
  readPngDimensions,
  resolveFigmaDownloadUrl,
  type FigmaDownloadUrlResolver,
} from "@/lib/figma/figma-image";

const FIGMA_API_TIMEOUT_MS = 15_000;
const MAX_FIGMA_RESPONSE_BYTES = 8 * 1024 * 1024;

/**
 * Talks to the Figma REST API from the server. The credential is injected through the
 * constructor and is only ever sent via Authorization: Bearer (OAuth) or X-Figma-Token (PAT).
 * It is never written to a URL, a log line, a response body, or an error message.
 */
export class FigmaApiProvider implements FigmaProvider {
  readonly id = "figma-api";
  readonly capabilities = {
    canInspectFile: true,
    canInspectNode: true,
    canImportDesign: true,
  } as const;

  constructor(
    private readonly accessToken: string,
    private readonly baseUrl: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly resolveDownloadUrl: FigmaDownloadUrlResolver = resolveFigmaDownloadUrl,
    private readonly timeoutMs = FIGMA_API_TIMEOUT_MS,
    private readonly authScheme: "token" | "bearer" = "token",
  ) {}

  async inspectFile(request: FigmaFileInspectionRequest): Promise<FigmaFileSummary> {
    const payload = await this.requestJson(
      `/v1/files/${encodeURIComponent(request.fileKey)}`,
      { depth: "1" },
      request.signal,
    );
    try {
      return validateFigmaFileResponse(payload, request.fileKey);
    } catch (error) {
      if (error instanceof FigmaResponseValidationError) {
        throw new FigmaProviderError("failed", "The Figma API returned an unexpected file response.");
      }
      throw error;
    }
  }

  async inspectNode(request: FigmaNodeInspectionRequest): Promise<FigmaNodeSummary> {
    const payload = await this.requestJson(
      `/v1/files/${encodeURIComponent(request.fileKey)}/nodes`,
      { ids: request.nodeId, depth: "1" },
      request.signal,
    );
    const nodePayload = readFigmaNodePayload(payload, request.nodeId);
    if (!nodePayload) {
      throw new FigmaProviderError("not_found", "The Figma node could not be found in this file.");
    }
    try {
      return validateFigmaNodeResponse(nodePayload, request.nodeId);
    } catch (error) {
      if (error instanceof FigmaResponseValidationError) {
        throw new FigmaProviderError("failed", "The Figma API returned an unexpected node response.");
      }
      throw error;
    }
  }

  /**
   * Imports a rendered design representation of a Figma file or node.
   *
   * The rendered image is produced by the Figma image export endpoint
   * (GET /v1/images/{file_key}) and downloaded on the server. The signed asset URL is
   * never returned to the client.
   */
  async importDesign(request: FigmaDesignImportRequest): Promise<FigmaImportedImage> {
    const fileKey = request.fileKey;
    const requestedNodeId = request.nodeId;

    let fileMetadata: { name: string; lastModified?: string; version?: string };
    let renderNodeId: string;
    let extractedFrame: import("@/lib/domain").FigmaExtractedFrameData | undefined;

    if (requestedNodeId) {
      // Node level import. Depth 5 captures real child layers, text, fills, and bounding boxes.
      const payload = await this.requestJson(
        `/v1/files/${encodeURIComponent(fileKey)}/nodes`,
        { ids: requestedNodeId, depth: "5" },
        request.signal,
      );
      const nodePayload = readFigmaNodePayload(payload, requestedNodeId);
      if (!nodePayload) {
        throw new FigmaProviderError("not_found", "The Figma node could not be found in this file.");
      }
      try {
        validateFigmaNodeResponse(nodePayload, requestedNodeId);
        fileMetadata = readFigmaFileMetadata(payload);
        extractedFrame = extractFigmaFrameData({
          payload,
          fileKey,
          fileName: fileMetadata.name,
          rootNodeId: requestedNodeId,
          fromNodeEndpoint: true,
        });
      } catch (error) {
        if (error instanceof FigmaResponseValidationError) {
          throw new FigmaProviderError("failed", "The Figma API returned an unexpected node response.");
        }
        throw error;
      }
      renderNodeId = requestedNodeId;
    } else {
      // File level import. Depth 5 captures real child node tree of the first renderable frame.
      const payload = await this.requestJson(
        `/v1/files/${encodeURIComponent(fileKey)}`,
        { depth: "5" },
        request.signal,
      );
      const target = findFirstRenderableNode(payload);
      if (!target) {
        throw new FigmaProviderError("not_available", "This Figma file has no renderable frame to import.");
      }
      try {
        fileMetadata = readFigmaFileMetadata(payload);
        extractedFrame = extractFigmaFrameData({
          payload,
          fileKey,
          fileName: fileMetadata.name,
          rootNodeId: target.nodeId,
          fromNodeEndpoint: false,
        });
      } catch (error) {
        if (error instanceof FigmaResponseValidationError) {
          throw new FigmaProviderError("failed", "The Figma API returned an unexpected file response.");
        }
        throw error;
      }
      renderNodeId = target.nodeId;
    }

    const imagePayload = await this.requestJson(
      `/v1/images/${encodeURIComponent(fileKey)}`,
      { ids: renderNodeId, format: "png", scale: "1" },
      request.signal,
    );
    const signedImageUrl = readFigmaImageUrl(imagePayload, renderNodeId);
    if (!signedImageUrl) {
      throw new FigmaProviderError("not_available", "Figma could not render this design as an image.");
    }

    const downloadUrl = await this.resolveDownloadUrl(signedImageUrl);
    const image = await downloadFigmaImage({
      fetcher: this.fetcher,
      url: downloadUrl,
      fileName: "gocara-figma-import.png",
      signal: request.signal,
      timeoutMs: this.timeoutMs,
    });
    const dimensions = readPngDimensions(image.bytes);

    return {
      source: "figma",
      originalUrl: request.originalUrl,
      normalizedUrl: request.normalizedUrl,
      fileKey,
      nodeId: renderNodeId,
      ...(requestedNodeId ? { requestedNodeId } : {}),
      fileName: image.fileName,
      mimeType: image.mimeType,
      bytes: image.bytes,
      sizeBytes: image.sizeBytes,
      ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}),
      file: {
        name: fileMetadata.name,
        ...(fileMetadata.lastModified ? { lastModified: fileMetadata.lastModified } : {}),
        ...(fileMetadata.version ? { version: fileMetadata.version } : {}),
      },
      importedAt: new Date().toISOString(),
      ...(extractedFrame ? { extractedFrame } : {}),
    };
  }

  private async requestJson(
    pathname: string,
    searchParams: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const url = new URL(`${this.baseUrl}${pathname}`);
    for (const [key, value] of Object.entries(searchParams)) url.searchParams.set(key, value);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const abortFromCaller = () => controller.abort();
    signal?.addEventListener("abort", abortFromCaller, { once: true });

    try {
      const response = await this.fetcher(url, {
        headers: {
          ...(this.authScheme === "bearer"
            ? { Authorization: `Bearer ${this.accessToken}` }
            : { "X-Figma-Token": this.accessToken }),
          accept: "application/json",
        },
        signal: controller.signal,
        cache: "no-store",
      });

      const declaredLength = Number(response.headers.get("content-length"));
      if (Number.isFinite(declaredLength) && declaredLength > MAX_FIGMA_RESPONSE_BYTES) {
        throw new FigmaProviderError("failed", "The Figma API response was too large to read.");
      }

      if (response.status === 401 || response.status === 403) {
        throw new FigmaProviderError("unauthorized", "Figma rejected the configured access token.");
      }
      if (response.status === 404) {
        throw new FigmaProviderError("not_found", "The Figma file or node could not be found.");
      }
      if (response.status === 429) {
        const retryAfter = response.headers.get("retry-after")?.trim() || undefined;
        const figmaPlanTier = response.headers.get("x-figma-plan-tier")?.trim() || undefined;
        const figmaRateLimitType = response.headers.get("x-figma-rate-limit-type")?.trim() || undefined;
        const figmaUpgradeLink = response.headers.get("x-figma-upgrade-link")?.trim() || undefined;
        const contentType = response.headers.get("content-type")?.trim() || undefined;

        const rawText = await response.text().catch(() => "");
        let parsedErr: string | undefined;
        let errorType = "http_429";
        try {
          const parsed = JSON.parse(rawText) as { err?: unknown; error?: unknown; message?: unknown } | null;
          if (parsed && typeof parsed === "object") {
            errorType = "figma_json_429";
            const candidate = parsed.err ?? parsed.error ?? parsed.message;
            if (typeof candidate === "string" && candidate.trim()) {
              parsedErr = candidate.trim();
            }
          }
        } catch {
          if (rawText.trim()) {
            errorType = contentType?.includes("text/html") ? "edge_or_html_429" : "text_429";
          }
        }

        const rawSnippet = (parsedErr ?? rawText.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()).slice(0, 180);
        const safeBodySnippet =
          rawSnippet && !/figd_|bearer\s+|x-figma-token|token=/i.test(rawSnippet)
            ? rawSnippet
            : undefined;

        const diagnostics = {
          layer: "figma-rest-api" as const,
          host: url.origin,
          path: url.pathname,
          status: response.status,
          ...(retryAfter ? { retryAfter } : {}),
          ...(figmaPlanTier ? { figmaPlanTier } : {}),
          ...(figmaRateLimitType ? { figmaRateLimitType } : {}),
          ...(figmaUpgradeLink ? { figmaUpgradeLink } : {}),
          ...(contentType ? { contentType } : {}),
          errorType,
          ...(safeBodySnippet ? { safeBodySnippet } : {}),
        };

        console.warn("[figma-import] Upstream Figma REST API returned HTTP 429.", diagnostics);
        throw new FigmaProviderError("rate_limited", "The Figma API rate limit was reached.", diagnostics);
      }
      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as { err?: unknown } | null;
        const figmaDetail =
          errorBody && typeof errorBody.err === "string" && errorBody.err.trim()
            ? `: ${errorBody.err.trim().slice(0, 160)}`
            : "";
        throw new FigmaProviderError(
          "failed",
          `The Figma API request failed (HTTP ${response.status})${figmaDetail}.`,
        );
      }

      try {
        return await response.json();
      } catch {
        throw new FigmaProviderError("failed", "The Figma API returned an unreadable response.");
      }
    } catch (error) {
      if (error instanceof FigmaProviderError) throw error;
      if (controller.signal.aborted) {
        throw new FigmaProviderError("timeout", "The Figma API request timed out.");
      }
      const detail = error instanceof Error ? ` (${error.name})` : "";
      throw new FigmaProviderError("failed", `The Figma API request could not be completed${detail}.`);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abortFromCaller);
    }
  }
}
