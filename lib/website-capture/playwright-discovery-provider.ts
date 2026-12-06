import "server-only";

import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright-core";
import { type DiscoveredWebsitePage, type WebsitePageDiscoverySource } from "@/lib/domain";
import { getEnvironmentConfig } from "@/lib/config/environment";
import { createSafeEgressProxy, resolvePublicWebsiteUrl, UnsafeWebsiteDestinationError } from "@/lib/website-capture/safe-egress-proxy";
import {
  filterAndPrioritizeDiscoveredLinks,
  type RawDiscoveredLinkCandidate,
} from "@/lib/website-capture/scroll-and-discover";
import {
  WebsiteDiscoveryError,
  type WebsiteDiscoveryProvider,
  type WebsiteDiscoveryRequest,
} from "@/lib/website-capture/provider";

const NAVIGATION_TIMEOUT_MS = 18_000;
const PAGE_SETTLE_MS = 350;
const MAX_PAGE_REQUESTS = 220;
const MAX_LINKS_INSPECTED = 2_000;
const MAX_INTERNAL_PAGES = 5;
const DISCOVERY_VIEWPORT = { width: 1440, height: 900 };

async function closeBrowser(browser: Browser | undefined) {
  if (browser && browser.isConnected()) await browser.close().catch(() => undefined);
}

async function closeProxy(server: Awaited<ReturnType<typeof createSafeEgressProxy>>["server"] | undefined) {
  if (!server?.listening) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function isSameSiteOrigin(a: string, b: string): boolean {
  if (a === b) return true;
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    if (ua.protocol !== ub.protocol) return false;
    const stripWww = (host: string) => host.toLowerCase().replace(/^www\./, "");
    return stripWww(ua.hostname) === stripWww(ub.hostname);
  } catch {
    return false;
  }
}

function normalizedPageUrl(value: string): URL {
  const url = new URL(value);
  url.hash = "";
  return url;
}

function pageTitle(value: string | null | undefined): string | undefined {
  const normalized = value?.replace(/\s+/g, " ").trim().slice(0, 200);
  return normalized || undefined;
}

function discoveredPage(url: URL, source: WebsitePageDiscoverySource, title?: string): DiscoveredWebsitePage {
  return {
    url: url.toString(),
    pathname: url.pathname,
    ...(title ? { title } : {}),
    discoverySource: source,
    selected: false,
  };
}

export class PlaywrightWebsiteDiscoveryProvider implements WebsiteDiscoveryProvider {
  readonly id = "playwright-chromium";
  private readonly executablePath = getEnvironmentConfig().websiteCapture.chromiumExecutablePath;

