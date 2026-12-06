import type { EditorDocument } from "@/lib/domain";

export const EXPORT_FORMATS = ["png", "jpg", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportRequest {
  projectId: string;
  designInputId: string;
  format: ExportFormat;
  document: EditorDocument;
}

export type ExportResult =
  | {
    status: "success";
    projectId: string;
    designInputId: string;
    format: ExportFormat;
    fileName: string;
    mimeType: string;
  }
  | {
    status: "unsupported";
    projectId: string;
    designInputId: string;
    format: ExportFormat;
    reason: string;
  }
  | { status: "invalid_request"; reason: string }
  | {
    status: "failed";
    projectId: string;
    designInputId: string;
    format: ExportFormat;
    reason: string;
  };

export interface ExportProvider {
  exportDesign(request: unknown): Promise<ExportResult>;
}
