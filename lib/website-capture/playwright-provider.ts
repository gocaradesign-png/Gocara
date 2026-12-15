import "server-only";

import type { Browser } from "playwright-core";
import { resolvePublicWebsiteUrl, createSafeEgressProxy, UnsafeWebsiteDestinationError } from "@/lib/website-capture/safe-egress-proxy";
import {
  ChromiumUnavailableError,
  launchCaptureBrowser,
  sanitizeCaptureFailureDetail,
} from "@/lib/website-capture/chromium-runtime";
import {
  WebsiteCaptureError,
  type CapturedWebsiteImage,
  type WebsiteCaptureProvider,
  type WebsiteCaptureRequest,
} from "@/lib/website-capture/provider";
import {
  autoScrollFullPage,
  parsePngDimensions,
} from "@/lib/website-capture/scroll-and-discover";
import type { RawExtractedDomSnapshot } from "@/lib/reconstruction/website-dom-reconstructor";

const NAVIGATION_TIMEOUT_MS = 18_000;
const NETWORK_IDLE_WAIT_MS = 3_000;
const PAGE_SETTLE_MS = 500;
const MAX_PAGE_REQUESTS = 260;
// Base64 expands binary size by ~33%; keeping image bytes <= 2.8 MB ensures JSON responses stay under Vercel's 4.5 MB limit.
const MAX_PNG_SAFE_BYTES = 2.8 * 1024 * 1024;
const MAX_JPEG_JSON_SAFE_BYTES = 3.1 * 1024 * 1024;

async function closeBrowser(browser: Browser | undefined) {
  if (browser && browser.isConnected()) await browser.close().catch(() => undefined);
}

