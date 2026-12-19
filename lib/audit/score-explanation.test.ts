import test from "node:test";
import assert from "node:assert/strict";
import type { AuditIssue, DualAxisScoreSummary } from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  validateApprovedDesign,
  type DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";
import { applyManualIssueFixToSnapshot } from "../workspace/per-issue-fix-helpers.ts";
import { applyAiRedesignChangesToSnapshot } from "../ai/ai-visual-redesign-planner.ts";
import { buildScoreExplanation, parseAndValidateReauditPayload } from "./score-explanation.ts";
import { computeDualAxisScoresFromIssues } from "./dual-axis-engine.ts";

function createSampleDocument(): EditorDocument {
  return {
    id: "audit-baseline-p8",
    source: "website-dom",
    width: 1200,
    height: 800,
    backgroundColor: "#FFFFFF",
    elements: [
      {
        id: "hero-heading",
        type: "text",
        text: "Build accessible UI faster",
        x: 40,
        y: 40,
        width: 520,
        height: 44,
        color: "#A8B0BC",
        backgroundColor: "#FFFFFF",
        fontSize: 28,
        fontWeight: 700,
      },
      {
        id: "primary-cta",
        type: "button",
        text: "Start Audit",
        x: 40,
        y: 120,
        width: 160,
        height: 32,
        color: "#FFFFFF",
        backgroundColor: "#111622",
        fontSize: 14,
        fontWeight: 600,
        padding: 8,
        borderRadius: 8,
      },
      {
        id: "body-copy",
        type: "text",
        text: "Review verified design evidence before shipping.",
        x: 40,
        y: 190,
        width: 500,
        height: 24,
        color: "#334155",
        backgroundColor: "#FFFFFF",
        fontSize: 11,
        fontWeight: 400,
      },
    ],
  };
}

function createSampleFixes(): DualPaneFixItem[] {
  return [
    {
      id: "fix-contrast",
      number: 1,
      pinLabel: "1",
      pinPosition: { xPercent: 10, yPercent: 10 },
      title: "Low contrast heading text",
      axis: "UX",
      principle: "Accessibility / Contrast",
      category: "color-contrast",
      categoryLabel: "Color & Contrast",
      severity: "critical",
      targetElementId: "hero-heading",
      affectedElementName: "Hero Heading",
      whatIsWrong: "Heading contrast against #FFFFFF is below 4.5:1.",
      whyItHurtsConversion: "Visitors miss key value proposition.",
      recommendation: "Darken text color to #111622.",
      scoreBoost: 12,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { color: "#111622" },
      changes: [
        { property: "color", label: "Text Color", from: "#A8B0BC", to: "#111622", reason: "Meet WCAG AA contrast" },
      ],
      structuredChange: {
        elementId: "hero-heading",
        elementLabel: "Hero Heading",
        property: "Text Color",
        propertyPath: "fills.0.color",
        originalValue: "#A8B0BC",
        updatedValue: "#111622",
        figmaCategory: "color",
        figmaProperty: "color",
      },
    },
    {
      id: "fix-touch",
      number: 2,
      pinLabel: "2",
      pinPosition: { xPercent: 10, yPercent: 25 },
      title: "CTA button height below 44px",
      axis: "UX",
      principle: "Interaction Targets",
      category: "accessibility",
      categoryLabel: "Accessibility",
      severity: "high",
      targetElementId: "primary-cta",
      affectedElementName: "Start Audit",
      whatIsWrong: "Button height is 32px (< 44px).",
      whyItHurtsConversion: "Small tap targets cause mis-taps.",
      recommendation: "Increase height to >= 44px.",
      scoreBoost: 10,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { height: 46 },
      changes: [
        { property: "height", label: "Height", from: "32px", to: "46px", reason: "Meet 44px target minimum" },
      ],
      structuredChange: {
        elementId: "primary-cta",
        elementLabel: "Start Audit",
        property: "Height",
        propertyPath: "height",
        originalValue: "32px",
        updatedValue: "46px",
        figmaCategory: "geometry",
        figmaProperty: "height",
      },
    },
    {
      id: "fix-typo",
      number: 3,
      pinLabel: "3",
      pinPosition: { xPercent: 10, yPercent: 40 },
      title: "Small body copy font size",
      axis: "UI",
      principle: "Typography",
      category: "typography",
      categoryLabel: "Typography",
      severity: "medium",
      targetElementId: "body-copy",
      affectedElementName: "Body Copy",
      whatIsWrong: "Body copy font size is 11px.",
      whyItHurtsConversion: "Small text impairs scannability.",
      recommendation: "Increase font size to >= 14px.",
      scoreBoost: 6,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { fontSize: 15 },
      changes: [
        { property: "fontSize", label: "Font Size", from: "11px", to: "15px", reason: "Improve readability" },
      ],
      structuredChange: {
        elementId: "body-copy",
        elementLabel: "Body Copy",
        property: "Font Size",
        propertyPath: "fontSize",
        originalValue: "11px",
        updatedValue: "15px",
        figmaCategory: "typography",
        figmaProperty: "fontSize",
      },
    },
  ];
}

