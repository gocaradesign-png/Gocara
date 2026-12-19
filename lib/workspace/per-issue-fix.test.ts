import test from "node:test";
import assert from "node:assert/strict";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  validateApprovedDesign,
  type DualPaneFixItem,
} from "./dual-pane-helpers.ts";
import {
  applyManualIssueFixToSnapshot,
  computeIssueSummaryCounts,
  getRelevantManualPropertiesForIssue,
  proposeSingleIssueAiFix,
} from "./per-issue-fix-helpers.ts";
import type { EditorDocument } from "../domain/editor.ts";

function buildTestDocument(): EditorDocument {
  return {
    id: "doc-phase6",
    source: "website-dom",
    width: 1200,
    height: 800,
    backgroundColor: "#FFFFFF",
    elements: [
      {
        id: "hero-heading",
        type: "text",
        text: "Welcome to Gocara",
        x: 40,
        y: 40,
        width: 520,
        height: 48,
        color: "#A8B0BC",
        backgroundColor: "#FFFFFF",
        fontSize: 13,
        fontWeight: 600,
      },
      {
        id: "cta-button",
        type: "button",
        text: "Get Started",
        x: 40,
        y: 120,
        width: 140,
        height: 32,
        color: "#FFFFFF",
        backgroundColor: "#111622",
        fontSize: 14,
        fontWeight: 600,
        padding: 10,
        borderRadius: 8,
      },
      {
        id: "body-copy",
        type: "text",
        text: "Audit UI craft and UX usability in seconds.",
        x: 40,
        y: 190,
        width: 480,
        height: 24,
        color: "#334155",
        backgroundColor: "#FFFFFF",
        fontSize: 12,
        fontWeight: 400,
      },
      {
        id: "brand-logo",
        type: "image",
        text: "Company Logo",
        x: 40,
        y: 10,
        width: 120,
        height: 28,
        color: "#111622",
        backgroundColor: "#FFFFFF",
      },
    ],
  };
}

function buildTestFixes(): DualPaneFixItem[] {
  return [
    {
      id: "fix-contrast-1",
      number: 1,
      pinLabel: "1",
      pinPosition: { xPercent: 10, yPercent: 10 },
      title: "Insufficient text contrast on hero heading",
      category: "color-contrast",
      categoryLabel: "Contrast",
      severity: "high",
      targetElementId: "hero-heading",
      affectedElementName: "Welcome to Gocara",
      whatIsWrong: "Text contrast is below 4.5:1 against white surface.",
      whyItHurtsConversion: "Low-contrast headlines reduce readability and trust.",
      recommendation: "Darken text color to at least #111622 for WCAG AA contrast.",
      scoreBoost: 5,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { color: "#111622" },
      changes: [
        {
          property: "color",
          label: "Text Color",
          from: "#A8B0BC",
          to: "#111622",
          reason: "Meet WCAG AA >= 4.5:1 contrast",
        },
      ],
      structuredChange: {
        elementId: "hero-heading",
        elementLabel: "Welcome to Gocara",
        property: "Text Color",
        propertyPath: "fills.0.color",
        originalValue: "#A8B0BC",
        updatedValue: "#111622",
        figmaCategory: "color",
        figmaProperty: "color",
      },
    },
    {
      id: "fix-touch-2",
      number: 2,
      pinLabel: "2",
      pinPosition: { xPercent: 10, yPercent: 25 },
      title: "Primary CTA button touch target too small",
      category: "accessibility",
      categoryLabel: "Touch Target",
      severity: "medium",
      targetElementId: "cta-button",
      affectedElementName: "Get Started",
      whatIsWrong: "Button height is 32px, below 44px minimum target size.",
      whyItHurtsConversion: "Small targets cause mis-taps on touch devices.",
      recommendation: "Increase button height to >= 44px.",
      scoreBoost: 4,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { height: 46 },
      changes: [
        {
          property: "height",
          label: "Button Height",
          from: "32px",
          to: "46px",
          reason: "Meet 44px touch target minimum",
        },
      ],
      structuredChange: {
        elementId: "cta-button",
        elementLabel: "Get Started",
        property: "Button Height",
        propertyPath: "height",
        originalValue: "32px",
        updatedValue: "46px",
        figmaCategory: "geometry",
        figmaProperty: "height",
      },
    },
    {
      id: "fix-typo-3",
      number: 3,
      pinLabel: "3",
      pinPosition: { xPercent: 10, yPercent: 40 },
      title: "Body copy below recommended minimum font size",
      category: "typography",
      categoryLabel: "Typography",
      severity: "low",
      targetElementId: "body-copy",
      affectedElementName: "Body Copy",
      whatIsWrong: "Body text size is 12px instead of >= 14px.",
      whyItHurtsConversion: "Small body copy slows scanning on desktop and mobile.",
      recommendation: "Increase body font size to >= 15px.",
      scoreBoost: 3,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { fontSize: 15 },
      changes: [
        {
          property: "fontSize",
          label: "Font Size",
          from: "12px",
          to: "15px",
          reason: "Improve reading comfort",
        },
      ],
      structuredChange: {
        elementId: "body-copy",
        elementLabel: "Body Copy",
        property: "Font Size",
        propertyPath: "fontSize",
        originalValue: "12px",
        updatedValue: "15px",
        figmaCategory: "typography",
        figmaProperty: "fontSize",
      },
    },
  ];
}

