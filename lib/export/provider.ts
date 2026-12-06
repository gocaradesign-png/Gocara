import type { ExportProvider, ExportResult } from "./types";
import { validateExportRequest } from "./validation.ts";

export class ContractOnlyExportProvider implements ExportProvider {
  readonly id = "export-contract";

  async exportDesign(request: unknown): Promise<ExportResult> {
    const validation = validateExportRequest(request);
    if (!validation.ok) {
      return { status: "invalid_request", reason: validation.reason };
    }

    const { projectId, designInputId, format } = validation.request;
    return {
      status: "unsupported",
      projectId,
      designInputId,
      format,
      reason: `Server-side ${format.toUpperCase()} export is not implemented.`,
    };
  }
}
