import type { EditorDocument } from "@/lib/domain";

export const HANDOFF_TARGETS = ["html", "css", "react", "spec"] as const;
export type HandoffTarget = (typeof HANDOFF_TARGETS)[number];

export * from "./bundle.ts";

export interface HandoffRequest {
  projectId: string;
  designInputId: string;
  target: HandoffTarget;
  document: EditorDocument;
}

export type HandoffResult =
  | {
    status: "generated";
    projectId: string;
    designInputId: string;
    target: HandoffTarget;
    code: string;
    mimeType: string;
  }
  | {
    status: "unsupported";
    projectId: string;
    designInputId: string;
    target: HandoffTarget;
    reason: string;
  }
  | { status: "invalid_request"; reason: string }
  | {
    status: "provider_error";
    projectId: string;
    designInputId: string;
    target: HandoffTarget;
    reason: string;
  };

export interface HandoffProvider {
  readonly id: string;
  generateHandoff(request: unknown): Promise<HandoffResult>;
}