test("proposeSingleIssueAiFix creates non-destructive Before->After preview for single issue without mutating snapshot", () => {
  const doc = buildTestDocument();
  const snapshot = createDesignSnapshot(doc, "Phase 6 Test");
  const fixes = buildTestFixes();

  const proposal = proposeSingleIssueAiFix({
    fix: fixes[0]!,
    currentSnapshot: snapshot,
    allFixes: fixes,
  });

  assert.equal(proposal.valid, true);
  assert.equal(proposal.issueId, "fix-contrast-1");
  assert.equal(proposal.targetElementId, "hero-heading");
  assert.equal(proposal.structuredChange?.source, "ai-fix");
  assert.equal(proposal.structuredChange?.issueId, "fix-contrast-1");
  assert.ok(proposal.previewHtml.includes("#111622"));

  // Snapshot and fixes remain untouched (non-destructive preview / reject behavior)
  assert.equal(snapshot.revision, 0);
  assert.equal(snapshot.document.elements[0]?.color, "#A8B0BC");
  assert.equal(snapshot.appliedChangeIds.length, 0);
  assert.equal(fixes[0]?.applied, false);
});

test("proposeSingleIssueAiFix blocks protected brand/image elements and missing targets", () => {
  const doc = buildTestDocument();
  const snapshot = createDesignSnapshot(doc, "Phase 6 Test");
  const fixes = buildTestFixes();

  const logoFix: DualPaneFixItem = {
    ...fixes[0]!,
    id: "fix-logo",
    targetElementId: "brand-logo",
    affectedElementName: "Company Logo",
  };

  const logoProposal = proposeSingleIssueAiFix({
    fix: logoFix,
    currentSnapshot: snapshot,
    allFixes: [logoFix],
  });
  assert.equal(logoProposal.valid, false);
  assert.match(logoProposal.rejectionReason ?? "", /image|logo|protected/i);

  const missingFix: DualPaneFixItem = {
    ...fixes[0]!,
    id: "fix-missing",
    targetElementId: "does-not-exist",
  };
  const missingProposal = proposeSingleIssueAiFix({
    fix: missingFix,
    currentSnapshot: snapshot,
    allFixes: [missingFix],
  });
  assert.equal(missingProposal.valid, false);
  assert.match(missingProposal.rejectionReason ?? "", /could not be resolved/i);
});

test("proposeSingleIssueAiFix prevents AI fix overwrite conflict with manual fix on same element and property", () => {
  const doc = buildTestDocument();
  const snapshot = createDesignSnapshot(doc, "Phase 6 Test");
  const fixes = buildTestFixes();

  const manualRes = applyManualIssueFixToSnapshot({
    currentSnapshot: snapshot,
    fixes,
    issueId: "fix-contrast-1",
    elementId: "hero-heading",
    patch: { color: "#1E293B" },
    reason: "Manual contrast adjustment",
  });
  assert.equal(manualRes.accepted, true);

  // Now create a second contrast fix targeting the same hero-heading fills.0.color
  const duplicateContrastFix: DualPaneFixItem = {
    ...fixes[0]!,
    id: "fix-contrast-dup",
    number: 4,
    applied: false,
    status: "detected",
  };
  const proposal = proposeSingleIssueAiFix({
    fix: duplicateContrastFix,
    currentSnapshot: manualRes.snapshot,
    allFixes: [...manualRes.fixes, duplicateContrastFix],
  });
  assert.equal(proposal.valid, false);
  assert.match(proposal.rejectionReason ?? "", /conflict/i);
});

