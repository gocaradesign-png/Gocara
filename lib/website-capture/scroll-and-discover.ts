export interface ScrollablePageMetrics {
  scrollY: number;
  viewportHeight: number;
  scrollHeight: number;
}

export interface ScrollablePageController {
  getMetrics(): Promise<ScrollablePageMetrics>;
  scrollTo(x: number, y: number): Promise<void>;
  waitFor(ms: number): Promise<void>;
  waitForLazyAssets?(timeoutMs: number): Promise<void>;
}

export interface AutoScrollOptions {
  stepWaitMs?: number;
  bottomSettleMs?: number;
  maxScrollSteps?: number;
  maxScrollHeightPx?: number;
}

export interface AutoScrollResult {
  stepsExecuted: number;
  initialHeight: number;
  finalHeight: number;
  heightGrew: boolean;
  hitSafetyLimit: boolean;
  returnedToTop: boolean;
}

const DEFAULT_STEP_WAIT_MS = 300;
const DEFAULT_BOTTOM_SETTLE_MS = 400;
const DEFAULT_MAX_SCROLL_STEPS = 24;
const DEFAULT_MAX_SCROLL_HEIGHT_PX = 18_000;

/**
 * Scrolls sequentially from top to bottom in viewport-height increments, waiting ~300ms per step
 * so lazy-loaded images, IntersectionObservers, and deferred sections render.
 * Recalculates scrollHeight after each step, respects an infinite-scroll safety cap, waits briefly
 * at the bottom, and returns cleanly to (0, 0) before DOM inspection and fullPage screenshot.
 */
export async function autoScrollFullPage(
  controller: ScrollablePageController,
  options: AutoScrollOptions = {},
): Promise<AutoScrollResult> {
  const stepWaitMs = options.stepWaitMs ?? DEFAULT_STEP_WAIT_MS;
  const bottomSettleMs = options.bottomSettleMs ?? DEFAULT_BOTTOM_SETTLE_MS;
  const maxSteps = options.maxScrollSteps ?? DEFAULT_MAX_SCROLL_STEPS;
  const maxHeight = options.maxScrollHeightPx ?? DEFAULT_MAX_SCROLL_HEIGHT_PX;

  const initialMetrics = await controller.getMetrics();
  const initialHeight = initialMetrics.scrollHeight;
  let currentY = 0;
  let stepsExecuted = 0;
  let stableBottomChecks = 0;
  let hitSafetyLimit = false;
  let lastObservedHeight = initialHeight;

  await controller.scrollTo(0, 0);

  while (stepsExecuted < maxSteps) {
    const metrics = await controller.getMetrics();
    const effectiveMaxHeight = Math.min(metrics.scrollHeight, maxHeight);
    lastObservedHeight = metrics.scrollHeight;

    const stepSize = Math.max(300, metrics.viewportHeight || 900);
    const nextY = Math.min(currentY + stepSize, Math.max(0, effectiveMaxHeight - stepSize));

    if (currentY + stepSize >= metrics.scrollHeight) {
      // Reached current bottom: scroll to exact bottom, settle, and check if height expanded
      await controller.scrollTo(0, Math.max(0, metrics.scrollHeight - stepSize));
      await controller.waitFor(stepWaitMs);
      stepsExecuted += 1;

      const postBottomMetrics = await controller.getMetrics();
      if (postBottomMetrics.scrollHeight > lastObservedHeight) {
        lastObservedHeight = postBottomMetrics.scrollHeight;
        currentY = nextY;
        stableBottomChecks = 0;
        continue;
      }

      stableBottomChecks += 1;
      if (stableBottomChecks >= 1) {
        break;
      }
    } else {
      currentY = nextY;
      await controller.scrollTo(0, currentY);
      await controller.waitFor(stepWaitMs);
      stepsExecuted += 1;
      const afterMetrics = await controller.getMetrics();
      if (afterMetrics.scrollHeight > lastObservedHeight) {
        lastObservedHeight = afterMetrics.scrollHeight;
      }
      if (currentY >= maxHeight - stepSize) {
        hitSafetyLimit = true;
        break;
      }
    }
  }

  if (stepsExecuted >= maxSteps) {
    hitSafetyLimit = true;
  }

  // Brief settle at bottom for lazy-loaded images / observers before returning top
  if (bottomSettleMs > 0) {
    await controller.waitFor(bottomSettleMs);
  }
  if (controller.waitForLazyAssets) {
    await controller.waitForLazyAssets(1200).catch(() => undefined);
  }

  await controller.scrollTo(0, 0);
  await controller.waitFor(Math.min(200, stepWaitMs));

  const topMetrics = await controller.getMetrics();
  const finalHeight = Math.max(lastObservedHeight, topMetrics.scrollHeight);
  return {
    stepsExecuted,
    initialHeight,
    finalHeight,
    heightGrew: finalHeight > initialHeight,
    hitSafetyLimit,
    returnedToTop: topMetrics.scrollY === 0,
  };
}

