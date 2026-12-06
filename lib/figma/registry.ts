import "server-only";

import { getEnvironmentConfig } from "@/lib/config/environment";
import { FigmaApiProvider } from "@/lib/figma/figma-api-provider";
import { UnavailableFigmaProvider, type FigmaProvider } from "@/lib/figma/provider";
import type { FigmaIntegrationState, FigmaIntegrationStatus } from "@/lib/domain";

export interface FigmaProviderSelection {
  provider: FigmaProvider;
  state: FigmaIntegrationState;
  fallbackReason?: string;
}

const FIGMA_HOST_SUFFIX = ".figma.com";
const FIGMA_HOST = "figma.com";

/**
 * Only https Figma hosts are accepted, so a misconfigured environment variable can never
 * redirect the server side Figma calls at an arbitrary destination.
 */
function resolveFigmaApiBaseUrl(configuredBaseUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(configuredBaseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const hostname = url.hostname.toLowerCase();
  if (hostname !== FIGMA_HOST && !hostname.endsWith(FIGMA_HOST_SUFFIX)) return null;
  return url.origin;
}

export function getFigmaProvider(): FigmaProviderSelection {
  const environment = getEnvironmentConfig();
  const accessToken = environment.figma.accessToken;

  if (!accessToken) {
    return {
      provider: new UnavailableFigmaProvider(),
      state: "not_configured",
      fallbackReason: "No Figma access token is configured on the server.",
    };
  }

  const baseUrl = resolveFigmaApiBaseUrl(environment.figma.apiBaseUrl);
  if (!baseUrl) {
    return {
      provider: new UnavailableFigmaProvider(),
      state: "failed",
      fallbackReason: "The configured Figma API base URL is not an allowed Figma host.",
    };
  }

  return {
    provider: new FigmaApiProvider(accessToken, baseUrl),
    state: "configured",
  };
}

/**
 * Safe status payload for the client. It reports whether Figma is usable without
 * exposing the credential, the credential length, or any other secret.
 */
export function getFigmaIntegrationStatus(): FigmaIntegrationStatus {
  const selection = getFigmaProvider();
  return {
    state: selection.state,
    configured: selection.state === "configured",
    providerId: selection.provider.id,
    capabilities: { ...selection.provider.capabilities },
    ...(selection.fallbackReason ? { fallbackReason: selection.fallbackReason } : {}),
  };
}
