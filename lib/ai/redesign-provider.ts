import type { EditorElementMatch, RedesignProposal, RedesignRequest, RedesignImage } from "@/lib/domain";

export interface RedesignProviderRequest extends RedesignRequest {
  image: RedesignImage;
  editorElementMatches: EditorElementMatch[];
}

export interface RedesignProviderCapabilities {
  kind: "mock" | "vision";
  supportsVision: boolean;
  supportsStructuredChanges: boolean;
}

export interface RedesignProviderMetadata {
  id: string;
  name: string;
  capabilities: RedesignProviderCapabilities;
  fallbackReason?: string;
}

export interface RedesignProvider {
  readonly id: string;
  readonly name: string;
  readonly capabilities: RedesignProviderCapabilities;
  propose(request: RedesignProviderRequest): Promise<RedesignProposal>;
  proposeVariations?(request: RedesignProviderRequest): Promise<RedesignProposal[]>;
}

export interface RedesignProviderSelection {
  provider: RedesignProvider;
  fallbackReason?: string;
}

export class RedesignProviderError extends Error {
  constructor(
    message: string,
    readonly status: 502 | 503 | 504,
  ) {
    super(message);
    this.name = "RedesignProviderError";
  }
}

export class RedesignProviderResponseError extends Error {
  constructor(message = "The redesign provider returned an invalid proposal.") {
    super(message);
    this.name = "RedesignProviderResponseError";
  }
}