/**
 * Extracts exact pixel dimensions from a PNG buffer's IHDR chunk (bytes 16..24).
 */
export function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const isPng =
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  if (!isPng) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

export interface RawDiscoveredLinkCandidate {
  href: string | null;
  title: string;
  isDownload?: boolean;
  inHeaderOrNav?: boolean;
}

export interface PrioritizedDiscoveredLink {
  url: string;
  pathname: string;
  title?: string;
  priorityScore: number;
}

const IGNORED_EXTENSION_RE =
  /\.(?:avif|bmp|css|csv|docx?|eot|gif|ico|jpe?g|js|json|m4a|m4v|mov|mp3|mp4|mpeg|otf|pdf|png|pptx?|rar|svg|tar|tiff?|ttf|wav|webm|webp|woff2?|xlsx?|xml|zip)$/i;

const EXCLUDED_AUTH_LOGOUT_RE =
  /\/(?:logout|log-out|signout|sign-out|auth\/callback|oauth2?\/callback|sso\/callback)(?:\/|$|\?)/i;

const PRIORITY_PAGE_KEYWORDS = [
  { term: "pricing", score: 45 },
  { term: "services", score: 44 },
  { term: "service", score: 42 },
  { term: "products", score: 44 },
  { term: "product", score: 42 },
  { term: "features", score: 42 },
  { term: "solutions", score: 42 },
  { term: "solution", score: 40 },
  { term: "about", score: 40 },
  { term: "contact", score: 38 },
  { term: "home", score: 34 },
] as const;

/**
 * Normalizes a candidate href relative to baseUrl for deterministic deduplication.
 * Rejects non-HTTP(S) links (mailto:, tel:, javascript:), pure #hash anchors, downloads, and auth/logout paths.
 */
export function normalizeDiscoverableUrl(rawHref: string | null | undefined, baseUrl: string): URL | null {
  if (!rawHref || typeof rawHref !== "string") return null;
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  if (/^(?:mailto:|tel:|javascript:|data:|vbscript:|blob:)/i.test(trimmed)) {
    return null;
  }

  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, base);
  } catch {
    return null;
  }

  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  parsed.hash = "";
  // Normalize trailing slash on non-root pathnames so /about and /about/ dedupe identically
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  if (IGNORED_EXTENSION_RE.test(parsed.pathname) || EXCLUDED_AUTH_LOGOUT_RE.test(parsed.pathname)) {
    return null;
  }

  return parsed;
}

/**
 * Filters raw anchors down to same-origin, normalized, deduplicated internal pages
 * prioritized by <header>/<nav> placement and business-critical route keywords.
 * Capped at `maxInternalPages` (default 5 additional internal pages).
 */
export function filterAndPrioritizeDiscoveredLinks(
  startUrlString: string,
  candidates: RawDiscoveredLinkCandidate[],
  maxInternalPages = 5,
): PrioritizedDiscoveredLink[] {
  const startUrl = normalizeDiscoverableUrl(startUrlString, startUrlString);
  if (!startUrl) return [];

  const startNormalized = startUrl.toString();
  const seen = new Set<string>([startNormalized]);
  const ranked: PrioritizedDiscoveredLink[] = [];

  for (const cand of candidates) {
    if (cand.isDownload) continue;
    const url = normalizeDiscoverableUrl(cand.href, startNormalized);
    if (!url) continue;
    if (url.origin !== startUrl.origin) continue;

    const normalized = url.toString();
    if (seen.has(normalized)) continue;
    seen.add(normalized);

    const cleanTitle = cand.title?.replace(/\s+/g, " ").trim().slice(0, 140) || undefined;
    const searchSpace = `${url.pathname} ${cleanTitle ?? ""}`.toLowerCase();

    let priorityScore = 0;
    if (cand.inHeaderOrNav) priorityScore += 50;

    for (const kw of PRIORITY_PAGE_KEYWORDS) {
      if (searchSpace.includes(kw.term)) {
        priorityScore += kw.score;
        break;
      }
    }

    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length <= 1) priorityScore += 12;
    else if (segments.length === 2) priorityScore += 6;

    ranked.push({
      url: normalized,
      pathname: url.pathname,
      ...(cleanTitle ? { title: cleanTitle } : {}),
      priorityScore,
    });
  }

  ranked.sort((a, b) => b.priorityScore - a.priorityScore || a.pathname.localeCompare(b.pathname));
  return ranked.slice(0, Math.max(0, maxInternalPages));
}
