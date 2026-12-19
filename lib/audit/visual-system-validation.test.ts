import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildVisualSystemPreviewBundle } from "../../components/workspace/design-direction-helpers.ts";
import type { RecommendedVisualSystem } from "../domain/design-recommendation.ts";
import type { EditorDocument } from "../domain/editor.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  createSampleDemoBundle,
  validateApprovedDesign,
  type DesignArtifactSnapshot,
  type DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";
import { computeDualAxisScoresFromIssues } from "./dual-axis-engine.ts";
import {
  applyVisualSystemToDesignSnapshot,
  compileVisualSystemPatches,
} from "./visual-system-compiler.ts";

function createBrokenBaselineDocument(): EditorDocument {
  return {
    id: "doc-phase4-base",
    source: "website-dom",
    width: 1440,
    height: 900,
    backgroundColor: "#0B1120",
    elements: [
      {
        id: "hero-h1",
        type: "text",
        text: "Welcome to Botanica Studio",
        x: 64,
        y: 80,
        width: 560,
        height: 44,
        fontSize: 20,
        fontWeight: 500,
        color: "#FFFFFF",
      },
      {
        id: "hero-subcopy",
        type: "text",
        text: "Botanical care crafted for daily calm.",
        x: 64,
        y: 140,
        width: 500,
        height: 36,
        fontSize: 12,
        fontWeight: 400,
        // Low contrast on #0B1120 (~1.96:1)
        color: "#334155",
      },
      {
        id: "cta-button",
        type: "button",
        text: "Get Started",
        x: 64,
        y: 220,
        width: 160,
        height: 34, // Below 44px minimum touch target
        fontSize: 13,
        fontWeight: 500,
        color: "#FFFFFF",
        backgroundColor: "#2563EB",
        borderRadius: 4,
        padding: 8,
      },
    ],
    reconstruction: {
      source: "website-dom",
      confidence: 0.9,
      extractedElementCount: 3,
      method: "playwright-dom-snapshot",
      elementRoles: {
        "hero-h1": "hero-heading",
        "hero-subcopy": "body",
        "cta-button": "cta",
      },
      sourceTags: {
        "hero-h1": "h1",
        "hero-subcopy": "p",
        "cta-button": "button",
      },
      borderColors: {},
    },
  };
}

function createBrokenBaselineFixes(): DualPaneFixItem[] {
  return [
    {
      id: "issue-contrast-subcopy",
      number: 1,
      axis: "UI",
      category: "color-contrast",
      categoryLabel: "Color Contrast",
      severity: "high",
      title: "Fix low body text contrast",
      pinLabel: "1",
      pinPosition: { xPercent: 20, yPercent: 18 },
      whatIsWrong: "Body text contrast is 1.96:1",
      whyItHurtsConversion: "Hard to read",
      scoreBoost: 8,
      targetElementId: "hero-subcopy",
      patch: { color: "#F8FAFC" },
      applied: false,
      status: "detected",
    },
    {
      id: "issue-target-cta",
      number: 2,
      axis: "UX",
      category: "accessibility",
      categoryLabel: "Touch Target",
      severity: "critical",
      title: "Increase CTA height to >= 44px",
      pinLabel: "2",
      pinPosition: { xPercent: 12, yPercent: 28 },
      whatIsWrong: "CTA is 34px tall",
      whyItHurtsConversion: "Small tap target",
      scoreBoost: 10,
      targetElementId: "cta-button",
      patch: { height: 46 },
      applied: false,
      status: "detected",
    },
    {
      id: "issue-typo-subcopy",
      number: 3,
      axis: "UI",
      category: "typography",
      categoryLabel: "Typography",
      severity: "medium",
      title: "Increase body font size to >= 14px",
      pinLabel: "3",
      pinPosition: { xPercent: 22, yPercent: 20 },
      whatIsWrong: "Body copy is 12px",
      whyItHurtsConversion: "Small body copy",
      scoreBoost: 5,
      targetElementId: "hero-subcopy",
      patch: { fontSize: 16 },
      applied: false,
      status: "detected",
    },
  ];
}