async function closeProxy(server: Awaited<ReturnType<typeof createSafeEgressProxy>>["server"] | undefined) {
  if (!server?.listening) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

export class PlaywrightWebsiteCaptureProvider implements WebsiteCaptureProvider {
  readonly id = "playwright-chromium";

  async capture(request: WebsiteCaptureRequest): Promise<CapturedWebsiteImage> {
    let browser: Browser | undefined;
    let proxy: Awaited<ReturnType<typeof createSafeEgressProxy>> | undefined;
    request.signal.addEventListener("abort", () => {
      void closeBrowser(browser);
    }, { once: true });
    try {
      await resolvePublicWebsiteUrl(request.url);
    } catch (error) {
      if (error instanceof UnsafeWebsiteDestinationError) {
        throw new WebsiteCaptureError("blocked");
      }
      throw new WebsiteCaptureError("failed", "The website address could not be resolved.");
    }

    try {
      proxy = await createSafeEgressProxy();
      if (request.signal.aborted) throw new WebsiteCaptureError("timeout");
      browser = await launchCaptureBrowser(proxy.url);
      if (request.signal.aborted) throw new WebsiteCaptureError("timeout");

      const effectiveViewport =
        request.viewport.width >= 1200
          ? { width: 1440, height: 900 }
          : request.viewport;

      const context = await browser.newContext({
        viewport: effectiveViewport,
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
      page.on("framenavigated", (frame) => {
        if (frame === page.mainFrame() && !/^https?:\/\//i.test(frame.url())) {
          mainNavigationBlocked = true;
        }
      });

      await context.route("**/*", async (route) => {
        requestCount += 1;
        if (request.signal.aborted || requestCount > MAX_PAGE_REQUESTS) {
          await route.abort("blockedbyclient").catch(() => undefined);
          return;
        }

        try {
          const browserRequest = route.request();
          const destination = await resolvePublicWebsiteUrl(browserRequest.url());
          if (request.requiredOrigin && browserRequest.isNavigationRequest() &&
            destination.url.origin !== request.requiredOrigin) {
            throw new UnsafeWebsiteDestinationError();
          }
          await route.continue();
        } catch (error) {
          if (route.request().isNavigationRequest()) mainNavigationBlocked = true;
          await route.abort("blockedbyclient").catch(() => undefined);
          if (!(error instanceof UnsafeWebsiteDestinationError)) mainNavigationBlocked = true;
        }
      });

      try {
        await page.goto(request.url, { waitUntil: "domcontentloaded", timeout: NAVIGATION_TIMEOUT_MS });
      } catch (error) {
        if (mainNavigationBlocked) throw new WebsiteCaptureError("blocked");
        throw error;
      }
      if (mainNavigationBlocked || request.signal.aborted) {
        throw new WebsiteCaptureError(request.signal.aborted ? "timeout" : "blocked");
      }
      try {
        const capturedPageUrl = await resolvePublicWebsiteUrl(page.url());
        if (request.requiredOrigin && capturedPageUrl.url.origin !== request.requiredOrigin) {
          throw new UnsafeWebsiteDestinationError();
        }
      } catch {
        throw new WebsiteCaptureError("blocked");
      }
      await page.waitForLoadState("networkidle", { timeout: NETWORK_IDLE_WAIT_MS }).catch(() => undefined);
      await page.waitForTimeout(PAGE_SETTLE_MS);
      if (mainNavigationBlocked || request.signal.aborted) {
        throw new WebsiteCaptureError(request.signal.aborted ? "timeout" : "blocked");
      }

      // Full scrollable page scan: auto-scroll viewport-by-viewport (~300ms steps),
      // trigger lazy-loaded sections/images, handle dynamic height growth, and return to (0, 0).
      const scrollSummary = await autoScrollFullPage(
        {
          async getMetrics() {
            return page.evaluate(() => ({
              scrollY: Math.round(window.scrollY || document.documentElement.scrollTop || 0),
              viewportHeight: window.innerHeight || 900,
              scrollHeight: Math.max(
                document.body?.scrollHeight || 0,
                document.documentElement?.scrollHeight || 0,
                window.innerHeight || 900,
              ),
            }));
          },
          async scrollTo(x, y) {
            await page.evaluate(([tx, ty]) => window.scrollTo(tx, ty), [x, y]);
          },
          async waitFor(ms) {
            await page.waitForTimeout(ms);
          },
          async waitForLazyAssets(timeoutMs) {
            await page.evaluate(async (maxWait) => {
              const imgs = Array.from(document.querySelectorAll("img"));
              const pending = imgs.filter((img) => !img.complete);
              if (pending.length === 0) return;
              await Promise.race([
                Promise.all(
                  pending.map(
                    (img) =>
                      new Promise<void>((resolve) => {
                        img.addEventListener("load", () => resolve(), { once: true });
                        img.addEventListener("error", () => resolve(), { once: true });
                      }),
                  ),
                ),
                new Promise<void>((resolve) => setTimeout(resolve, maxWait)),
              ]);
            }, timeoutMs);
          },
        },
        { stepWaitMs: 300, bottomSettleMs: 400, maxScrollSteps: 24, maxScrollHeightPx: 18_000 },
      );

      if (mainNavigationBlocked || request.signal.aborted) {
        throw new WebsiteCaptureError(request.signal.aborted ? "timeout" : "blocked");
      }
      try {
        const capturedPageUrl = await resolvePublicWebsiteUrl(page.url());
        if (request.requiredOrigin && capturedPageUrl.url.origin !== request.requiredOrigin) {
          throw new UnsafeWebsiteDestinationError();
        }
      } catch {
        throw new WebsiteCaptureError("blocked");
      }
      const title = (await page.title().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200) || undefined;

      // Extract full-page DOM & computed styles AFTER full scroll & return to top
      const domSnapshot = await page
        .evaluate((targetUrl): RawExtractedDomSnapshot | undefined => {
          if (!document.body) return undefined;
          const bodyStyle = window.getComputedStyle(document.body);
          const htmlStyle = window.getComputedStyle(document.documentElement);
          const isTransparentCssColor = (raw: string | null | undefined): boolean => {
            if (!raw) return true;
            const trimmed = raw.trim().toLowerCase();
            if (!trimmed || trimmed === "transparent" || trimmed === "none") return true;
            const commaAlpha = trimmed.match(/,\s*([0-9.]+%?)\s*\)$/);
            if (commaAlpha) {
              const val = commaAlpha[1]!;
              const alpha = val.endsWith("%") ? parseFloat(val) / 100 : parseFloat(val);
              if (Number.isFinite(alpha) && alpha <= 0.01) return true;
            }
            const slashAlpha = trimmed.match(/\/\s*([0-9.]+%?)\s*\)$/);
            if (slashAlpha) {
              const val = slashAlpha[1]!;
              const alpha = val.endsWith("%") ? parseFloat(val) / 100 : parseFloat(val);
              if (Number.isFinite(alpha) && alpha <= 0.01) return true;
            }
            const hexAlpha = trimmed.match(/^#([0-9a-f]{8}|[0-9a-f]{4})$/);
            if (hexAlpha) {
              const h = hexAlpha[1]!;
              const alphaHex = h.length === 8 ? h.slice(6, 8) : h[3]! + h[3]!;
              if (parseInt(alphaHex, 16) <= 2) return true;
            }
            return false;
          };

          const bgColor = !isTransparentCssColor(bodyStyle.backgroundColor)
            ? bodyStyle.backgroundColor
            : !isTransparentCssColor(htmlStyle.backgroundColor)
            ? htmlStyle.backgroundColor
            : "#ffffff";

          const selector = "header, nav, h1, h2, h3, p, label, button, a, input, textarea, select, img, section, article, footer";
          const nodes = Array.from(document.querySelectorAll(selector));
          const elements: RawExtractedDomSnapshot["elements"] = [];
          const seenRects = new Set<string>();
          const taggedNodes: Element[] = [];

          const resolveAncestorBackground = (startEl: Element | null, fallbackBg: string): string => {
            let cur: Element | null = startEl;
            while (cur) {
              const s = window.getComputedStyle(cur);
              if (s.backgroundColor && !isTransparentCssColor(s.backgroundColor)) {
                return s.backgroundColor;
              }
              cur = cur.parentElement;
            }
            return fallbackBg;
          };

          for (const node of nodes) {
            if (elements.length >= 60) break;
            const style = window.getComputedStyle(node);
            if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) continue;

            const rect = node.getBoundingClientRect();
            const width = Math.round(rect.width);
            const height = Math.round(rect.height);
            if (width < 16 || height < 16) continue;

            const x = Math.round(rect.left + window.scrollX);
            const y = Math.round(rect.top + window.scrollY);
            if (y < 0 || y > 18_000) continue;

            const tag = node.tagName.toLowerCase();
            const text = (
              tag === "img"
                ? node.getAttribute("alt") || "Image section"
                : tag === "input" || tag === "textarea"
                ? node.getAttribute("placeholder") || node.getAttribute("aria-label") || "Input field"
                : node.textContent || ""
            )
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 220);

            if ((tag === "p" || tag === "h1" || tag === "h2" || tag === "h3" || tag === "button" || tag === "a") && !text) {
              continue;
            }

            // Skip oversized plain wrappers containing many nested elements to avoid flattening children
            if ((tag === "section" || tag === "article" || tag === "header" || tag === "footer") && node.children.length > 8 && height > 700) {
              continue;
            }

            const rectKey = `${tag}:${Math.round(x / 10)}:${Math.round(y / 10)}:${Math.round(width / 20)}`;
            if (seenRects.has(rectKey)) continue;
            seenRects.add(rectKey);

            const isActionLink =
              tag === "a" &&
              !isTransparentCssColor(style.backgroundColor) &&
              height >= 26 &&
              width <= 360;

            const type: RawExtractedDomSnapshot["elements"][number]["type"] =
              tag === "button" || isActionLink
                ? "button"
                : tag === "input" || tag === "textarea" || tag === "select"
                ? "input"
                : tag === "img"
                ? "image"
                : tag === "nav" || tag === "header" || tag === "section" || tag === "article" || tag === "footer"
                ? "container"
                : "text";

            const role: RawExtractedDomSnapshot["elements"][number]["role"] =
              tag === "nav" || tag === "header"
                ? "nav"
                : tag === "footer"
                ? "footer"
                : tag === "h1" || tag === "h2" || tag === "h3"
                ? "heading"
                : tag === "button" || isActionLink
                ? elements.some((e) => e.role === "cta")
                  ? "control"
                  : "cta"
                : tag === "input" || tag === "textarea" || tag === "select"
                ? "form"
                : tag === "img"
                ? "image"
                : tag === "section" || tag === "article"
                ? "card"
                : "paragraph";

            const pad = parseFloat(style.paddingTop) || parseFloat(style.paddingLeft) || 0;
            const radius = parseFloat(style.borderRadius) || 0;
            const fontSize = parseFloat(style.fontSize) || 16;
            const fontWeight = parseInt(style.fontWeight, 10) || 400;
            const alignment =
              style.textAlign === "center" || style.textAlign === "right" ? style.textAlign : "left";

            const elementId = `web-${tag}-${elements.length + 1}`;
            node.setAttribute("data-gocara-id", elementId);
            taggedNodes.push(node);

            elements.push({
              id: elementId,
              tag,
              role,
              type,
              ...(text ? { text } : {}),
              x,
              y,
              width,
              height,
              fontSize: Math.round(fontSize),
              fontWeight,
              color: style.color,
              backgroundColor:
                style.backgroundColor && !isTransparentCssColor(style.backgroundColor)
                  ? style.backgroundColor
                  : type === "container" || type === "button" || type === "input"
                  ? resolveAncestorBackground(node.parentElement, bgColor)
                  : "transparent",
              backdropColor: resolveAncestorBackground(node, bgColor),
              borderRadius: Math.round(radius),
              padding: Math.round(pad),
              borderColor: style.borderColor,
              alignment,
            });
          }

          // Clone full hydrated DOM hierarchy with stable data-gocara-id attributes before removing from live DOM
          const resolveAbsoluteAssetUrl = (rawUrl: string | null | undefined, baseHref: string): string | null => {
            if (!rawUrl) return null;
            const trimmed = rawUrl.trim();
            if (!trimmed || /^(?:javascript:|vbscript:|about:)/i.test(trimmed)) return null;
            if (/^(?:data:image\/|https?:\/\/)/i.test(trimmed)) return trimmed;
            if (trimmed.startsWith("#")) return trimmed;
            try {
              const resolved = new URL(trimmed, baseHref);
              if (resolved.protocol === "http:" || resolved.protocol === "https:") {
                return resolved.href;
              }
            } catch {
              return null;
            }
            return null;
          };

          const rewriteCssUrls = (cssText: string, baseHref: string): string =>
            cssText.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (_m, q, rawRef: string) => {
              const ref = rawRef.trim();
              if (!ref || ref.startsWith("data:") || ref.startsWith("#")) {
                return `url(${q}${ref}${q})`;
              }
              const abs = resolveAbsoluteAssetUrl(ref, baseHref);
              return abs ? `url("${abs}")` : "none";
            });

          let capturedHtmlSnapshot: RawExtractedDomSnapshot["capturedHtmlSnapshot"] | undefined;
          try {
            const bodyClone = document.body.cloneNode(true) as HTMLElement;
            for (const tagged of taggedNodes) {
              tagged.removeAttribute("data-gocara-id");
            }

            const unsafeNodes = bodyClone.querySelectorAll(
              'script, noscript, iframe, object, embed, link[rel="preload"][as="script"], link[rel="modulepreload"], meta[http-equiv]',
            );
            for (const u of Array.from(unsafeNodes)) u.remove();

            const allCloned = [bodyClone, ...Array.from(bodyClone.querySelectorAll("*"))];
            for (const el of allCloned) {
              for (const attr of Array.from(el.attributes)) {
                const name = attr.name.toLowerCase();
                if (name.startsWith("on") || name === "srcdoc") {
                  el.removeAttribute(attr.name);
                  continue;
                }
                if (name === "action" || name === "formaction") {
                  el.removeAttribute(attr.name);
                  continue;
                }
                if (name === "href" && el.tagName.toLowerCase() === "a") {
                  el.setAttribute("href", "#gocara-preview");
                  el.removeAttribute("target");
                  continue;
                }
                if (name === "src" || name === "poster" || name === "href" || name === "xlink:href") {
                  const abs = resolveAbsoluteAssetUrl(attr.value, document.baseURI);
                  if (abs) {
                    el.setAttribute(attr.name, abs);
                  } else if (!attr.value.trim().startsWith("#")) {
                    el.removeAttribute(attr.name);
                  }
                }
                if (name === "srcset") {
                  const rewritten = attr.value
                    .split(",")
                    .map((candidate) => {
                      const parts = candidate.trim().split(/\s+/);
                      if (!parts[0]) return "";
                      const abs = resolveAbsoluteAssetUrl(parts[0], document.baseURI);
                      return abs ? [abs, ...parts.slice(1)].join(" ") : "";
                    })
                    .filter(Boolean)
                    .join(", ");
                  if (rewritten) el.setAttribute("srcset", rewritten);
                  else el.removeAttribute("srcset");
                }
              }
              if (el.tagName.toLowerCase() === "img") {
                el.removeAttribute("loading");
                el.removeAttribute("decoding");
                if (!el.getAttribute("src")) {
                  const liveSrc = (el as HTMLImageElement).getAttribute("data-src");
                  const abs = resolveAbsoluteAssetUrl(liveSrc, document.baseURI);
                  if (abs) el.setAttribute("src", abs);
                }
              }
            }

            let cssChunks = "";
            for (const sheet of Array.from(document.styleSheets)) {
              const sheetBase = sheet.href || document.baseURI;
              try {
                const rules = Array.from(sheet.cssRules || []);
                for (const rule of rules) {
                  if (cssChunks.length > 650_000) break;
                  const txt = rule.cssText;
                  if (/^@font-face\b/i.test(txt) && !txt.includes("data:")) {
                    continue;
                  }
                  cssChunks += `${rewriteCssUrls(txt, sheetBase)}\n`;
                }
              } catch {
                // Skip unreadable cross-origin stylesheets
              }
            }

            const rawBodyHtml = bodyClone.innerHTML;
            if (rawBodyHtml && rawBodyHtml.length <= 950_000) {
              capturedHtmlSnapshot = {
                ...(document.documentElement.className ? { htmlClass: document.documentElement.className } : {}),
                ...(document.body.className ? { bodyClass: document.body.className } : {}),
                ...(document.documentElement.getAttribute("style")
                  ? { htmlStyle: document.documentElement.getAttribute("style")! }
                  : {}),
                ...(document.body.getAttribute("style")
                  ? { bodyStyle: document.body.getAttribute("style")! }
                  : {}),
                cssText: cssChunks.slice(0, 650_000),
                bodyHtml: rawBodyHtml,
              };
            }
          } catch {
            for (const tagged of taggedNodes) {
              tagged.removeAttribute("data-gocara-id");
            }
          }

          return {
            url: targetUrl,
            title: document.title || undefined,
            viewportWidth: window.innerWidth || 1280,
            viewportHeight: window.innerHeight || 800,
            scrollHeight: Math.max(window.innerHeight || 800, document.documentElement.scrollHeight || 800),
            backgroundColor: bgColor,
            elements,
            ...(capturedHtmlSnapshot ? { capturedHtmlSnapshot } : {}),
          };
        }, request.url)
        .catch(() => undefined);

      let mimeType: "image/png" | "image/jpeg" = "image/png";
      let fileName = "gocara-website-capture.png";
      let imageBytes = new Uint8Array(
        await page.screenshot({
          type: "png",
          fullPage: true,
          animations: "disabled",
          timeout: NAVIGATION_TIMEOUT_MS,
        }),
      );

      if (imageBytes.byteLength > MAX_PNG_SAFE_BYTES) {
        mimeType = "image/jpeg";
        fileName = "gocara-website-capture.jpg";
        imageBytes = new Uint8Array(
          await page.screenshot({
            type: "jpeg",
            quality: 82,
            fullPage: true,
            animations: "disabled",
            timeout: NAVIGATION_TIMEOUT_MS,
          }),
        );
        if (imageBytes.byteLength > MAX_JPEG_JSON_SAFE_BYTES) {
          imageBytes = new Uint8Array(
            await page.screenshot({
              type: "jpeg",
              quality: 68,
              fullPage: true,
              animations: "disabled",
              timeout: NAVIGATION_TIMEOUT_MS,
            }),
          );
        }
      }

      const pngDims = mimeType === "image/png" ? parsePngDimensions(imageBytes) : null;
      const fullWidth = pngDims?.width ?? domSnapshot?.viewportWidth ?? effectiveViewport.width;
      const fullHeight =
        pngDims?.height ??
        Math.max(effectiveViewport.height, domSnapshot?.scrollHeight ?? scrollSummary.finalHeight);

      return {
        fileName,
        mimeType,
        bytes: imageBytes,
        width: fullWidth,
        height: fullHeight,
        ...(title ? { title } : {}),
        ...(domSnapshot ? { domSnapshot } : {}),
      };
    } catch (error) {
      if (error instanceof WebsiteCaptureError) throw error;
      if (error instanceof ChromiumUnavailableError) {
        throw new WebsiteCaptureError("unavailable", error.message);
      }
      if (request.signal.aborted) throw new WebsiteCaptureError("timeout");
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new WebsiteCaptureError("timeout");
      }
      const detail = sanitizeCaptureFailureDetail(error);
      console.error("Website screenshot capture failed.", error instanceof Error ? error.name : "UnknownError", detail);
      throw new WebsiteCaptureError("failed", detail);
    } finally {
      await closeBrowser(browser);
      await closeProxy(proxy?.server);
    }
  }
}
