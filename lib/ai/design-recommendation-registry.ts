import "server-only";

import {
  HybridDesignAdvisorProvider,
  OpenAiDesignAdvisorEnrichmentClient,
} from "./design-advisor-enrichment.ts";
import { type DesignRecommendationProvider } from "./design-recommendation-provider.ts";

export interface DesignRecommendationProviderSelection {
  provider: DesignRecommendationProvider;
  mode: "deterministic" | "hybrid-ai-enriched";
}

export function getDesignRecommendationProvider(): DesignRecommendationProviderSelection {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const aiEnabled =
    Boolean(apiKey) &&
    process.env.GOCARA_ENABLE_AI_ADVISOR === "true" &&
    process.env.GOCARA_DISABLE_AI_ADVISOR !== "true";

  const provider = aiEnabled
    ? new HybridDesignAdvisorProvider(new OpenAiDesignAdvisorEnrichmentClient(apiKey!))
    : new HybridDesignAdvisorProvider();

  return {
    provider,
    mode: provider.mode,
  };
}