test("getRelevantManualPropertiesForIssue scopes fields by issue category", () => {
  const doc = buildTestDocument();
  const fixes = buildTestFixes();

  const contrastProps = getRelevantManualPropertiesForIssue(fixes[0]!, doc.elements[0]);
  assert.ok(contrastProps.includes("color"));
  assert.ok(contrastProps.includes("backgroundColor"));
  assert.ok(contrastProps.includes("borderColor"));
  assert.equal(contrastProps.length, 3);

  const touchProps = getRelevantManualPropertiesForIssue(fixes[1]!, doc.elements[1]);
  assert.ok(touchProps.includes("height"));
  assert.ok(touchProps.includes("padding"));
  assert.equal(touchProps.includes("margin"), false);
  assert.equal(touchProps.includes("alignment"), false);

  const typoProps = getRelevantManualPropertiesForIssue(fixes[2]!, doc.elements[2]);
  assert.ok(typoProps.includes("fontSize"));
  assert.ok(typoProps.includes("fontWeight"));
  assert.equal(typoProps.includes("backgroundColor"), false);
  assert.equal(typoProps.includes("height"), false);
});

test("applyManualIssueFixToSnapshot validates safety invariants and preserves source manual-fix provenance", () => {
  const doc = buildTestDocument();
  const snapshot = createDesignSnapshot(doc, "Phase 6 Test");
  const fixes = buildTestFixes();

  // Reject unsafe low contrast (#DDDDDD on #FFFFFF is ~1.35:1)
  const badContrast = applyManualIssueFixToSnapshot({
    currentSnapshot: snapshot,
    fixes,
    issueId: "fix-contrast-1",
    elementId: "hero-heading",
    patch: { color: "#DDDDDD" },
  });
  assert.equal(badContrast.accepted, false);
  assert.match(badContrast.error ?? "", /contrast/i);
  assert.equal(badContrast.snapshot.revision, 0);

  // Reject shrinking interactive button below 44px after making it 46px
  const validTouch = applyManualIssueFixToSnapshot({
    currentSnapshot: snapshot,
    fixes,
    issueId: "fix-touch-2",
    elementId: "cta-button",
    patch: { height: 46 },
  });
  assert.equal(validTouch.accepted, true);
  assert.equal(validTouch.fixes[1]?.fixOrigin, "manual-fix");
  assert.equal(validTouch.snapshot.appliedChangesSummary[0]?.source, "manual-fix");
  assert.equal(validTouch.snapshot.appliedChangesSummary[0]?.issueId, "fix-touch-2");

  const shrinkTouch = applyManualIssueFixToSnapshot({
    currentSnapshot: validTouch.snapshot,
    fixes: validTouch.fixes,
    issueId: "fix-touch-2",
    elementId: "cta-button",
    patch: { height: 30 },
  });
  assert.equal(shrinkTouch.accepted, false);
  assert.match(shrinkTouch.error ?? "", /44px/);

  // Reject unsafe HTML injection in text
  const xssAttempt = applyManualIssueFixToSnapshot({
    currentSnapshot: snapshot,
    fixes,
    issueId: "fix-typo-3",
    elementId: "body-copy",
    patch: { text: "<script>alert(1)</script>" },
  });
  assert.equal(xssAttempt.accepted, false);
  assert.match(xssAttempt.error ?? "", /unsafe markup/i);
});

