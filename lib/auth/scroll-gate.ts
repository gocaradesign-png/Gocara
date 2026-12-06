/**
 * Scroll-Triggered Auth Prompt Helpers for Gocara Landing Page.
 * Pure TypeScript (no DOM dependencies required at import time) so Node unit tests verify logic directly.
 */

export const SCROLL_AUTH_STORAGE_KEY = "gocara_scroll_auth_prompted";
export const SCROLL_AUTH_THRESHOLD_RATIO = 0.55;

export interface ScrollRatioInput {
  scrollY: number;
  viewportHeight: number;
  documentHeight: number;
}

/**
 * Compute normalized vertical scroll depth [0, 1].
 * Considers both scroll offset and max scrollable height safely.
 */
export function computeScrollProgress({
  scrollY,
  viewportHeight,
  documentHeight,
}: ScrollRatioInput): number {
  const scrollableDistance = Math.max(0, documentHeight - viewportHeight);
  if (scrollableDistance <= 0) return 0;
  return Math.max(0, Math.min(1, scrollY / scrollableDistance));
}

export interface ShouldTriggerScrollAuthOptions {
  scrollProgress: number;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  isModalAlreadyOpen: boolean;
  alreadyPromptedInSession: boolean;
  thresholdRatio?: number;
}

/**
 * Enforce once-per-session 55% scroll auth gate for unauthenticated visitors.
 */
export function shouldTriggerScrollAuthPrompt({
  scrollProgress,
  isAuthenticated,
  isAuthLoading,
  isModalAlreadyOpen,
  alreadyPromptedInSession,
  thresholdRatio = SCROLL_AUTH_THRESHOLD_RATIO,
}: ShouldTriggerScrollAuthOptions): boolean {
  if (isAuthLoading || isAuthenticated) return false;
  if (isModalAlreadyOpen || alreadyPromptedInSession) return false;
  return scrollProgress >= thresholdRatio;
}
