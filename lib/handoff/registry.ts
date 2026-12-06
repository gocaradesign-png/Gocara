import { EditorHandoffProvider } from "./provider.ts";
import type { HandoffProvider } from "./types";

export interface HandoffProviderSelection {
  provider: HandoffProvider;
  state: "available";
  reason: string;
}

export function getHandoffProvider(): HandoffProviderSelection {
  return {
    provider: new EditorHandoffProvider(),
    state: "available",
    reason: "HTML, CSS, React, and Developer Specification generation are available.",
  };
}
