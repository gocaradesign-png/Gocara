import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditIssue } from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
import { validateSafeUrlSyntax } from "../security/ssrf-firewall.ts";
import {
  applyFixesToDesignSnapshot,
  buildDualPaneFixesFromAudit,
  validateApprovedDesign,
} from "../workspace/dual-pane-helpers.ts";
import { generateUxAuditExportBundle } from "../workspace/ux-audit-export.ts";
import {
  computeOverallWebsiteScore,
  createAuditedWebsitePageEntry,
  createFailedWebsitePageEntry,
  getPageEffectiveScore,
} from "../workspace/website-multi-page.ts";
import {
  autoScrollFullPage,
  filterAndPrioritizeDiscoveredLinks,
  normalizeDiscoverableUrl,
  parsePngDimensions,
} from "./scroll-and-discover.ts";

function makeDoc(id: string, titleText: string, ctaText: string): EditorDocument {
  return {
    id,
    width: 1440,
    height: 3200,
    backgroundColor: "#fcfbf7",
    source: "website-dom",
    reconstruction: {
      source: "website-dom",
      confidence: 0.9,
      extractedElementCount: 2,
      method: "playwright-computed-dom",
      elementRoles: { [`${id}-btn`]: "cta", [`${id}-txt`]: "paragraph" },
    },
    elements: [
      {
        id: `${id}-txt`,
        type: "text",
        text: titleText,
        x: 48,
        y: 120,
        width: 520,
        height: 40,
        fontSize: 13,
        fontWeight: 400,
        color: "#64748b",
      },
      {
        id: `${id}-btn`,
        type: "button",
        text: ctaText,
        x: 48,
        y: 220,
        width: 180,
        height: 34,
        fontSize: 14,
        fontWeight: 500,
        backgroundColor: "#334155",
        color: "#cbd5e1",
        padding: 8,
        borderRadius: 8,
      },
    ],
  };
}

