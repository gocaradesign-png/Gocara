import "server-only";

import {
  DeterministicVisualRedesignPlannerProvider,
  OpenAiVisualRedesignPlannerProvider,
  type AiVisualRedesignProvider,
} from "./ai-visual-redesign-provider.ts";

export interface AiVisualRedesignProviderSelection {
  provider: AiVisualRedesignProvider;
  mode: "openai-structured" | "deterministic-fallback";
}

export function getAiVisualRedesignProvider(): AiVisualRedesignProviderSelection {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const enabled =
    Boolean(apiKey) &&
    process.env.GOCARA_ENABLE_AI_REDESIGN !== "false";

  const provider = enabled
    ? new OpenAiVisualRedesignPlannerProvider(apiKey!)
    : new DeterministicVisualRedesignPlannerProvider();

  return {
    provider,
    mode: provider.mode,
  };
}