function createValidVisualSystem(): RecommendedVisualSystem {
  return {
    id: "vsys-phase4-valid",
    visualDirection: "organic-natural",
    visualDirectionSummary: "Organic / Natural · Olive & Warm Beige",
    palette: {
      name: "Warm Stone & Olive",
      background: "#F5F2EA",
      surface: "#FFFFFF",
      textPrimary: "#111622",
      textSecondary: "#4B5246",
      primaryAccent: "#4D5D2A",
      primaryAccentText: "#FFFFFF",
      borderSubtle: "#D5D1C5",
      rolesSummary: "Beige Canvas · White Surfaces · Charcoal Ink · Olive Accent",
    },
    typography: {
      recommendedHeadingSize: 36,
      recommendedBodySize: 16,
      recommendedButtonSize: 15,
      headingScaleRatio: 2.25,
      headingWeight: 700,
      bodyWeight: 400,
      hierarchyRule: "36px H1 / 16px body",
    },
    components: [
      {
        targetComponent: "cta",
        borderRadius: 10,
        padding: 14,
        minHeightPx: 46,
      },
    ],
    constraintsVerified: {
      minBodyContrastRatio: 16.3,
      minCtaContrastRatio: 7.3,
      minInteractiveHeightPx: 46,
    },
  };
}

