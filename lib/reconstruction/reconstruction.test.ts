import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditIssue } from "../domain/audit.ts";
import {
  applyFixesToDesignSnapshot,
  buildDualPaneFixesFromAudit,
  createDesignSnapshot,
  validateApprovedDesign,
} from "../workspace/dual-pane-helpers.ts";
import { reconstructFromRgbaPixels } from "./screenshot-reconstructor.ts";
import {
  normalizeCssColorToHex,
  reconstructEditorDocumentFromDom,
  type RawExtractedDomSnapshot,
} from "./website-dom-reconstructor.ts";

function fillRectRgba(
  buf: Uint8ClampedArray,
  gridW: number,
  gridH: number,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
) {
  for (let py = y; py < Math.min(gridH, y + h); py += 1) {
    for (let px = x; px < Math.min(gridW, x + w); px += 1) {
      const idx = (py * gridW + px) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
}

describe("Editable Design Reconstruction Pipeline", () => {
  it("reconstructs structured UI blocks from a landing-page RGBA pixel buffer", () => {
    const gridW = 240;
    const gridH = 180;
    const pixels = new Uint8ClampedArray(gridW * gridH * 4);

    // Warm off-white background #fcfbf7 (252, 251, 247)
    fillRectRgba(pixels, gridW, gridH, 0, 0, gridW, gridH, 252, 251, 247);
    // Top navigation bar #f1efe8
    fillRectRgba(pixels, gridW, gridH, 8, 4, 224, 16, 220, 218, 208);
    // Dark headline bars (#111622)
    fillRectRgba(pixels, gridW, gridH, 16, 40, 108, 12, 17, 22, 34);
    fillRectRgba(pixels, gridW, gridH, 16, 56, 88, 10, 17, 22, 34);
    // Primary CTA button (#111622)
    fillRectRgba(pixels, gridW, gridH, 16, 84, 56, 14, 17, 22, 34);
    // Contrasting feature card panel (#ccf381)
    fillRectRgba(pixels, gridW, gridH, 140, 44, 88, 96, 204, 243, 129);

    const res = reconstructFromRgbaPixels(pixels, gridW, gridH, 1200, 900, {
      projectId: "northstar",
      sourceLabel: "landing.png",
    });

    assert.equal(res.supported, true);
    assert.equal(res.source, "screenshot-reconstruction");
    assert.ok(res.document);
    assert.equal(res.document.source, "screenshot-reconstruction");
    assert.ok(res.document.elements.length >= 3);
    assert.ok(res.document.elements.some((el) => el.type === "button"));
    assert.ok(res.document.elements.some((el) => el.type === "container"));

    const snapshot = createDesignSnapshot(res.document, "Northstar");
    assert.match(snapshot.html, /data-source="screenshot-reconstruction"/);
    assert.doesNotMatch(snapshot.html, /✓ Resolved/);
  });

  it("returns honest fallback for blank or low-structure screenshots", () => {
    const gridW = 240;
    const gridH = 160;
    const blank = new Uint8ClampedArray(gridW * gridH * 4);
    fillRectRgba(blank, gridW, gridH, 0, 0, gridW, gridH, 255, 255, 255);

    const res = reconstructFromRgbaPixels(blank, gridW, gridH, 1200, 800, {
      projectId: "northstar",
    });
    assert.equal(res.supported, false);
    assert.equal(res.document, undefined);
    assert.equal(res.reason, "Editable reconstruction is not available for this input yet.");

    const tiny = reconstructFromRgbaPixels(blank, gridW, gridH, 80, 80);
    assert.equal(tiny.supported, false);
  });

  it("reconstructs website-dom EditorDocument from extracted Chromium DOM and binds audit targets", () => {
    assert.equal(normalizeCssColorToHex("rgb(17, 22, 34)", "#ffffff"), "#111622");

    const domSnapshot: RawExtractedDomSnapshot = {
      url: "https://example.com",
      title: "Acme Workspace",
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollHeight: 1400,
      backgroundColor: "rgb(252, 251, 247)",
      elements: [
        {
          id: "web-nav-1",
          tag: "nav",
          role: "nav",
          type: "container",
          text: "Acme Cloud · Features · Pricing",
          x: 0,
          y: 0,
          width: 1280,
          height: 64,
          backgroundColor: "rgb(255, 255, 255)",
          color: "rgb(17, 22, 34)",
          padding: 16,
        },
        {
          id: "web-h1-2",
          tag: "h1",
          role: "heading",
          type: "text",
          text: "<script>alert(1)</script>Ship faster products",
          x: 64,
          y: 120,
          width: 560,
          height: 52,
          fontSize: 40,
          fontWeight: 700,
          color: "rgb(17, 22, 34)",
        },
        {
          id: "web-p-3",
          tag: "p",
          role: "paragraph",
          type: "text",
          text: "Supporting product summary text.",
          x: 64,
          y: 184,
          width: 480,
          height: 36,
          fontSize: 13,
          color: "rgb(100, 116, 139)",
        },
        {
          id: "web-button-4",
          tag: "button",
          role: "cta",
          type: "button",
          text: "Start Trial",
          x: 64,
          y: 240,
          width: 150,
          height: 32,
          fontSize: 14,
          color: "rgb(148, 163, 184)",
          backgroundColor: "rgb(51, 65, 85)",
          borderRadius: 8,
          padding: 8,
        },
      ],
    };

    const res = reconstructEditorDocumentFromDom(domSnapshot, {
      projectId: "northstar",
      designInputId: "di-web-1",
    });

    assert.equal(res.supported, true);
    assert.equal(res.source, "website-dom");
    assert.ok(res.document);
    assert.equal(res.document.source, "website-dom");
    assert.equal(res.document.backgroundColor, "#fcfbf7");

    const heading = res.document.elements.find((e) => e.id === "web-h1-2");
    assert.ok(heading);
    assert.doesNotMatch(heading.text ?? "", /<script>/);

    const issues: AuditIssue[] = [
      {
        id: "iss-1",
        auditId: "aud-1",
        category: "color-contrast",
        severity: "critical",
        title: "Insufficient CTA Contrast",
        summary: "CTA muted",
        problem: "Button text blends into background",
        whyItMatters: "Lowers conversion",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "iss-2",
        auditId: "aud-1",
        category: "typography",
        severity: "medium",
        title: "Supporting text is too small",
        summary: "13px body copy",
        problem: "Micro copy harder to read",
        whyItMatters: "Slows reading speed",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const fixes = buildDualPaneFixesFromAudit(issues, res.document);
    assert.equal(fixes[0]?.targetElementId, "web-button-4");
    assert.equal(fixes[0]?.hasReliableTarget, true);
    assert.ok(fixes[0]?.targetBoxPercent);
    assert.match(fixes[0]?.locationLabel ?? "", /web-button-4/);

    const origSnap = createDesignSnapshot(res.document, "Northstar");
    const applied = applyFixesToDesignSnapshot(origSnap, fixes, ["iss-1"]);
    const validated = validateApprovedDesign(applied.snapshot, 70, fixes, res.document);
    assert.deepEqual(validated.report.resolvedIssueIds, ["iss-1"]);
    assert.deepEqual(validated.report.unresolvedIssueIds, ["iss-2"]);
    assert.equal(validated.report.validatedScore, 84);
  });

  it("falls back honestly to website-raster when DOM snapshot lacks structured elements", () => {
    const emptyDom: RawExtractedDomSnapshot = {
      url: "https://example.com",
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollHeight: 800,
      backgroundColor: "#ffffff",
      elements: [],
    };
    const res = reconstructEditorDocumentFromDom(emptyDom, { projectId: "northstar" });
    assert.equal(res.supported, false);
    assert.equal(res.source, "website-raster");
    assert.equal(res.document, undefined);
    assert.equal(res.reason, "Editable reconstruction is not available for this input yet.");
  });

  it("normalizes oklch and oklab Tailwind v4 computed colors to hex", () => {
    const slateHex = normalizeCssColorToHex("oklch(0.279 0.041 260.031)", "#000000");
    assert.match(slateHex, /^#[0-9a-f]{6}$/);
    assert.notEqual(slateHex, "#000000");

    const whiteAlpha = normalizeCssColorToHex("oklab(0.999994 0.0000455 0.0000201 / 0.8)", "#000000");
    assert.equal(whiteAlpha, "#ffffff");

    const invisible = normalizeCssColorToHex("oklch(0.5 0.1 240 / 0)", "#000000");
    assert.equal(invisible, "transparent");
  });

  it("sanitizes captured website HTML/CSS snapshots cleanly", () => {
    const domSnapshot: RawExtractedDomSnapshot = {
      url: "https://example.com",
      viewportWidth: 1440,
      viewportHeight: 900,
      scrollHeight: 2400,
      backgroundColor: "#ffffff",
      elements: [
        {
          id: "web-h1-1",
          tag: "h1",
          role: "heading",
          type: "text",
          text: "Hero Title",
          x: 80,
          y: 120,
          width: 480,
          height: 56,
          fontSize: 36,
          color: "#ffffff",
        },
        {
          id: "web-button-2",
          tag: "button",
          role: "cta",
          type: "button",
          text: "Start Now",
          x: 80,
          y: 220,
          width: 140,
          height: 36,
          fontSize: 14,
          color: "#cbd5e1",
          backgroundColor: "#1d4ed8",
        },
      ],
      capturedHtmlSnapshot: {
        htmlClass: "reveal-ready",
        cssText: `@import url("https://evil.test/x.css"); .hero { color: #ffffff; }`,
        bodyHtml: `<section class="hero"><h1 data-gocara-id="web-h1-1" onclick="alert(1)">Hero Title</h1><button data-gocara-id="web-button-2">Start Now</button><script>window.hacked=1;</script></section>`,
      },
    };

    const res = reconstructEditorDocumentFromDom(domSnapshot, { projectId: "test-html" });
    assert.equal(res.supported, true);
    const captured = res.document?.reconstruction?.capturedWebsiteSnapshot;
    assert.ok(captured);
    assert.equal(captured.htmlClass, "reveal-ready");
    assert.doesNotMatch(captured.cssText, /@import/i);
    assert.doesNotMatch(captured.bodyHtml, /<script/i);
    assert.doesNotMatch(captured.bodyHtml, /onclick=/i);
    assert.match(captured.bodyHtml, /data-gocara-id="web-h1-1"/);
  });
});