function computeBaselineDualAxisForFixes(fixes: DualPaneFixItem[], count: number): DualAxisScoreSummary {
  return computeDualAxisScoresFromIssues(
    fixes.map((f) => ({
      axis: f.axis,
      category: f.category ?? "consistency",
      severity: f.severity,
      principle: f.principle,
    })),
    count,
  ).dualAxis;
}

test("1-9 & 12: calculates overall, UI, UX, category deltas, severity transitions, and AI/Manual provenance on objective resolution", () => {
  const doc = createSampleDocument();
  const initialFixes = createSampleFixes();
  const baselineDualAxis = computeBaselineDualAxisForFixes(initialFixes, doc.elements.length);
  const baselineScore = baselineDualAxis.overall;
  const baselineSnapshot = createDesignSnapshot(doc, "Phase 8 Explanation");

  // Stage AI fix for Issue #1 (critical color-contrast)
  const afterAi = applyFixesToDesignSnapshot(baselineSnapshot, initialFixes, ["fix-contrast"]);
  assert.equal(afterAi.changedCount, 1);

  // Stage Manual fix for Issue #3 (medium typography)
  const afterManual = applyManualIssueFixToSnapshot({
    currentSnapshot: afterAi.snapshot,
    fixes: afterAi.fixes,
    issueId: "fix-typo",
    elementId: "body-copy",
    patch: { fontSize: 16 },
    reason: "Manually raised body text to 16px for readability",
  });
  assert.equal(afterManual.accepted, true);

  // Before Validate: baseline score is unchanged (no inflation!)
  assert.equal(baselineScore, baselineDualAxis.overall);

  // Execute Validate & Re-audit on approved snapshot (Issue #2 remains untouched)
  const validation = validateApprovedDesign(
    afterManual.snapshot,
    baselineScore,
    afterManual.fixes,
    doc,
    baselineDualAxis,
  );

  const explanation = validation.report.scoreExplanation;
  assert.ok(explanation, "scoreExplanation must be attached to validated DesignValidationReport");
  assert.equal(explanation.validationStatus, "improved");

  // 1-3: Score, UI, UX deltas computed dynamically
  assert.equal(explanation.beforeOverallScore, baselineScore);
  assert.equal(explanation.afterOverallScore, validation.report.validatedScore);
  assert.equal(explanation.overallDelta, validation.report.validatedScore - baselineScore);
  assert.ok(explanation.overallDelta > 0);
  assert.equal(explanation.ui.before, baselineDualAxis.uiScore);
  assert.ok(explanation.ui.delta > 0, "UI typography resolution should improve UI score");
  assert.equal(explanation.ux.before, baselineDualAxis.uxScore);
  assert.ok(explanation.ux.delta > 0, "UX contrast resolution should improve UX score");

  // 4: Category deltas
  const contrastCat = explanation.categories.find((c) => c.category === "color-contrast");
  const typoCat = explanation.categories.find((c) => c.category === "typography");
  const accCat = explanation.categories.find((c) => c.category === "accessibility");
  assert.ok(contrastCat && contrastCat.delta > 0 && contrastCat.resolvedCount === 1);
  assert.ok(typoCat && typoCat.delta > 0 && typoCat.resolvedCount === 1);
  assert.ok(accCat && accCat.delta === 0 && accCat.remainingCount === 1);

  // 5-6: Resolved vs Remaining issues
  assert.deepEqual(
    explanation.resolvedIssues.map((i) => i.issueId).sort(),
    ["fix-contrast", "fix-typo"],
  );
  assert.deepEqual(
    explanation.remainingIssues.map((i) => i.issueId),
    ["fix-touch"],
  );

  // 7: Severity transitions
  const sevLabels = explanation.severityChanges.map((s) => `${s.issueId}:${s.label}`);
  assert.ok(sevLabels.includes("fix-contrast:Critical → Resolved"));
  assert.ok(sevLabels.includes("fix-typo:Medium → Resolved"));

  // 8-9: Provenance preserved (AI Fix + Manual Fix)
  const resolvedContrast = explanation.resolvedIssues.find((i) => i.issueId === "fix-contrast");
  const resolvedTypo = explanation.resolvedIssues.find((i) => i.issueId === "fix-typo");
  assert.equal(resolvedContrast?.provenance, "ai-fix");
  assert.equal(resolvedContrast?.provenanceLabel, "AI Fix");
  assert.equal(resolvedTypo?.provenance, "manual-fix");
  assert.equal(resolvedTypo?.provenanceLabel, "Manual Fix");

  // Impact reasons & evidence populated cleanly from real data
  assert.ok(explanation.scoreImpactReasons.length >= 2);
  assert.ok(explanation.evidence.length >= 2);
});

