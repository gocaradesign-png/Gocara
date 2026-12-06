import "server-only";

import { DeterministicMockRedesignProvider } from "@/lib/ai/mock-redesign-provider";
import { OpenAiRedesignProvider } from "@/lib/ai/openai-redesign-provider";
import { RedesignProviderError, type RedesignProvider, type RedesignProviderSelection } from "@/lib/ai/redesign-provider";
import { getEnvironmentConfig } from "@/lib/config/environment";

class UnavailableRedesignProvider implements RedesignProvider {
  readonly id = "unavailable-redesign";
  readonly name = "Redesign provider unavailable";
  readonly capabilities = {
    kind: "vision" as const,
    supportsVision: true,
    supportsStructuredChanges: true,
  };

  constructor(private readonly reason: string) {}

  async propose(): Promise<never> {
    throw new RedesignProviderError(this.reason, 503);
  }
}

export function getRedesignProvider(): RedesignProviderSelection {
  const environment = getEnvironmentConfig();
  const configuredProvider = environment.ai.provider ??
    process.env.GOCARA_REDESIGN_PROVIDER?.trim().toLowerCase();

  if (!configuredProvider || configuredProvider === "mock") {
    return { provider: new DeterministicMockRedesignProvider() };
  }

  if (configuredProvider === "openai") {
    if (!environment.ai.apiKey) {
      return { provider: new UnavailableRedesignProvider("OpenAI is selected but no API key is configured.") };
    }
    return {
      provider: new OpenAiRedesignProvider(environment.ai.apiKey, environment.ai.model),
    };
  }

  if (["gemini", "anthropic", "vision"].includes(configuredProvider)) {
    return {
      provider: new UnavailableRedesignProvider("The selected redesign provider is not connected."),
    };
  }

  return {
    provider: new UnavailableRedesignProvider("The configured redesign provider is not recognized."),
  };
}
