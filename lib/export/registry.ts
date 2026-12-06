import "server-only";

import { ContractOnlyExportProvider } from "./provider";
import type { ExportProvider } from "./types";

export interface ExportProviderSelection {
  provider: ExportProvider;
  state: "unsupported";
  reason: string;
}

export function getExportProvider(): ExportProviderSelection {
  return {
    provider: new ContractOnlyExportProvider(),
    state: "unsupported",
    reason: "Server-side export generation is not implemented.",
  };
}