test("preserves Whole-design AI Redesign provenance when redesign resolves a baseline issue", () => {
  const doc = createSampleDocument();
  const initialFixes = createSampleFixes();
  const baselineDualAxis = computeBaselineDualAxisForFixes(initialFixes, doc.elements.length);
  const baselineSnapshot = createDesignSnapshot(doc, "Phase 8 Redesign Provenance");

  const staged = applyAiRedesignChangesToSnapshot(
    baselineSnapshot,
    [
      {
        id: "ai-redesign-1",
        category: "accessibility",
        targetElementId: "primary-cta",
        targetElementLabel: "Start Audit",
        property: "height",
        before: 32,
        after: 46,
        reason: "Bring primary CTA up to 44px touch target requirement.",
        relatedIssueId: "fix-touch",
        confidence: 0.92,
        priorityRank: 1,
        status: "accepted",
        structuredChange: {
          elementId: "primary-cta",
          elementLabel: "Start Audit",
          property: "Height",
          propertyPath: "height",
          originalValue: "32px",
          updatedValue: "46px",
          figmaCategory: "geometry",
          figmaProperty: "height",
          source: "design-recommendation",
          originMethod: "ai-visual-redesign",
          recommendationCategory: "components",
          recommendationId: "fix-touch",
          reason: "Bring primary CTA up to 44px touch target requirement.",
        },
      },
    ],
    "Modern Minimal",
  );

  assert.equal(staged.appliedCount, 1);

  const validation = validateApprovedDesign(
    staged.snapshot,
    baselineDualAxis.overall,
    initialFixes,
    doc,
    baselineDualAxis,
  );

  const resolvedTouch = validation.report.scoreExplanation?.resolvedIssues.find(
    (i) => i.issueId === "fix-touch",
  );
  assert.ok(resolvedTouch, "Whole-design AI Redesign height change should resolve fix-touch by objective measurement");
  assert.equal(resolvedTouch.provenance, "ai-visual-redesign");
  assert.equal(resolvedTouch.provenanceLabel, "Whole-design AI Redesign");
});