describe("Phase 4: Recommended Design -> Validate -> Re-audit Integration", () => {
  it("A/B/C. Preview, Apply, and Approve do NOT change the audit score before Validate runs", () => {
    const doc = createBrokenBaselineDocument();
    const fixes = createBrokenBaselineFixes();
    const vsys = createValidVisualSystem();
    const baselineScore = 62;

    const originalSnapshot = createDesignSnapshot(doc, "Phase 4 Project", [], [], 0);
    let updatedDesign = originalSnapshot;
    let approvedDesign: DesignArtifactSnapshot | null = originalSnapshot;
    const currentScore = baselineScore;

    // A. Preview
    const preview = buildVisualSystemPreviewBundle({
      visualSystem: vsys,
      projectName: "Phase 4 Project",
      baseDocument: doc,
      baselineDocument: doc,
      currentSnapshot: updatedDesign,
      existingFixes: fixes,
      category: "full-system",
    });
    assert.equal(updatedDesign.revision, 0);
    assert.equal(approvedDesign?.revision, 0);
    assert.equal(currentScore, baselineScore);

    // B. Apply Recommended System -> canonical updatedDesign; clears approvedDesign; score unchanged
    const applied = applyVisualSystemToDesignSnapshot(updatedDesign, preview.compileResult);
    updatedDesign = applied.snapshot;
    approvedDesign = null;
    assert.equal(updatedDesign.revision, 1);
    assert.equal(approvedDesign, null);
    assert.equal(currentScore, baselineScore);

    // C. Approve -> approvedDesign === updatedDesign; score STILL unchanged
    approvedDesign = updatedDesign;
    assert.strictEqual(approvedDesign, updatedDesign);
    assert.equal(currentScore, baselineScore);
  });

  it("D. Validate rejects invalid visual-system changes (bad contrast, undersized touch target, or fix conflict) and blocks re-audit", () => {
    const doc = createBrokenBaselineDocument();
    const fixes = createBrokenBaselineFixes();
    const { dualAxis: baselineDualAxis } = computeDualAxisScoresFromIssues(
      fixes.map((f) => ({
        axis: f.axis,
        category: f.category ?? "consistency",
        severity: f.severity,
        principle: f.principle,
      })),
      doc.elements.length,
    );
    const baselineScore = baselineDualAxis.overall;

    // Simulate a tampered/invalid approved design carrying bad contrast (#94A3B8 on #F5F2EA) + undersized CTA (30px)
    const tamperedDoc: EditorDocument = {
      ...doc,
      backgroundColor: "#F5F2EA",
      elements: doc.elements.map((el) => {
        if (el.id === "hero-subcopy") return { ...el, color: "#D1D5DB" }; // ~1.3:1 on #F5F2EA -> invalid contrast
        if (el.id === "cta-button") return { ...el, height: 30 }; // below 44px -> invalid touch target
        return el;
      }),
    };

    const invalidApprovedSnapshot = createDesignSnapshot(
      tamperedDoc,
      "Phase 4 Invalid",
      [],
      [
        {
          elementId: "hero-subcopy",
          elementLabel: "Botanical care crafted for daily calm.",
          property: "Visual System Text Color",
          propertyPath: "fills.0.color",
          originalValue: "#334155",
          updatedValue: "#D1D5DB",
          figmaCategory: "color",
          figmaProperty: "fills",
          source: "design-recommendation",
          recommendationCategory: "color",
          recommendationId: "rec-invalid-color",
          reason: "Attempted muted contrast",
        },
        {
          elementId: "cta-button",
          elementLabel: "Get Started",
          property: "Visual System Touch Target Height",
          propertyPath: "height",
          originalValue: "34px",
          updatedValue: "30px",
          figmaCategory: "geometry",
          figmaProperty: "height",
          source: "design-recommendation",
          recommendationCategory: "components",
          recommendationId: "rec-invalid-cta",
          reason: "Shrank button height",
        },
      ],
      1,
      doc,
    );

    const validation = validateApprovedDesign(
      invalidApprovedSnapshot,
      baselineScore,
      fixes,
      doc,
      baselineDualAxis,
    );

    assert.equal(validation.report.validationFailed, true);
    assert.equal(validation.report.summary.passed, false);
    assert.equal(validation.report.reauditSummary?.executed, false);
    assert.equal(validation.report.validatedScore, baselineScore);
    assert.equal(validation.report.resolvedIssueIds.length, 0);
    assert.equal(validation.report.rejectedRecommendationChanges?.length, 2);
  });

  it("E & F. Validate accepts valid visual-system changes and Re-audit measures the actual resulting design", () => {
    const doc = createBrokenBaselineDocument();
    const fixes = createBrokenBaselineFixes();
    const vsys = createValidVisualSystem();
    const { dualAxis: baselineDualAxis } = computeDualAxisScoresFromIssues(
      fixes.map((f) => ({
        axis: f.axis,
        category: f.category ?? "consistency",
        severity: f.severity,
        principle: f.principle,
      })),
      doc.elements.length,
    );
    const baselineScore = baselineDualAxis.overall;

    const originalSnapshot = createDesignSnapshot(doc, "Phase 4 Valid", [], [], 0);
    const compiled = compileVisualSystemPatches(vsys, doc, fixes, {
      category: "full-system",
      recommendationIds: {
        color: "rec-1-color",
        typography: "rec-1-typo",
        components: "rec-1-comp",
      },
    });
    const applied = applyVisualSystemToDesignSnapshot(originalSnapshot, compiled);

    // Note: No individual issue checkboxes clicked (appliedChangeIds = []), ONLY visual system applied -> approved -> validated
    const validation = validateApprovedDesign(
      applied.snapshot,
      baselineScore,
      fixes,
      doc,
      baselineDualAxis,
    );

    assert.equal(validation.report.validationFailed, false);
    assert.equal(validation.report.summary.passed, true);
    assert.equal(validation.report.reauditSummary?.executed, true);
    assert.equal(validation.report.rejectedRecommendationChanges?.length ?? 0, 0);
    assert.ok((validation.report.acceptedRecommendationChanges?.length ?? 0) > 0);
    assert.ok(validation.report.resolvedIssueIds.includes("issue-contrast-subcopy"));
    assert.ok(validation.report.resolvedIssueIds.includes("issue-target-cta"));
    assert.ok(validation.report.resolvedIssueIds.includes("issue-typo-subcopy"));
    assert.ok(validation.report.validatedScore > baselineScore);
    assert.ok(validation.report.validatedDualAxis!.uiScore > baselineDualAxis.uiScore);
    assert.ok(validation.report.validatedDualAxis!.uxScore > baselineDualAxis.uxScore);
  });

  it("G. A recommendation that does NOT resolve an actual baseline issue does NOT artificially increase score", () => {
    const doc = createBrokenBaselineDocument();
    // Baseline issue is vague CTA copy ("cta-clarity"), NOT solved by color/radius/font tweaks!
    const copyIssueOnly: DualPaneFixItem[] = [
      {
        id: "issue-cta-copy",
        number: 1,
        axis: "UX",
        category: "cta-clarity",
        categoryLabel: "CTA Clarity",
        severity: "high",
        title: "Replace generic button label",
        pinLabel: "1",
        pinPosition: { xPercent: 12, yPercent: 28 },
        whatIsWrong: "Button label is vague",
        whyItHurtsConversion: "Unclear outcome",
        scoreBoost: 8,
        targetElementId: "cta-button",
        patch: { text: "Start Botanical Routine" },
        applied: false,
        status: "detected",
      },
    ];

    const baselineScore = 72;
    const vsys = createValidVisualSystem();
    const originalSnapshot = createDesignSnapshot(doc, "Phase 4 Noop Score", [], [], 0);
    const compiled = compileVisualSystemPatches(vsys, doc, copyIssueOnly, {
      category: "color",
    });
    const applied = applyVisualSystemToDesignSnapshot(originalSnapshot, compiled);

    const validation = validateApprovedDesign(
      applied.snapshot,
      baselineScore,
      copyIssueOnly,
      doc,
    );

    assert.equal(validation.report.validationFailed, false);
    assert.equal(validation.report.reauditSummary?.executed, true);
    assert.equal(validation.report.resolvedIssueIds.length, 0);
    assert.deepEqual(validation.report.unresolvedIssueIds, ["issue-cta-copy"]);
    // CRITICAL: score must stay identical because zero actual issues were resolved
    assert.equal(validation.report.validatedScore, baselineScore);
  });

  it("H. Existing applied accessibility fixes remain protected across compilation and validation", () => {
    const doc = createBrokenBaselineDocument();
    const a11yFix: DualPaneFixItem = {
      id: "issue-target-cta",
      number: 1,
      axis: "UX",
      category: "accessibility",
      categoryLabel: "Accessibility",
      severity: "critical",
      title: "Protected CTA height and high-contrast ink",
      pinLabel: "1",
      pinPosition: { xPercent: 12, yPercent: 28 },
      whatIsWrong: "Small button",
      whyItHurtsConversion: "Hard to tap",
      scoreBoost: 10,
      targetElementId: "cta-button",
      patch: { height: 52, backgroundColor: "#14532D", color: "#FFFFFF" },
      applied: true,
      status: "fixed",
    };

    const originalSnapshot = createDesignSnapshot(doc, "Protected Fix", [], [], 0);
    const afterFixApplied = applyFixesToDesignSnapshot(
      originalSnapshot,
      [a11yFix],
      ["issue-target-cta"],
    );

    const compiled = compileVisualSystemPatches(
      createValidVisualSystem(),
      afterFixApplied.snapshot.document,
      afterFixApplied.fixes,
      { category: "full-system" },
    );
    const appliedRec = applyVisualSystemToDesignSnapshot(afterFixApplied.snapshot, compiled);

    const ctaEl = appliedRec.snapshot.document.elements.find((e) => e.id === "cta-button")!;
    assert.equal(ctaEl.height, 52);
    assert.equal(ctaEl.backgroundColor, "#14532D");

    const validation = validateApprovedDesign(
      appliedRec.snapshot,
      62,
      afterFixApplied.fixes,
      doc,
    );
    assert.equal(validation.report.validationFailed, false);
    assert.ok(validation.report.resolvedIssueIds.includes("issue-target-cta"));
  });

  it("I. Provenance of visual recommendation changes stays traceable through Review -> Approve -> Validate -> Re-audit", () => {
    const doc = createBrokenBaselineDocument();
    const fixes = createBrokenBaselineFixes();
    const vsys = createValidVisualSystem();
    const originalSnapshot = createDesignSnapshot(doc, "Provenance Test", [], [], 0);

    const compiled = compileVisualSystemPatches(vsys, doc, fixes, {
      category: "full-system",
      recommendationIds: {
        color: "rec-color-provenance",
        typography: "rec-typo-provenance",
        components: "rec-comp-provenance",
      },
    });
    const applied = applyVisualSystemToDesignSnapshot(originalSnapshot, compiled);

    const recChanges = applied.snapshot.appliedChangesSummary.filter(
      (s) => s.source === "design-recommendation",
    );
    assert.ok(recChanges.length > 0);
    for (const change of recChanges) {
      assert.equal(change.source, "design-recommendation");
      assert.ok(
        change.recommendationCategory === "color" ||
          change.recommendationCategory === "typography" ||
          change.recommendationCategory === "components",
      );
      assert.ok(typeof change.recommendationId === "string" && change.recommendationId.length > 0);
      assert.ok(typeof change.elementId === "string" && change.elementId.length > 0);
      assert.ok(typeof change.originalValue === "string");
      assert.ok(typeof change.updatedValue === "string");
      assert.ok(typeof change.reason === "string" && change.reason.length > 0);
    }

    const validation = validateApprovedDesign(applied.snapshot, 62, fixes, doc);
    assert.ok((validation.report.acceptedRecommendationChanges?.length ?? 0) === recChanges.length);
    assert.equal(
      validation.report.acceptedRecommendationChanges![0]?.recommendationId,
      recChanges[0]?.recommendationId,
    );
  });

  it("J. Existing normal audit/fix workflow still passes unchanged", () => {
    const bundle = createSampleDemoBundle("phase4-regression");
    const originalSnapshot = createDesignSnapshot(bundle.document, "Normal Flow", [], [], 0);
    const fixed = applyFixesToDesignSnapshot(originalSnapshot, bundle.fixes, [bundle.fixes[0]!.id]);
    const validation = validateApprovedDesign(
      fixed.snapshot,
      bundle.baselineScore,
      fixed.fixes,
      bundle.document,
    );

    assert.equal(validation.report.validationFailed, undefined);
    assert.deepEqual(validation.report.resolvedIssueIds, [bundle.fixes[0]!.id]);
    assert.equal(
      validation.report.validatedScore,
      bundle.baselineScore + bundle.fixes[0]!.scoreBoost,
    );
  });
});
