import "server-only";

import { DeterministicMockAuditProvider } from "@/lib/ai/mock-audit-provider";
import { VisionAuditProvider } from "@/lib/ai/vision-audit-provider";
import { UnavailableAiProvider, type AiProvider, type AiProviderSelectionState } from "@/lib/ai/provider";
import { getEnvironmentConfig } from "@/lib/config/environment";

export interface AiProviderSelection {
  provider: AiProvider;
  state: AiProviderSelectionState;
  fallbackReason?: string;
}

const configuredVisionProviders = new Set(["openai", "vision", "anthropic", "gemini"]);

export function getAiProvider(): AiProviderSelection {
  const environment = getEnvironmentConfig();
  const providerId = environment.ai.provider;
  const mockProvider = () => new DeterministicMockAuditProvider();

  if (!providerId || providerId === "mock") {
    return { provider: mockProvider(), state: "mock" };
  }

  if (!configuredVisionProviders.has(providerId)) {
    return {
      provider: new UnavailableAiProvider(),
      state: "unknown-provider",
      fallbackReason: "The configured AI provider is not recognized.",
    };
  }

  if (providerId === "openai") {
    if (!environment.ai.apiKey) {
      return {
        provider: new UnavailableAiProvider(),
        state: "unavailable",
        fallbackReason: "OpenAI is selected but no API key is configured.",
      };
    }
    return {
      provider: new VisionAuditProvider(environment.ai.apiKey, environment.ai.model),
      state: "connected",
    };
  }

  if (!environment.ai.hasApiKey) {
    return {
      provider: new UnavailableAiProvider(),
      state: "unavailable",
      fallbackReason: "The configured AI provider has no API key.",
    };
  }

  return {
    provider: new UnavailableAiProvider(),
    state: "configured-but-not-connected",
    fallbackReason: "The configured AI provider is not connected yet.",
  };
}