test("10-11 & 14: produces 0 score change before validation, on failed validation, or when no issue actually resolves", () => {
  const doc = createSampleDocument();
  const initialFixes = createSampleFixes();
  const baselineDualAxis = computeBaselineDualAxisForFixes(initialFixes, doc.elements.length);
  const baselineScore = baselineDualAxis.overall;

  // Case A: Non-issue-resolving cosmetic tweak (alignment change on body-copy) -> re-audit executes, 0 resolved, delta = 0
  const cosmeticSnapshot = createDesignSnapshot(
    {
      ...doc,
      elements: doc.elements.map((el) => (el.id === "body-copy" ? { ...el, alignment: "center" as const } : el)),
    },
    "No Change Test",
    ["fix-typo"], // even if marked applied in IDs, fontSize did NOT improve (still 11px!)
    [],
    1,
    doc,
  );

  const unchangedValidation = validateApprovedDesign(
    cosmeticSnapshot,
    baselineScore,
    initialFixes,
    doc,
    baselineDualAxis,
  );
  assert.equal(unchangedValidation.report.validatedScore, baselineScore);
  assert.equal(unchangedValidation.report.scoreExplanation?.validationStatus, "unchanged");
  assert.equal(unchangedValidation.report.scoreExplanation?.overallDelta, 0);
  assert.equal(unchangedValidation.report.scoreExplanation?.resolvedIssues.length, 0);
  assert.equal(unchangedValidation.report.scoreExplanation?.remainingIssues.length, 3);

  // Case B: Validation failure -> score remains baseline, validationStatus = "validation-failed"
  const badRecSnapshot = createDesignSnapshot(
    {
      ...doc,
      elements: doc.elements.map((el) =>
        el.id === "primary-cta" ? { ...el, color: "#DDDDDD", backgroundColor: "#FFFFFF" } : el,
      ),
    },
    "Validation Failed Test",
    [],
    [
      {
        elementId: "primary-cta",
        elementLabel: "Start Audit",
        property: "Text Color",
        propertyPath: "fills.0.color",
        originalValue: "#FFFFFF",
        updatedValue: "#DDDDDD",
        figmaCategory: "color",
        figmaProperty: "color",
        source: "design-recommendation",
        recommendationCategory: "color",
      },
    ],
    1,
    doc,
  );

  const failedValidation = validateApprovedDesign(
    badRecSnapshot,
    baselineScore,
    initialFixes,
    doc,
    baselineDualAxis,
  );
  assert.equal(failedValidation.report.validationFailed, true);
  assert.equal(failedValidation.report.validatedScore, baselineScore);
  assert.equal(failedValidation.report.scoreExplanation?.validationStatus, "validation-failed");
  assert.equal(failedValidation.report.scoreExplanation?.overallDelta, 0);

  // Case C: Empty / zero-issue no-change re-audit
  const emptyDocSnapshot = createDesignSnapshot(doc, "Empty Reaudit");
  const emptyValidation = validateApprovedDesign(emptyDocSnapshot, 90, [], doc);
  assert.equal(emptyValidation.report.validatedScore, 90);
  assert.equal(emptyValidation.report.scoreExplanation?.validationStatus, "unchanged");
  assert.equal(emptyValidation.report.scoreExplanation?.overallDelta, 0);
});

