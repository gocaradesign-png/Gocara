import "server-only";

import type {
  FigmaFileSummary,
  FigmaImportedImage,
  FigmaNodeSummary,
  FigmaProviderCapabilities,
} from "@/lib/domain";

export type FigmaProviderErrorCode =
  | "not_configured"
  | "unauthorized"
  | "not_found"
  | "not_available"
  | "rate_limited"
  | "timeout"
  | "unsupported"
  | "failed";

export interface FigmaRateLimitDiagnostics {
  layer: "figma-rest-api" | "figma-asset-download";
  host: string;
  path: string;
  status: number;
  retryAfter?: string;
  figmaPlanTier?: string;
  figmaRateLimitType?: string;
  figmaUpgradeLink?: string;
  contentType?: string;
  errorType?: string;
  safeBodySnippet?: string;
}

export class FigmaProviderError extends Error {
  constructor(
    readonly code: FigmaProviderErrorCode,
    message?: string,
    readonly diagnostics?: FigmaRateLimitDiagnostics,
  ) {
    super(message ?? "The Figma request failed.");
    this.name = "FigmaProviderError";
  }
}

export interface FigmaFileInspectionRequest {
  fileKey: string;
  signal?: AbortSignal;
}

export interface FigmaNodeInspectionRequest {
  fileKey: string;
  nodeId: string;
  signal?: AbortSignal;
}

export interface FigmaDesignImportRequest {
  fileKey: string;
  nodeId?: string;
  /** The link exactly as the user supplied it. */
  originalUrl: string;
  /** The canonical link for the same file and node. */
  normalizedUrl: string;
  signal?: AbortSignal;
}

/**
 * The Figma provider contract. Implementations run on the server only and receive the
 * credential through the constructor, so no token ever reaches client code.
 */
export interface FigmaProvider {
  readonly id: string;
  readonly capabilities: FigmaProviderCapabilities;
  inspectFile(request: FigmaFileInspectionRequest): Promise<FigmaFileSummary>;
  inspectNode(request: FigmaNodeInspectionRequest): Promise<FigmaNodeSummary>;
  importDesign(request: FigmaDesignImportRequest): Promise<FigmaImportedImage>;
}

/**
 * Selected when no usable Figma credential exists. Every operation fails with a typed
 * "not_configured" error so the application can report the truth instead of pretending
 * that Figma is connected.
 */
export class UnavailableFigmaProvider implements FigmaProvider {
  readonly id = "unavailable";
  readonly capabilities = {
    canInspectFile: false,
    canInspectNode: false,
    canImportDesign: false,
  } as const;

  private notConfigured(): never {
    throw new FigmaProviderError("not_configured", "Figma is not configured on this server.");
  }

  async inspectFile(): Promise<never> {
    return this.notConfigured();
  }

  async inspectNode(): Promise<never> {
    return this.notConfigured();
  }

  async importDesign(): Promise<never> {
    return this.notConfigured();
  }
}
