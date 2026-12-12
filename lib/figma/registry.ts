import "server-only";

import { getEnvironmentConfig } from "@/lib/config/environment";
import { FigmaApiProvider } from "@/lib/figma/figma-api-provider";
import { selectFigmaCredentialSource } from "@/lib/figma/figma-oauth";
import { UnavailableFigmaProvider, type FigmaProvider } from "@/lib/figma/provider";
import type { FigmaIntegrationState, FigmaIntegrationStatus } from "@/lib/domain";

export interface FigmaProviderSelection {
  provider: FigmaProvider;
  state: FigmaIntegrationState;
  fallbackReason?: string;
}

export interface GetFigmaProviderOptions {
  /** Per-user Figma OAuth access token. Always preferred over shared env tokens. */
  userAccessToken?: string | null;
  /** When true, never fall back to the shared FIGMA_ACCESS_TOKEN env variable. */
  requireUserOAuth?: boolean;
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

export function getFigmaProvider(options?: GetFigmaProviderOptions): FigmaProviderSelection {
  const environment = getEnvironmentConfig();
  const baseUrl = resolveFigmaApiBaseUrl(environment.figma.apiBaseUrl);
  if (!baseUrl) {
    return {
      provider: new UnavailableFigmaProvider(),
      state: "failed",
      fallbackReason: "The configured Figma API base URL is not an allowed Figma host.",
    };
  }

  const credentialSelection = selectFigmaCredentialSource({
    userAccessToken: options?.userAccessToken,
    sharedAccessToken: environment.figma.accessToken,
    requireUserOAuth: options?.requireUserOAuth,
  });

  if (!credentialSelection.allowed) {
    return {
      provider: new UnavailableFigmaProvider(),
      state: "not_configured",
      fallbackReason: credentialSelection.reason,
    };
  }

  return {
    provider: new FigmaApiProvider(
      credentialSelection.token,
      baseUrl,
      undefined,
      undefined,
      undefined,
      credentialSelection.authScheme,
    ),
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