test("6, 7 & 13: detects partial improvement, severity reduction, and objective score regression", () => {
  const doc = createSampleDocument();
  const initialFixes = createSampleFixes();

  // Subtest A: Score regression when approved change introduces new contrast + touch-target issues
  const regressedDoc: EditorDocument = {
    ...doc,
    elements: doc.elements.map((el) =>
      el.id === "primary-cta"
        ? { ...el, color: "#E2E8F0", backgroundColor: "#FFFFFF", height: 28 }
        : el.id === "body-copy"
          ? { ...el, color: "#E2E8F0" }
          : el,
    ),
  };
  const regressedSnapshot = createDesignSnapshot(regressedDoc, "Regressed", [], [], 1, doc);
  const regressedValidation = validateApprovedDesign(regressedSnapshot, 78, [], doc);

  assert.ok(regressedValidation.report.validatedScore < 78, "Regression must lower validatedScore");
  assert.equal(regressedValidation.report.scoreExplanation?.validationStatus, "regressed");
  assert.ok((regressedValidation.report.scoreExplanation?.overallDelta ?? 0) < 0);
  assert.ok(regressedValidation.report.scoreExplanation?.regressionWarning);

  // Subtest B: Severity transition & partial improvement in buildScoreExplanation
  const partialDoc: EditorDocument = {
    ...doc,
    elements: doc.elements.map((el) =>
      el.id === "primary-cta" ? { ...el, height: 38 } : el, // improved from 32 -> 38, still < 44px
    ),
  };
  const beforeIssue: AuditIssue = {
    id: "raw-touch",
    auditId: "a1",
    axis: "UX",
    category: "accessibility",
    severity: "high",
    title: "CTA button height below 44px",
    summary: "32px height",
    problem: "Too small",
    whyItMatters: "Mis-taps",
    evidence: { elementId: "primary-cta" },
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const afterIssueReduced: AuditIssue = {
    ...beforeIssue,
    id: "raw-touch-after",
    severity: "medium",
    summary: "38px height",
  };

  const partialExplanation = buildScoreExplanation({
    reAuditId: "re-partial",
    baselineScore: 70,
    afterScore: 70,
    originalDocument: doc,
    approvedDocument: partialDoc,
    fixes: [initialFixes[1]!],
    resolvedIssueIds: [],
    unresolvedIssueIds: ["fix-touch"],
    beforeAuditIssues: [beforeIssue],
    afterAuditIssues: [afterIssueReduced],
    validationPassed: true,
  });

  assert.equal(partialExplanation.partiallyImprovedIssues.length, 1);
  assert.equal(partialExplanation.partiallyImprovedIssues[0]?.issueId, "fix-touch");
  assert.equal(partialExplanation.severityChanges[0]?.label, "High → Medium");
});

test("15: gracefully handles incomplete re-audit data and validates malformed API payloads", () => {
  const incomplete = buildScoreExplanation({
    reAuditId: "re-bad",
    baselineScore: 65,
    afterScore: Number.NaN,
    fixes: [],
    resolvedIssueIds: [],
    unresolvedIssueIds: [],
    validationPassed: true,
  });
  assert.equal(incomplete.validationStatus, "incomplete-evidence");
  assert.equal(incomplete.beforeOverallScore, 65);
  assert.equal(incomplete.afterOverallScore, 65);
  assert.equal(incomplete.overallDelta, 0);

  const badPayload = parseAndValidateReauditPayload({ projectId: "", baselineScore: 150 });
  assert.equal(badPayload.ok, false);

  const nonObjectPayload = parseAndValidateReauditPayload("malformed");
  assert.equal(nonObjectPayload.ok, false);
});

test("preserves distinct AI Fix and Manual Fix provenance and evidence when two issues share the same targetElementId", () => {
  const doc = createSampleDocument();
  const baseFixes = createSampleFixes();
  // Retarget Issue #1 (contrast) and Issue #2 (touch height) onto the SAME primary-cta button
  const sharedContrastFix: DualPaneFixItem = {
    ...baseFixes[0]!,
    targetElementId: "primary-cta",
    affectedElementName: "Start Audit",
    patch: { backgroundColor: "#0F172A", color: "#FFFFFF" },
    structuredChange: {
      ...baseFixes[0]!.structuredChange!,
      elementId: "primary-cta",
      elementLabel: "Start Audit",
      originalValue: "#334155",
      updatedValue: "#0F172A",
    },
  };
  const sharedTouchFix: DualPaneFixItem = {
    ...baseFixes[1]!,
    targetElementId: "primary-cta",
  };
  const sharedFixes = [sharedContrastFix, sharedTouchFix];
  const initialSnapshot = createDesignSnapshot(doc, "Shared Element Provenance");

  // Apply AI Fix first on Issue #2 (height)
  const afterAi = applyFixesToDesignSnapshot(initialSnapshot, sharedFixes, ["fix-touch"]);
  assert.equal(afterAi.changedCount, 1);

  // Apply Manual Fix second on Issue #1 (backgroundColor) on the SAME element
  const afterManual = applyManualIssueFixToSnapshot({
    currentSnapshot: afterAi.snapshot,
    fixes: afterAi.fixes,
    issueId: "fix-contrast",
    elementId: "primary-cta",
    patch: { backgroundColor: "#0F172A" },
    reason: "Manual contrast darkening",
  });
  assert.equal(afterManual.accepted, true);

  const validation = validateApprovedDesign(afterManual.snapshot, 60, afterManual.fixes, doc);
  const explanation = validation.report.scoreExplanation;
  assert.ok(explanation);

  const resContrast = explanation.resolvedIssues.find((i) => i.issueId === "fix-contrast");
  const resTouch = explanation.resolvedIssues.find((i) => i.issueId === "fix-touch");
  assert.equal(resContrast?.provenance, "manual-fix");
  assert.equal(resContrast?.provenanceLabel, "Manual Fix");
  assert.match(resContrast?.evidenceStatement ?? "", /backgroundColor|#0F172A/i);

  assert.equal(resTouch?.provenance, "ai-fix");
  assert.equal(resTouch?.provenanceLabel, "AI Fix");
  assert.match(resTouch?.evidenceStatement ?? "", /Height|46px/i);

  assert.ok(
    explanation.scoreImpactReasons.some((r) => r.includes("1 via Manual Fix") && r.includes("1 via AI Fix")),
    `Expected mixed provenance summary, got: ${explanation.scoreImpactReasons.join(" | ")}`,
  );
});
