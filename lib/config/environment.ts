import "server-only";

const DEFAULT_FIGMA_API_BASE_URL = "https://api.figma.com";

export type EnvironmentConfig = {
  appUrl?: string;
  ai: { provider?: string; apiKey?: string; model?: string; hasApiKey: boolean };
  websiteCapture: { chromiumExecutablePath?: string };
  figma: {
    /** True when a usable Figma API credential is configured on the server. */
    enabled: boolean;
    hasAccessToken: boolean;
    /** Server side only. Never serialized to the browser and never logged. */
    accessToken?: string;
    /** Reserved for a later OAuth flow. Unused in the current phase. */
    clientId?: string;
    /** Reserved for a later OAuth flow. Unused in the current phase. */
    clientSecret?: string;
    apiBaseUrl: string;
  };
};

export function getEnvironmentConfig(): EnvironmentConfig {
  const configuredProvider = process.env.GOCARA_AI_PROVIDER?.trim().toLowerCase();
  const apiKey = process.env.GOCARA_AI_API_KEY;
  const figmaAccessToken = process.env.FIGMA_ACCESS_TOKEN?.trim();
  const figmaClientId = process.env.FIGMA_CLIENT_ID?.trim();
  const figmaClientSecret = process.env.FIGMA_CLIENT_SECRET?.trim();

  return {
    appUrl: process.env.NEXT_PUBLIC_APP_URL,
    ai: {
      provider: configuredProvider || undefined,
      apiKey: typeof apiKey === "string" && apiKey.trim() ? apiKey.trim() : undefined,
      model: process.env.GOCARA_AI_MODEL?.trim() || undefined,
      hasApiKey: typeof apiKey === "string" && apiKey.trim().length > 0,
    },
    websiteCapture: {
      chromiumExecutablePath: process.env.GOCARA_CHROMIUM_EXECUTABLE_PATH?.trim() || undefined,
    },
    figma: {
      enabled: Boolean(figmaAccessToken),
      hasAccessToken: Boolean(figmaAccessToken),
      accessToken: figmaAccessToken || undefined,
      clientId: figmaClientId || undefined,
      clientSecret: figmaClientSecret || undefined,
      apiBaseUrl: process.env.FIGMA_API_BASE_URL?.trim() || DEFAULT_FIGMA_API_BASE_URL,
    },
  };
}
