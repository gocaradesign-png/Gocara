import { test } from "node:test";
import assert from "node:assert/strict";
import { simulateAttentionHeatmap } from "./attention-simulation.ts";
import type { EditorDocument } from "../domain/editor.ts";

test("simulateAttentionHeatmap detects CTA button and headline prominence accurately", () => {
  const doc: EditorDocument = {
    id: "doc-sample",
    width: 1280,
    height: 800,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "hero-title",
        type: "text",
        text: "Design Faster with Gocara",
        x: 40,
        y: 40,
        width: 600,
        height: 60,
        fontSize: 32,
        fontWeight: 700,
        color: "#111827",
      },
      {
        id: "hero-cta",
        type: "button",
        text: "Get Started Free",
        x: 40,
        y: 120,
        width: 180,
        height: 48,
        fontSize: 16,
        fontWeight: 600,
        color: "#ffffff",
        backgroundColor: "#236249",
        borderRadius: 8,
      },
      {
        id: "body-desc",
        type: "text",
        text: "AI-driven UX auditing and design improvements.",
        x: 40,
        y: 190,
        width: 400,
        height: 24,
        fontSize: 14,
        fontWeight: 400,
        color: "#6b7280",
      },
      {
        id: "footer-box",
        type: "container",
        x: 40,
        y: 600,
        width: 800,
        height: 100,
        backgroundColor: "#f9fafb",
      },
    ],
  };

  const result = simulateAttentionHeatmap(doc);

  assert.equal(result.documentId, "doc-sample");
  assert.equal(result.canvasWidth, 1280);
  assert.equal(result.canvasHeight, 800);
  assert.equal(result.totalElements, 4);

  // Top focal elements should be the Hero CTA or Hero Title
  const titleZone = result.zones.find((z) => z.elementId === "hero-title");
  const ctaZone = result.zones.find((z) => z.elementId === "hero-cta");
  const bodyZone = result.zones.find((z) => z.elementId === "body-desc");
  const footerZone = result.zones.find((z) => z.elementId === "footer-box");

  assert.ok(titleZone);
  assert.ok(ctaZone);
  assert.ok(bodyZone);
  assert.ok(footerZone);

  // Both CTA and Headline should have high or critical attention scores
  assert.ok(ctaZone.score >= 0.7, `CTA score should be high, was ${ctaZone.score}`);
  assert.ok(titleZone.score >= 0.65, `Title score should be high, was ${titleZone.score}`);

  // Body and Footer should have lower scores than CTA
  assert.ok(ctaZone.score > bodyZone.score);
  assert.ok(ctaZone.score > footerZone.score);

  // Focus rank 1 should be either CTA or Title
  assert.ok(result.zones[0].focusRank === 1);
  assert.ok(result.zones[0].elementId === "hero-cta" || result.zones[0].elementId === "hero-title");

  // Summary check
  assert.ok(result.summary.highFocusZonesCount >= 1);
  assert.ok(result.summary.overallClarityScore >= 70);
  assert.ok(result.summary.scanpathFlow.includes("CTA") || result.summary.scanpathFlow.includes("Headline"));
});

test("simulateAttentionHeatmap calculates coordinates and gradients properly", () => {
  const doc: EditorDocument = {
    id: "doc-simple",
    width: 800,
    height: 600,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "btn-login",
        type: "button",
        text: "Log in",
        x: 100,
        y: 200,
        width: 120,
        height: 40,
        backgroundColor: "#2563eb",
      },
    ],
  };

  const result = simulateAttentionHeatmap(doc);
  assert.equal(result.zones.length, 1);
  const zone = result.zones[0];
  assert.equal(zone.center.x, 160); // 100 + 120/2
  assert.equal(zone.center.y, 220); // 200 + 40/2
  assert.ok(zone.glowGradient.includes("radial-gradient"));
  assert.ok(zone.explanation.includes("CTA button"));
});