  async discover(request: WebsiteDiscoveryRequest): Promise<DiscoveredWebsitePage[]> {
    let browser: Browser | undefined;
    let proxy: Awaited<ReturnType<typeof createSafeEgressProxy>> | undefined;
    const startUrl = normalizedPageUrl(request.url);
    const websiteOrigin = startUrl.origin;
    request.signal.addEventListener("abort", () => {
      void closeBrowser(browser);
    }, { once: true });

    try {
      await resolvePublicWebsiteUrl(startUrl.toString());
    } catch (error) {
      if (error instanceof UnsafeWebsiteDestinationError) throw new WebsiteDiscoveryError("blocked");
      throw new WebsiteDiscoveryError("failed");
    }

    const executablePath = this.executablePath ?? chromium.executablePath();
    if (!existsSync(executablePath)) throw new WebsiteDiscoveryError("unavailable");

    try {
      proxy = await createSafeEgressProxy();
      if (request.signal.aborted) throw new WebsiteDiscoveryError("timeout");
      browser = await chromium.launch({
        executablePath,
        headless: true,
        proxy: { server: proxy.url, bypass: "" },
        args: [
          "--proxy-bypass-list=<-loopback>",
          "--disable-background-networking",
          "--disable-webrtc",
          "--disable-quic",
        ],
      });
      if (request.signal.aborted) throw new WebsiteDiscoveryError("timeout");

      const context = await browser.newContext({
        viewport: DISCOVERY_VIEWPORT,
        deviceScaleFactor: 1,
        serviceWorkers: "block",
        acceptDownloads: false,
      });
      await context.routeWebSocket("**/*", (webSocket) => webSocket.close());
      const page = await context.newPage();
      page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
      page.setDefaultTimeout(NAVIGATION_TIMEOUT_MS);
      let requestCount = 0;
      let mainNavigationBlocked = false;

      await context.route("**/*", async (route) => {
        requestCount += 1;
        if (request.signal.aborted || requestCount > MAX_PAGE_REQUESTS) {
          if (route.request().isNavigationRequest()) mainNavigationBlocked = true;
          await route.abort("blockedbyclient").catch(() => undefined);
          return;
        }

        try {
          const requestUrl = new URL(route.request().url());
          if (requestUrl.username || requestUrl.password) {
            if (route.request().isNavigationRequest()) mainNavigationBlocked = true;
            await route.abort("blockedbyclient");
            return;
          }
          if (route.request().isNavigationRequest() && !isSameSiteOrigin(requestUrl.origin, websiteOrigin)) {
            mainNavigationBlocked = true;
            await route.abort("blockedbyclient");
            return;
          }
          await resolvePublicWebsiteUrl(requestUrl.toString());
          await route.continue();
        } catch (error) {
          if (route.request().isNavigationRequest()) mainNavigationBlocked = true;
          await route.abort("blockedbyclient").catch(() => undefined);
          if (!(error instanceof UnsafeWebsiteDestinationError)) mainNavigationBlocked = true;
        }
      });

      try {
        await page.goto(startUrl.toString(), { waitUntil: "domcontentloaded", timeout: NAVIGATION_TIMEOUT_MS });
      } catch (error) {
        if (mainNavigationBlocked) throw new WebsiteDiscoveryError("blocked");
        throw error;
      }
      if (request.signal.aborted) throw new WebsiteDiscoveryError("timeout");
      if (mainNavigationBlocked) throw new WebsiteDiscoveryError("blocked");

      const currentUrl = normalizedPageUrl(page.url());
      if (!isSameSiteOrigin(currentUrl.origin, websiteOrigin)) throw new WebsiteDiscoveryError("blocked");
      try {
        await resolvePublicWebsiteUrl(currentUrl.toString());
      } catch {
        throw new WebsiteDiscoveryError("blocked");
      }
      await page.waitForTimeout(PAGE_SETTLE_MS);
      if (request.signal.aborted) throw new WebsiteDiscoveryError("timeout");

      const title = pageTitle(await page.title().catch(() => ""));
      const pages: DiscoveredWebsitePage[] = [discoveredPage(currentUrl, "saved-url", title)];

      const links = await page.locator("a[href]").evaluateAll((anchors, maxLinks): RawDiscoveredLinkCandidate[] =>
        anchors.slice(0, maxLinks).map((anchor) => ({
          href: anchor.getAttribute("href"),
          title: (anchor.getAttribute("title") || anchor.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200),
          isDownload: anchor.hasAttribute("download"),
          inHeaderOrNav: Boolean(anchor.closest("header, nav")),
        })), MAX_LINKS_INSPECTED);

      const prioritized = filterAndPrioritizeDiscoveredLinks(
        currentUrl.toString(),
        links,
        MAX_INTERNAL_PAGES,
      );

      for (const link of prioritized) {
        const linkUrl = normalizedPageUrl(link.url);
        pages.push(discoveredPage(linkUrl, "same-origin-link", pageTitle(link.title)));
      }

      return pages;
    } catch (error) {
      if (error instanceof WebsiteDiscoveryError) throw error;
      if (request.signal.aborted) throw new WebsiteDiscoveryError("timeout");
      if (error instanceof Error && error.name === "TimeoutError") throw new WebsiteDiscoveryError("timeout");
      console.error("Website page discovery failed.", error instanceof Error ? error.name : "UnknownError");
      throw new WebsiteDiscoveryError("failed");
    } finally {
      await closeBrowser(browser);
      await closeProxy(proxy?.server);
    }
  }
}