function makeIssue(id: string, title: string, category: AuditIssue["category"]): AuditIssue {
  return {
    id,
    auditId: "audit-step8",
    category,
    severity: "high",
    title,
    summary: `${title} summary`,
    problem: `${title} problem detail`,
    whyItMatters: `${title} conversion impact`,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("Step 8: Full Scrollable Capture, Lazy Load, Internal Discovery & Multi-Page Audit", () => {
  it("1-4. auto-scrolls in viewport steps, handles dynamic lazy scrollHeight growth, respects cap, and returns to (0, 0)", async () => {
    const scrollPositions: number[] = [];
    const waitCalls: number[] = [];
    let currentY = 0;
    let lazyExpanded = false;
    let lazyAssetsLoaded = false;

    const result = await autoScrollFullPage(
      {
        async getMetrics() {
          if (currentY >= 900) lazyExpanded = true;
          const scrollHeight = lazyExpanded ? 3200 : 2200;
          return { scrollY: currentY, viewportHeight: 900, scrollHeight };
        },
        async scrollTo(_x, y) {
          currentY = y;
          scrollPositions.push(y);
        },
        async waitFor(ms) {
          waitCalls.push(ms);
        },
        async waitForLazyAssets() {
          lazyAssetsLoaded = true;
        },
      },
      { stepWaitMs: 300, bottomSettleMs: 400 },
    );

    assert.equal(result.initialHeight, 2200);
    assert.equal(result.heightGrew, true);
    assert.equal(result.finalHeight, 3200);
    assert.equal(result.returnedToTop, true);
    assert.equal(lazyAssetsLoaded, true);
    assert.ok(scrollPositions.includes(900), "Should scroll sequentially by viewport height");
    assert.equal(scrollPositions[scrollPositions.length - 1], 0, "Must return to top (0, 0) before capture");
    assert.ok(waitCalls.some((ms) => ms === 300), "Waits ~300ms per scroll step");

    // Infinite scroll safety limit test
    let infiniteY = 0;
    const infResult = await autoScrollFullPage(
      {
        async getMetrics() {
          return { scrollY: infiniteY, viewportHeight: 900, scrollHeight: infiniteY + 5000 };
        },
        async scrollTo(_x, y) {
          infiniteY = y;
        },
        async waitFor() {},
      },
      { stepWaitMs: 0, bottomSettleMs: 0, maxScrollSteps: 5, maxScrollHeightPx: 4000 },
    );
    assert.equal(infResult.hitSafetyLimit, true);
    assert.equal(infResult.returnedToTop, true);
  });

  it("5. parses full-page PNG dimensions cleanly (full height > 900px viewport)", () => {
    const pngHeader = new Uint8Array(24);
    pngHeader.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const dv = new DataView(pngHeader.buffer);
    dv.setUint32(16, 1440, false);
    dv.setUint32(20, 4820, false);

    const dims = parsePngDimensions(pngHeader);
    assert.deepEqual(dims, { width: 1440, height: 4820 });
  });

  it("6-13. discovers same-origin nav links, normalizes/dedupes URLs, excludes unsafe/external/mailto/tel/hash links, and caps at 5 internal pages", () => {
    const start = "https://acme.example/";
    const discovered = filterAndPrioritizeDiscoveredLinks(start, [
      { href: "https://external.other.com/about", title: "External", inHeaderOrNav: true },
      { href: "#hero", title: "Jump Top", inHeaderOrNav: true },
      { href: "mailto:hello@acme.example", title: "Email Us" },
      { href: "tel:+15551234", title: "Call Us" },
      { href: "javascript:void(0)", title: "JS Action" },
      { href: "/logout", title: "Sign Out", inHeaderOrNav: true },
      { href: "/auth/callback?code=123", title: "OAuth" },
      { href: "/brochure.pdf", title: "PDF" },
      { href: "/about/", title: "About", inHeaderOrNav: true },
      { href: "/about#team", title: "About Team", inHeaderOrNav: true },
      { href: "/services", title: "Services", inHeaderOrNav: true },
      { href: "/pricing", title: "Pricing", inHeaderOrNav: true },
      { href: "/products", title: "Products", inHeaderOrNav: true },
      { href: "/contact", title: "Contact", inHeaderOrNav: true },
      { href: "/blog/post-1", title: "Blog Post", inHeaderOrNav: false },
      { href: "/careers", title: "Careers", inHeaderOrNav: true },
    ]);

    assert.equal(discovered.length, 5, "Capped at maximum 5 additional internal pages");
    const pathnames = discovered.map((d) => d.pathname);
    assert.ok(pathnames.includes("/pricing"));
    assert.ok(pathnames.includes("/services"));
    assert.ok(pathnames.includes("/about"));
    assert.ok(!pathnames.some((p) => p.includes("logout") || p.includes("callback") || p.endsWith(".pdf")));
    assert.equal(new Set(discovered.map((d) => d.url)).size, 5, "Duplicate /about/ and /about#team deduplicated");

    // Verify 0 or 2 internal pages return exact count
    assert.equal(filterAndPrioritizeDiscoveredLinks(start, []).length, 0);
    assert.equal(
      filterAndPrioritizeDiscoveredLinks(start, [
        { href: "/about", title: "About" },
        { href: "/contact", title: "Contact" },
      ]).length,
      2,
    );
    assert.equal(normalizeDiscoverableUrl("mailto:test@example.com", start), null);
    assert.equal(normalizeDiscoverableUrl("tel:12345", start), null);
    assert.equal(normalizeDiscoverableUrl("#section", start), null);
  });

  it("14-22. maintains independent per-page scores, issues, AI fixes, validation, export, failed-page isolation, and overall website score", () => {
    const homeDoc = makeDoc("home", "Home Subheading", "Home CTA");
    const aboutDoc = makeDoc("about", "About Subheading", "About CTA");
    const pricingDoc = makeDoc("pricing", "Pricing Subheading", "Choose Plan");

    const homeIssue = makeIssue("home-i1", "Weak Home CTA", "cta-clarity");
    const pricingIssue = makeIssue("pricing-i1", "Low Pricing Readability", "typography");

    const homeEntry = createAuditedWebsitePageEntry({
      url: "https://acme.example/",
      route: "/",
      title: "Home",
      projectName: "Acme Site",
      screenshotUrl: "blob:home",
      sourceLabel: "acme.example · Home",
      baselineScore: 82,
      initialDocument: homeDoc,
      fixes: buildDualPaneFixesFromAudit([homeIssue], homeDoc),
      auditIssues: [homeIssue],
      canLiveRedesign: true,
    });

    const aboutEntry = createAuditedWebsitePageEntry({
      url: "https://acme.example/about",
      route: "/about",
      title: "About",
      projectName: "Acme Site",
      screenshotUrl: "blob:about",
      sourceLabel: "acme.example · About",
      baselineScore: 76,
      initialDocument: aboutDoc,
      fixes: [],
      auditIssues: [],
      canLiveRedesign: true,
    });

    const failedServicesEntry = createFailedWebsitePageEntry({
      url: "https://acme.example/services",
      route: "/services",
      title: "Services",
      errorMessage: "Timed out loading /services",
      projectName: "Acme Site",
    });

    const pricingEntry = createAuditedWebsitePageEntry({
      url: "https://acme.example/pricing",
      route: "/pricing",
      title: "Pricing",
      projectName: "Acme Site",
      screenshotUrl: "blob:pricing",
      sourceLabel: "acme.example · Pricing",
      baselineScore: 68,
      initialDocument: pricingDoc,
      fixes: buildDualPaneFixesFromAudit([pricingIssue], pricingDoc),
      auditIssues: [pricingIssue],
      canLiveRedesign: true,
    });

    const pages = [homeEntry, aboutEntry, failedServicesEntry, pricingEntry];

    // Overall Website Score skips failed page and averages only audited pages (82, 76, 68 -> 75)
    assert.equal(getPageEffectiveScore(failedServicesEntry), null);
    assert.equal(computeOverallWebsiteScore(pages), Math.round((82 + 76 + 68) / 3));

    // Apply fix on Home ONLY -> Pricing must remain untouched and export-blocked until validated
    const homeDraft = applyFixesToDesignSnapshot(
      homeEntry.updatedDesign,
      homeEntry.fixes,
      [homeEntry.fixes[0]!.id],
    );
    const homeVal = validateApprovedDesign(
      homeDraft.snapshot,
      homeEntry.baselineScore,
      homeDraft.fixes,
      homeEntry.initialDocument,
    );

    const validatedHomeEntry = {
      ...homeEntry,
      updatedDesign: homeDraft.snapshot,
      approvedDesign: homeDraft.snapshot,
      validationReport: homeVal.report,
      fixes: homeVal.verifiedFixes,
      isApproved: true,
    };

    // Export Home (validated) succeeds with Home's fixed CTA text & height
    const homeExport = generateUxAuditExportBundle({
      approvedDesign: validatedHomeEntry.approvedDesign,
      validationReport: validatedHomeEntry.validationReport,
      format: "react-tailwind",
    });
    assert.equal(homeExport.allowed, true);
    assert.match(homeExport.files[0]!.content, /Home CTA/);
    assert.match(homeExport.files[0]!.content, /min-h-\[46px\]/);
    assert.doesNotMatch(homeExport.files[0]!.content, /Choose Plan/);

    // Pricing has NOT been fixed/validated -> Pricing export remains strictly blocked
    const pricingExport = generateUxAuditExportBundle({
      approvedDesign: pricingEntry.approvedDesign,
      validationReport: pricingEntry.validationReport,
      format: "react-tailwind",
    });
    assert.equal(pricingExport.allowed, false);
    assert.match(pricingExport.reason ?? "", /Export unavailable until design validation is complete/i);
  });

  it("23. preserves SSRF checks blocking localhost, private IPs, and non-HTTP protocols", () => {
    assert.equal(validateSafeUrlSyntax("http://127.0.0.1:3000").ok, false);
    assert.equal(validateSafeUrlSyntax("http://localhost/admin").ok, false);
    assert.equal(validateSafeUrlSyntax("http://192.168.1.10").ok, false);
    assert.equal(validateSafeUrlSyntax("http://169.254.169.254/latest/meta-data/").ok, false);
    assert.equal(validateSafeUrlSyntax("file:///etc/passwd").ok, false);
    assert.equal(validateSafeUrlSyntax("https://3belltechnologies.com").ok, true);
  });
});
