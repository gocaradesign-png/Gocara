import type { Audit, AuditIssue, DesignInput, Improvement, Recommendation, ScreenshotMimeType, UxScore } from "@/lib/domain";
import type { AuditEvidenceSnapshot } from "@/lib/audit/dual-axis-engine";

export interface AuditImage {
  fileName: string;
  mimeType: ScreenshotMimeType;
  sizeBytes: number;
  bytes: Uint8Array;
}

export interface AiProviderCapabilities {
  kind: "mock" | "vision";
  supportsVision: boolean;
}

export type AiProviderSelectionState =
  | "mock"
  | "connected"
  | "configured-but-not-connected"
  | "unavailable"
  | "unknown-provider";

export interface AuditRequest {
  projectId: string;
  inputs: DesignInput[];
  image: AuditImage;
  evidenceSnapshot?: AuditEvidenceSnapshot;
}

export interface AuditResponse {
  audit: Audit;
  score: UxScore;
  issues: AuditIssue[];
  recommendations: Recommendation[];
  provider?: {
    id: string;
    capabilities: AiProviderCapabilities;
    state: AiProviderSelectionState;
    fallbackReason?: string;
  };
}

export interface ImprovementRequest {
  projectId: string;
  audit: Audit;
  issues: AuditIssue[];
  recommendations: Recommendation[];
}

// Future providers can adapt OpenAI or another model service without coupling UI to one vendor.
export interface AiProvider {
  readonly id: string;
  readonly capabilities: AiProviderCapabilities;
  audit(request: AuditRequest): Promise<AuditResponse>;
  improve(request: ImprovementRequest): Promise<Improvement>;
}

export class AiProviderUnavailableError extends Error {
  constructor(message = "The selected AI provider is unavailable.") {
    super(message);
    this.name = "AiProviderUnavailableError";
  }
}

export class UnavailableAiProvider implements AiProvider {
  readonly id = "unavailable";
  readonly capabilities = { kind: "mock", supportsVision: false } as const;
  async audit(): Promise<AuditResponse> { throw new AiProviderUnavailableError(); }
  async improve(): Promise<Improvement> { throw new AiProviderUnavailableError("AI improvements are not configured."); }
}
