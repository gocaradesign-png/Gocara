import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GUIDE_STEPS } from "./guide-content.ts";

describe("Guide Content Verification", () => {
  it("should contain exactly 5 chronological steps", () => {
    assert.equal(GUIDE_STEPS.length, 5);
    const stepNumbers = GUIDE_STEPS.map((s) => s.stepNumber);
    assert.deepEqual(stepNumbers, [1, 2, 3, 4, 5]);
  });

  it("should have all expected step IDs in correct pipeline sequence", () => {
    const expectedIds = [
      "capture-ingest",
      "predictive-audit",
      "fix-refine",
      "figma-sync",
      "production-handoff",
    ];
    const actualIds = GUIDE_STEPS.map((s) => s.id);
    assert.deepEqual(actualIds, expectedIds);
  });

  it("should have complete and informative content for every step", () => {
    for (const step of GUIDE_STEPS) {
      assert.ok(step.badge.length > 0, `Step ${step.stepNumber} missing badge`);
      assert.ok(step.title.length > 0, `Step ${step.stepNumber} missing title`);
      assert.ok(step.subtitle.length > 0, `Step ${step.stepNumber} missing subtitle`);
      assert.ok(step.summary.length > 20, `Step ${step.stepNumber} summary is too short`);
      assert.ok(step.tips.length > 10, `Step ${step.stepNumber} tips is too short`);
      assert.ok(Array.isArray(step.keyPoints), `Step ${step.stepNumber} keyPoints must be array`);
      assert.ok(step.keyPoints.length >= 2, `Step ${step.stepNumber} must have at least 2 key points`);
    }
  });

  it("should reference core enterprise capabilities in guide content", () => {
    const fullText = JSON.stringify(GUIDE_STEPS);
    assert.ok(fullText.includes("SSRF Protection"), "Guide must mention SSRF protection");
    assert.ok(fullText.includes("Figma"), "Guide must mention Figma integration");
    assert.ok(fullText.includes("React TSX"), "Guide must mention React TSX generation");
    assert.ok(fullText.includes("Attention Heatmap"), "Guide must mention Attention Heatmap");
  });
});