test("AI Fix and Manual Fix coexist across multiple issues, keep score unchanged until Validate/Re-audit, and update Issue Summary counts", () => {
  const doc = buildTestDocument();
  const initialSnapshot = createDesignSnapshot(doc, "Phase 6 Coexistence");
  const initialFixes = buildTestFixes();

  // Initial counts
  assert.deepEqual(computeIssueSummaryCounts(initialFixes), {
    found: 3,
    resolved: 0,
    aiFixed: 0,
    manuallyFixed: 0,
    stagedTotal: 0,
    remaining: 3,
  });

  // Apply AI Fix to Issue #1 only
  const afterAi = applyFixesToDesignSnapshot(initialSnapshot, initialFixes, ["fix-contrast-1"]);
  assert.equal(afterAi.changedCount, 1);
  assert.equal(afterAi.fixes[0]?.applied, true);
  assert.equal(afterAi.fixes[0]?.fixOrigin, "ai-fix");
  assert.equal(afterAi.fixes[1]?.applied, false);
  assert.equal(afterAi.fixes[2]?.applied, false);
  assert.equal(afterAi.snapshot.appliedChangesSummary[0]?.source, "ai-fix");
  assert.equal(afterAi.snapshot.appliedChangesSummary[0]?.issueId, "fix-contrast-1");

  // Apply Manual Fix to Issue #2 only
  const afterManual = applyManualIssueFixToSnapshot({
    currentSnapshot: afterAi.snapshot,
    fixes: afterAi.fixes,
    issueId: "fix-touch-2",
    elementId: "cta-button",
    patch: { height: 48 },
    reason: "Expanded CTA height manually",
  });
  assert.equal(afterManual.accepted, true);
  assert.equal(afterManual.fixes[0]?.fixOrigin, "ai-fix");
  assert.equal(afterManual.fixes[1]?.fixOrigin, "manual-fix");
  assert.equal(afterManual.fixes[2]?.applied, false);

  // Verify both changes converged in canonical updatedDesign with distinct provenance
  const sources = afterManual.snapshot.appliedChangesSummary.map((s) => s.source);
  assert.ok(sources.includes("ai-fix"));
  assert.ok(sources.includes("manual-fix"));

  // Counts before validation: 2 staged, 0 verified resolved (score & resolved stay uninflated), 3 remaining
  assert.deepEqual(computeIssueSummaryCounts(afterManual.fixes), {
    found: 3,
    resolved: 0,
    aiFixed: 0,
    manuallyFixed: 0,
    stagedTotal: 2,
    remaining: 3,
  });

  // Validate approved design (only Issues #1 and #2 pass objective checks; Issue #3 remains unresolved)
  const validation = validateApprovedDesign(
    afterManual.snapshot,
    68,
    afterManual.fixes,
    doc,
  );

  assert.deepEqual(validation.report.resolvedIssueIds.sort(), ["fix-contrast-1", "fix-touch-2"]);
  assert.ok(validation.report.validatedScore > 68);
  assert.equal(validation.verifiedFixes[0]?.status, "validated");
  assert.equal(validation.verifiedFixes[1]?.status, "validated");
  assert.equal(validation.verifiedFixes[2]?.status, "detected");

  assert.deepEqual(computeIssueSummaryCounts(validation.verifiedFixes), {
    found: 3,
    resolved: 2,
    aiFixed: 1,
    manuallyFixed: 1,
    stagedTotal: 0,
    remaining: 1,
  });
});

test("validateApprovedDesign refuses to mark an insufficient manual edit as resolved", () => {
  const doc = buildTestDocument();
  const initialSnapshot = createDesignSnapshot(doc, "Phase 6 Strict Validation");
  const initialFixes = buildTestFixes();

  // Bypass manual height guard by passing an unlinked width edit on cta-button while marking touch fix applied
  const weakEdit = applyManualIssueFixToSnapshot({
    currentSnapshot: initialSnapshot,
    fixes: initialFixes,
    issueId: "fix-touch-2",
    elementId: "cta-button",
    patch: { width: 145 },
  });
  assert.equal(weakEdit.accepted, true);
  assert.equal(weakEdit.fixes[1]?.status, "fixed");

  // Height is still 32px (< 44px), so objective validation MUST NOT resolve fix-touch-2!
  const validation = validateApprovedDesign(
    weakEdit.snapshot,
    70,
    weakEdit.fixes,
    doc,
  );
  assert.equal(validation.report.resolvedIssueIds.includes("fix-touch-2"), false);
  assert.equal(validation.verifiedFixes[1]?.status, "detected");
  assert.equal(validation.report.validatedScore, 70);
});
