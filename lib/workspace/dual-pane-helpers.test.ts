import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditIssue } from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
import type { RecommendedVisualSystem } from "../domain/design-recommendation.ts";
import { convertFigmaExtractedFrameToEditorDocument } from "../figma/frame-converter.ts";
import { compileVisualSystemPatches } from "../audit/visual-system-compiler.ts";
import {
  AMBIGUOUS_TARGET_RESOLUTION_REASON,
  applyFixesToDesignSnapshot,
  applyOneClickFix,
  buildDualPaneFixesFromAudit,
  computeContrastRatio,
  computeDocumentElementDiffs,
  createDesignSnapshot,
  createSampleDemoBundle,
  generateDualPaneReactTailwindCode,
  renderEditorDocumentToHtml,
  resolveWebsiteDomTargetElement,
  validateApprovedDesign,
} from "./dual-pane-helpers.ts";

describe("Phase 4 Dual-Pane Workspace helpers", () => {
  it("creates the interactive Sample UI Demo bundle with friction pins and plain-English fixes", () => {
    const bundle = createSampleDemoBundle("northstar");

    assert.equal(bundle.baselineScore, 48);
    assert.equal(bundle.currentScore, 48);
    assert.equal(bundle.fixes.length, 3);
    assert.equal(bundle.fixes[0]?.pinLabel, "Low Contrast Button");
    assert.equal(bundle.fixes[1]?.pinLabel, "Tap Target < 44px");
    assert.ok(bundle.fixes[0]!.whatIsWrong.length > 20);
    assert.ok(bundle.fixes[0]!.whyItHurtsConversion.length > 20);
  });

  it("applies 1-click AI fixes, updates canvas document geometry/contrast, and boosts UX score", () => {
    const bundle = createSampleDemoBundle("northstar");
    const step1 = applyOneClickFix(
      bundle.document,
      bundle.fixes,
      "demo-fix-contrast",
      bundle.baselineScore,
    );

    assert.equal(step1.updatedScore, 68);
    assert.equal(step1.fixes[0]?.applied, true);

    const ctaAfterStep1 = step1.document.elements.find((el) => el.id === "demo-primary-cta");
    assert.equal(ctaAfterStep1?.backgroundColor, "#10b981");
    assert.equal(ctaAfterStep1?.color, "#ffffff");

    const step2 = applyOneClickFix(
      step1.document,
      step1.fixes,
      "demo-fix-tap-target",
      bundle.baselineScore,
    );
    assert.equal(step2.updatedScore, 84);
    const ctaAfterStep2 = step2.document.elements.find((el) => el.id === "demo-primary-cta");
    assert.equal(ctaAfterStep2?.height, 46);
  });

  it("generates updated React TSX + Tailwind CSS reflecting applied fixes", () => {
    const bundle = createSampleDemoBundle("northstar");
    const beforeCode = generateDualPaneReactTailwindCode(bundle.document, "Northstar Studio");
    assert.match(beforeCode, /export function NorthstarStudio\(\)/);
    assert.match(beforeCode, /min-h-\[34px\]/);

    const step1 = applyOneClickFix(
      bundle.document,
      bundle.fixes,
      "demo-fix-contrast",
      bundle.baselineScore,
    );
    const step2 = applyOneClickFix(
      step1.document,
      step1.fixes,
      "demo-fix-tap-target",
      bundle.baselineScore,
    );
    const afterCode = generateDualPaneReactTailwindCode(step2.document, "Northstar Studio");
    assert.match(afterCode, /bg-emerald-500/);
    assert.match(afterCode, /min-h-\[46px\]/);
  });

  it("converts real AuditIssue items into pin-anchored DualPaneFixItem entries", () => {
    const bundle = createSampleDemoBundle("northstar");
    const sampleIssues: AuditIssue[] = [
      {
        id: "issue-1",
        auditId: "audit-1",
        category: "color-contrast",
        severity: "critical",
        title: "Insufficient CTA Contrast",
        summary: "CTA text fades into dark fill",
        problem: "Button foreground contrast is below 3:1.",
        whyItMatters: "Low contrast suppresses primary conversion clicks.",
        evidence: {
          location: { coordinates: { x: 200, y: 300 } },
        },
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const converted = buildDualPaneFixesFromAudit(sampleIssues, bundle.document);
    assert.equal(converted.length, 1);
    assert.equal(converted[0]?.pinLabel, "Low Contrast");
    assert.equal(converted[0]?.number, 1);
    assert.equal(converted[0]?.applied, false);
    assert.doesNotMatch(converted[0]?.recommendation ?? "", /Apply algorithmic UX fix to resolve/i);
    assert.match(converted[0]?.recommendation ?? "", /contrast/i);
    assert.equal(converted[0]?.hasReliableTarget, true);
    assert.ok(converted[0]?.targetBoxPercent);
    assert.equal(converted[0]?.locationLabel, undefined);
  });

  it("omits fake bounding box when coordinates are missing and formats reliable location labels", () => {
    const bundle = createSampleDemoBundle("northstar");
    const sampleIssues: AuditIssue[] = [
      {
        id: "issue-with-evidence",
        auditId: "audit-1",
        category: "layout-spacing",
        severity: "medium",
        title: "Content groups need clearer separation",
        summary: "Tight rhythm.",
        problem: "Sections share identical spacing.",
        whyItMatters: "Reduces scan speed.",
        evidence: {
          affectedArea: "Hero CTA bar",
          uiElement: "Primary action button",
          location: { label: "Above the fold" },
        },
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const converted = buildDualPaneFixesFromAudit(sampleIssues, bundle.document);
    assert.equal(converted.length, 1);
    assert.equal(converted[0]?.hasReliableTarget, false);
    assert.equal(converted[0]?.targetBoxPercent, undefined);
    assert.equal(converted[0]?.locationLabel, "Hero CTA bar · Primary action button");
  });

  it("renders standalone sandbox HTML and validates only genuinely changed approved issues", () => {
    const bundle = createSampleDemoBundle("northstar");
    const originalSnapshot = createDesignSnapshot(bundle.document, "Northstar Studio");
    const renderedDirect = renderEditorDocumentToHtml(bundle.document, "Northstar Studio");

    assert.equal(originalSnapshot.html, renderedDirect);
    assert.match(originalSnapshot.html, /Launch Your Workspace Plan/);
    assert.match(originalSnapshot.html, /Complete Upgrade/);
    assert.doesNotMatch(originalSnapshot.html, /✓ Resolved/);

    // Apply ONLY fix #1 ("demo-fix-contrast"); leave fix #2 and #3 unapplied
    const draft = applyFixesToDesignSnapshot(originalSnapshot, bundle.fixes, ["demo-fix-contrast"]);
    assert.equal(draft.changedCount, 1);
    assert.notEqual(draft.snapshot.html, originalSnapshot.html);
    assert.notEqual(draft.snapshot.tsx, originalSnapshot.tsx);
    assert.match(draft.snapshot.html, /#10b981/);
    assert.match(draft.snapshot.tsx, /bg-emerald-500/);

    // Validate approved snapshot: only demo-fix-contrast resolved, others remain unresolved
    const validation = validateApprovedDesign(
      draft.snapshot,
      bundle.baselineScore,
      bundle.fixes,
      bundle.document,
    );
    assert.deepEqual(validation.report.resolvedIssueIds, ["demo-fix-contrast"]);
    assert.equal(validation.report.unresolvedIssueIds.length, 2);
    assert.equal(validation.report.validatedScore, bundle.baselineScore + bundle.fixes[0]!.scoreBoost);
  });
});

describe("Step 6 Intelligent AI Fix Engine", () => {
  const baseIssue = (overrides: Partial<AuditIssue>): AuditIssue => ({
    id: "test-issue",
    auditId: "audit-step6",
    category: "typography",
    severity: "medium",
    title: "Small body copy",
    summary: "Subheading too small",
    problem: "Text measures 13px with muted contrast.",
    whyItMatters: "Strains reading flow.",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  });

  it("1. typography fix applies real fontSize and accessible color changes in EditorDocument", () => {
    const bundle = createSampleDemoBundle("typo");
    const fixes = buildDualPaneFixesFromAudit(
      [baseIssue({ id: "fix-typo", category: "typography" })],
      bundle.document,
    );
    assert.equal(fixes[0]?.targetElementId, "demo-subtitle");
    assert.ok(fixes[0]?.patch?.fontSize && fixes[0].patch.fontSize >= 16);

    const snapshot = createDesignSnapshot(bundle.document, "Typo Test");
    const result = applyFixesToDesignSnapshot(snapshot, fixes, ["fix-typo"]);
    assert.equal(result.changedCount, 1);
    const updatedText = result.snapshot.document.elements.find((e) => e.id === "demo-subtitle");
    assert.equal(updatedText?.fontSize, fixes[0]?.patch?.fontSize);
  });

  it("2. layout-spacing fix updates container padding and borderRadius", () => {
    const bundle = createSampleDemoBundle("spacing");
    const fixes = buildDualPaneFixesFromAudit(
      [baseIssue({ id: "fix-space", category: "layout-spacing", title: "Tight card spacing", problem: "Card spacing feels tight." })],
      bundle.document,
    );
    assert.equal(fixes[0]?.targetElementId, "demo-card");
    const snapshot = createDesignSnapshot(bundle.document, "Spacing Test");
    const result = applyFixesToDesignSnapshot(snapshot, fixes, ["fix-space"]);
    assert.equal(result.changedCount, 1);
    const updatedCard = result.snapshot.document.elements.find((e) => e.id === "demo-card");
    assert.ok((updatedCard?.padding ?? 0) > 24);
    assert.ok((updatedCard?.borderRadius ?? 0) >= 14);
  });

  it("3. CTA and accessibility fix enlarges sub-44px touch target to >= 46px", () => {
    const bundle = createSampleDemoBundle("a11y");
    const fixes = buildDualPaneFixesFromAudit(
      [
        baseIssue({
          id: "fix-a11y",
          category: "accessibility",
          severity: "high",
          title: "Undersized touch target",
          problem: "Button is 32px tall.",
        }),
      ],
      bundle.document,
    );
    const snapshot = createDesignSnapshot(bundle.document, "A11y Test");
    const result = applyFixesToDesignSnapshot(snapshot, fixes, ["fix-a11y"]);
    assert.equal(result.changedCount, 1);
    const btn = result.snapshot.document.elements.find((e) => e.id === fixes[0]?.targetElementId);
    assert.ok((btn?.height ?? 0) >= 46);
    assert.ok((btn?.padding ?? 0) >= 12);
  });

  it("4. color-contrast fix measurably increases WCAG contrast ratio", () => {
    const bundle = createSampleDemoBundle("contrast");
    const fixes = buildDualPaneFixesFromAudit(
      [
        baseIssue({
          id: "fix-wcag",
          category: "color-contrast",
          severity: "critical",
          title: "Low CTA button contrast",
          problem: "Button text blends into background.",
        }),
      ],
      bundle.document,
    );
    const beforeEl = bundle.document.elements.find((e) => e.id === fixes[0]?.targetElementId)!;
    const beforeRatio = computeContrastRatio(beforeEl.color, beforeEl.backgroundColor);

    const snapshot = createDesignSnapshot(bundle.document, "Contrast Test");
    const result = applyFixesToDesignSnapshot(snapshot, fixes, ["fix-wcag"]);
    const afterEl = result.snapshot.document.elements.find((e) => e.id === fixes[0]?.targetElementId)!;
    const afterRatio = computeContrastRatio(afterEl.color, afterEl.backgroundColor);

    assert.ok(afterRatio > beforeRatio, `Expected ${afterRatio} > ${beforeRatio}`);
    assert.ok(afterRatio >= 4.5, `Expected WCAG AA >= 4.5, got ${afterRatio}`);
  });

  it("5. visual-hierarchy fix boosts headline/CTA scale and font weight", () => {
    const bundle = createSampleDemoBundle("hier");
    const fixes = buildDualPaneFixesFromAudit(
      [
        baseIssue({
          id: "fix-hier",
          category: "visual-hierarchy",
          severity: "high",
          title: "Weak section heading emphasis",
          problem: "Heading lacks visual anchor.",
        }),
      ],
      bundle.document,
    );
    const snapshot = createDesignSnapshot(bundle.document, "Hierarchy Test");
    const result = applyFixesToDesignSnapshot(snapshot, fixes, ["fix-hier"]);
    assert.equal(result.changedCount, 1);
    const target = result.snapshot.document.elements.find((e) => e.id === fixes[0]?.targetElementId)!;
    assert.equal(target.fontWeight, 700);
    assert.ok((target.fontSize ?? 0) >= 26);
  });

  it("6. alignment/consistency fix snaps padding and radius to consistent 8px scale", () => {
    const bundle = createSampleDemoBundle("align");
    const fixes = buildDualPaneFixesFromAudit(
      [
        baseIssue({
          id: "fix-align",
          category: "alignment",
          severity: "low",
          title: "Inconsistent control radius and padding",
          problem: "Off-grid token padding.",
        }),
      ],
      bundle.document,
    );
    const snapshot = createDesignSnapshot(bundle.document, "Align Test");
    const result = applyFixesToDesignSnapshot(snapshot, fixes, ["fix-align"]);
    assert.equal(result.changedCount, 1);
    const target = result.snapshot.document.elements.find((e) => e.id === fixes[0]?.targetElementId)!;
    assert.equal((target.padding ?? 0) % 8, 0);
    assert.equal(target.borderRadius, 12);
  });

  it("7. missing target element fails cleanly with explicit message and zero fake changes", () => {
    const bundle = createSampleDemoBundle("missing-target");
    const snapshot = createDesignSnapshot(bundle.document, "Missing Target");
    const missingFix = {
      ...bundle.fixes[0]!,
      id: "fix-ghost",
      targetElementId: "non-existent-node-999",
    };

    const result = applyFixesToDesignSnapshot(snapshot, [missingFix], ["fix-ghost"]);
    assert.equal(result.changedCount, 0);
    assert.equal(result.appliedFixIds.length, 0);
    assert.equal(result.failedFixes.length, 1);
    assert.match(
      result.failedFixes[0]!.reason,
      /Unable to apply this fix because the target element could not be resolved/i,
    );
    assert.equal(result.fixes[0]?.applied, false);
    assert.equal(result.fixes[0]?.applyStatus, "failed");
    assert.deepEqual(result.snapshot, snapshot);
  });

  it("8. conflicting fixes on same element property are detected and resolved by severity priority", () => {
    const bundle = createSampleDemoBundle("conflict");
    const snapshot = createDesignSnapshot(bundle.document, "Conflict Test");
    const lowPriorityFix = {
      ...bundle.fixes[0]!,
      id: "fix-low-prio",
      number: 1,
      severity: "low" as const,
      targetElementId: "demo-primary-cta",
      patch: { backgroundColor: "#64748b" },
    };
    const criticalPriorityFix = {
      ...bundle.fixes[0]!,
      id: "fix-critical-prio",
      number: 2,
      severity: "critical" as const,
      targetElementId: "demo-primary-cta",
      patch: { backgroundColor: "#047857", fontWeight: 700 },
    };

    const result = applyFixesToDesignSnapshot(
      snapshot,
      [lowPriorityFix, criticalPriorityFix],
      ["fix-low-prio", "fix-critical-prio"],
    );

    assert.ok(result.conflicts.length >= 1);
    assert.equal(result.conflicts[0]?.winningIssueId, "fix-critical-prio");
    const cta = result.snapshot.document.elements.find((e) => e.id === "demo-primary-cta");
    assert.equal(cta?.backgroundColor, "#047857");
  });

  it("9. Apply All handles partial failures cleanly without false all-applied claim", () => {
    const bundle = createSampleDemoBundle("partial");
    const snapshot = createDesignSnapshot(bundle.document, "Partial Failure");
    const partialFixes = [
      bundle.fixes[0]!,
      { ...bundle.fixes[1]!, id: "fix-broken", number: 2, targetElementId: "missing-el" },
      bundle.fixes[2]!,
    ];

    const result = applyFixesToDesignSnapshot(
      snapshot,
      partialFixes,
      partialFixes.map((f) => f.id),
    );

    assert.equal(result.changedCount, 2);
    assert.deepEqual(result.appliedFixIds, ["demo-fix-contrast", "demo-fix-readability"]);
    assert.equal(result.failedFixes.length, 1);
    assert.equal(result.failedFixes[0]?.issueId, "fix-broken");
    assert.match(result.summaryMessage, /#1 Applied/);
    assert.match(result.summaryMessage, /#2 Not Applied/);
    assert.match(result.summaryMessage, /#3 Applied/);
    assert.doesNotMatch(result.summaryMessage, /All fixes applied/i);
  });

  it("10. recommendation text matches exact Before/After values in changes and patch", () => {
    const bundle = createSampleDemoBundle("parity");
    const fixes = buildDualPaneFixesFromAudit(
      [
        baseIssue({
          id: "fix-parity",
          category: "typography",
          severity: "medium",
          title: "Subheading size too small",
          problem: "Subtitle copy is 13px.",
        }),
      ],
      bundle.document,
    );

    const fix = fixes[0]!;
    assert.ok(fix.changes && fix.changes.length > 0);
    for (const chg of fix.changes) {
      assert.ok(
        fix.recommendation?.includes(chg.from),
        `Recommendation should include exact before value "${chg.from}"`,
      );
      assert.ok(
        fix.recommendation?.includes(chg.to),
        `Recommendation should include exact after value "${chg.to}"`,
      );
    }
    assert.doesNotMatch(fix.recommendation ?? "", /\+\d+%/);
  });

  it("11. validation marks resolved ONLY issues with genuine approved property changes", () => {
    const bundle = createSampleDemoBundle("val-strict");
    const originalSnapshot = createDesignSnapshot(bundle.document, "Strict Validation");
    const brokenList = [
      bundle.fixes[0]!,
      { ...bundle.fixes[1]!, targetElementId: "missing-el" },
    ];
    const applied = applyFixesToDesignSnapshot(originalSnapshot, brokenList, [
      brokenList[0]!.id,
      brokenList[1]!.id,
    ]);

    const validation = validateApprovedDesign(
      applied.snapshot,
      bundle.baselineScore,
      applied.fixes,
      bundle.document,
    );

    assert.deepEqual(validation.report.resolvedIssueIds, [brokenList[0]!.id]);
    assert.deepEqual(validation.report.unresolvedIssueIds, [brokenList[1]!.id]);
    assert.equal(validation.verifiedFixes[0]?.status, "validated");
    assert.equal(validation.verifiedFixes[1]?.status, "detected");
  });

  it("12. UX score stays identical after Apply & Approve and increases ONLY after Validate", () => {
    const bundle = createSampleDemoBundle("score-gate");
    const originalSnapshot = createDesignSnapshot(bundle.document, "Score Gate");
    const draft = applyFixesToDesignSnapshot(originalSnapshot, bundle.fixes, [bundle.fixes[0]!.id]);

    // Apply stage does not include any validated score mutation in snapshot
    assert.equal("validatedScore" in draft.snapshot, false);

    // Approve snapshot carries baseline until Validate runs
    const validation = validateApprovedDesign(
      draft.snapshot,
      bundle.baselineScore,
      draft.fixes,
      bundle.document,
    );
    assert.equal(bundle.baselineScore, 48);
    assert.equal(validation.report.validatedScore, 48 + bundle.fixes[0]!.scoreBoost);
  });

  it("13. website-dom AFTER rendering avoids linear text dumps and maps only real diffs over base visual", () => {
    const webDoc: Parameters<typeof renderEditorDocumentToHtml>[0] = {
      id: "doc-web-3bell",
      width: 1440,
      height: 4000,
      backgroundColor: "#ffffff",
      source: "website-dom",
      reconstruction: {
        source: "website-dom",
        confidence: 0.9,
        extractedElementCount: 4,
        method: "playwright-computed-dom",
        elementRoles: {
          "web-nav-1": "nav",
          "web-hero-bg": "section",
          "web-p-3": "paragraph",
          "web-btn-4": "cta",
        },
        borderColors: {},
        sourceTags: {
          "web-nav-1": "nav",
          "web-hero-bg": "section",
          "web-p-3": "p",
          "web-btn-4": "button",
        },
      },
      elements: [
        {
          id: "web-nav-1",
          type: "text",
          text: "3 Bell Technologies Home About Us Product Solutions",
          x: 40,
          y: 20,
          width: 900,
          height: 44,
          fontSize: 14,
          fontWeight: 600,
          color: "#0f172a",
        },
        {
          id: "web-hero-bg",
          type: "container",
          x: 0,
          y: 80,
          width: 1440,
          height: 520,
          backgroundColor: "#0f172a",
          color: "#ffffff",
        },
        {
          id: "web-p-3",
          type: "text",
          text: "Business software built for teams",
          x: 120,
          y: 240,
          width: 480,
          height: 32,
          fontSize: 13,
          fontWeight: 400,
          color: "#64748b",
        },
        {
          id: "web-btn-4",
          type: "button",
          text: "Request Demo",
          x: 120,
          y: 320,
          width: 180,
          height: 32,
          fontSize: 14,
          fontWeight: 500,
          backgroundColor: "#1d4ed8",
          color: "#cbd5e1",
          padding: 8,
          borderRadius: 8,
        },
      ],
    };

    const standaloneHtml = renderEditorDocumentToHtml(webDoc, "3 Bell Technologies");
    assert.match(standaloneHtml, /data-layout="website-spatial"/);
    assert.doesNotMatch(standaloneHtml, /class="gc-stack"/);

    // Zero changes -> zero element diffs
    assert.deepEqual(computeDocumentElementDiffs(webDoc, webDoc), []);

    // Apply real height/color fix to button & typography fix to paragraph
    const modifiedDoc = {
      ...webDoc,
      elements: webDoc.elements.map((el) =>
        el.id === "web-btn-4"
          ? { ...el, height: 46, backgroundColor: "#0f172a", color: "#ffffff" }
          : el.id === "web-p-3"
          ? { ...el, color: "#f8fafc", fontSize: 16 }
          : el,
      ),
    };

    const diffs = computeDocumentElementDiffs(webDoc, modifiedDoc);
    assert.equal(diffs.length, 2);
    const pDiff = diffs.find((d) => d.elementId === "web-p-3");
    assert.ok(pDiff);
    assert.equal(pDiff.resolvedBackdropColor, "#0f172a");
    assert.ok(pDiff.boxPercent.leftPercent > 8 && pDiff.boxPercent.leftPercent < 9);

    const btnDiff = diffs.find((d) => d.elementId === "web-btn-4");
    assert.ok(btnDiff);
    assert.ok(btnDiff.changedProperties.includes("height"));
    assert.equal(btnDiff.after.height, 46);

    const visualDiffHtml = renderEditorDocumentToHtml(modifiedDoc, "3 Bell Technologies", {
      baselineDocument: webDoc,
      baselineImageSrc: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    });
    assert.match(visualDiffHtml, /data-layout="website-visual-diff"/);
    assert.match(visualDiffHtml, /class="gc-web-base"/);
    assert.match(visualDiffHtml, /data-element-id="web-btn-4"/);
    assert.match(visualDiffHtml, /data-element-id="web-p-3"/);
    // Unchanged nav text is NOT dumped into AFTER overlay elements
    assert.doesNotMatch(visualDiffHtml, /data-element-id="web-nav-1"/);
  });

  it("14. captured website HTML injects deterministic [data-gocara-id] CSS overrides from canonical state diffs", () => {
    const capturedDoc: Parameters<typeof renderEditorDocumentToHtml>[0] = {
      id: "doc-web-captured",
      width: 1440,
      height: 2400,
      backgroundColor: "#ffffff",
      source: "website-dom",
      reconstruction: {
        source: "website-dom",
        confidence: 0.92,
        extractedElementCount: 2,
        method: "playwright-computed-dom",
        capturedWebsiteSnapshot: {
          htmlClass: "reveal-ready",
          cssText: `.cta-btn { background: #1d4ed8; color: #cbd5e1; height: 34px; } .sub { color: #ffffff; font-size: 13px; }`,
          bodyHtml: `<main><p class="sub" data-gocara-id="web-p-1">Light text</p><button class="cta-btn" data-gocara-id="web-button-2">Get Started</button></main>`,
        },
      },
      elements: [
        {
          id: "web-p-1",
          type: "text",
          text: "Light text",
          x: 80,
          y: 120,
          width: 300,
          height: 24,
          fontSize: 13,
          fontWeight: 400,
          color: "#ffffff",
        },
        {
          id: "web-button-2",
          type: "button",
          text: "Get Started",
          x: 80,
          y: 180,
          width: 150,
          height: 34,
          fontSize: 14,
          fontWeight: 500,
          color: "#cbd5e1",
          backgroundColor: "#1d4ed8",
          padding: 8,
          borderRadius: 6,
        },
      ],
    };

    const originalSnap = createDesignSnapshot(capturedDoc, "3 Bell");
    assert.match(originalSnap.html, /data-layout="website-captured-dom"/);
    assert.match(originalSnap.html, /data-override-count="0"/);
    assert.doesNotMatch(originalSnap.html, /#111622 !important/);

    const colorFix = {
      id: "fix-color-1",
      number: 1,
      title: "Fix contrast",
      pinLabel: "Low Contrast",
      pinPosition: { xPercent: 10, yPercent: 10 },
      severity: "critical" as const,
      category: "color-contrast" as const,
      categoryLabel: "Contrast",
      whatIsWrong: "White text on light surface",
      whyItHurtsConversion: "Low legibility",
      scoreBoost: 12,
      targetElementId: "web-p-1",
      patch: { color: "#111622", fontSize: 16 },
      applied: false,
      status: "detected" as const,
    };

    const applied = applyFixesToDesignSnapshot(originalSnap, [colorFix], ["fix-color-1"]);
    assert.equal(applied.changedCount, 1);
    assert.match(applied.snapshot.html, /data-layout="website-captured-dom"/);
    assert.match(applied.snapshot.html, /data-override-count="1"/);
    assert.match(
      applied.snapshot.html,
      /\[data-gocara-id="web-p-1"\]\s*\{[^}]*color:\s*#111622 !important;[^}]*font-size:\s*16px !important;/,
    );
    assert.doesNotMatch(applied.snapshot.html, /issue-pin-/);
  });

  describe("Safe website-dom target resolution", () => {
    const buildWebsiteDomFixture = (): EditorDocument => ({
      id: "doc-web-target-safety",
      width: 1440,
      height: 2200,
      backgroundColor: "#ffffff",
      source: "website-dom",
      reconstruction: {
        source: "website-dom",
        confidence: 0.92,
        extractedElementCount: 5,
        method: "playwright-computed-dom",
        sourceTags: {
          "web-h3-3bell": "h3",
          "web-a-products": "a",
          "web-btn-learn-1": "button",
          "web-btn-learn-2": "button",
          "web-p-dup-1": "p",
          "web-p-dup-2": "p",
        },
      },
      elements: [
        {
          id: "web-h3-3bell",
          type: "text",
          text: "3 Bell products",
          x: 120,
          y: 260,
          width: 240,
          height: 32,
          fontSize: 20,
          fontWeight: 600,
          color: "#cbd5e1",
          backgroundColor: "transparent",
        },
        {
          id: "web-a-products",
          type: "text",
          text: "Products",
          x: 420,
          y: 28,
          width: 90,
          height: 24,
          fontSize: 15,
          fontWeight: 500,
          color: "#0f172a",
          backgroundColor: "transparent",
        },
        {
          id: "web-btn-learn-1",
          type: "button",
          text: "Learn more",
          x: 120,
          y: 420,
          width: 140,
          height: 34,
          fontSize: 14,
          fontWeight: 500,
          color: "#ffffff",
          backgroundColor: "#1d4ed8",
          padding: 8,
          borderRadius: 6,
        },
        {
          id: "web-btn-learn-2",
          type: "button",
          text: "Learn more",
          x: 120,
          y: 1120,
          width: 140,
          height: 34,
          fontSize: 14,
          fontWeight: 500,
          color: "#ffffff",
          backgroundColor: "#1d4ed8",
          padding: 8,
          borderRadius: 6,
        },
        {
          id: "web-p-dup-1",
          type: "text",
          text: "Enterprise automation for field operations",
          x: 120,
          y: 700,
          width: 360,
          height: 28,
          fontSize: 13,
          fontWeight: 400,
          color: "#64748b",
          backgroundColor: "transparent",
        },
        {
          id: "web-p-dup-2",
          type: "text",
          text: "Enterprise automation for field operations",
          x: 120,
          y: 750,
          width: 360,
          height: 28,
          fontSize: 13,
          fontWeight: 400,
          color: "#64748b",
          backgroundColor: "transparent",
        },
      ],
    });

    it("1. exact ID always resolves first before tag, text, or bounds", () => {
      const doc = buildWebsiteDomFixture();
      const res = resolveWebsiteDomTargetElement(
        {
          targetElementId: "web-btn-learn-1",
          tagName: "button",
          text: "Learn more",
          // Deliberately closer to web-btn-learn-2
          bounds: { x: 120, y: 1120, width: 140, height: 34 },
        },
        doc,
      );
      assert.equal(res.resolvedElementId, "web-btn-learn-1");
      assert.equal(res.resolutionMethod, "exact-id");
      assert.equal(res.usedFallback, false);
    });

    it("2. missing ID with unique tagName + normalized text resolves successfully", () => {
      const doc = buildWebsiteDomFixture();
      const res = resolveWebsiteDomTargetElement(
        {
          targetElementId: "stale-web-h3-99",
          tagName: "h3",
          text: "  3   BELL   products ",
        },
        doc,
      );
      assert.equal(res.resolvedElementId, "web-h3-3bell");
      assert.equal(res.resolutionMethod, "unique-text");
      assert.equal(res.usedFallback, true);
    });

    it("3. missing ID with duplicate text and different positions resolves to closest target", () => {
      const doc = buildWebsiteDomFixture();
      const res = resolveWebsiteDomTargetElement(
        {
          targetElementId: undefined,
          tagName: "button",
          text: "Learn more",
          bounds: { x: 124, y: 1118, width: 136, height: 36 },
        },
        doc,
      );
      assert.equal(res.resolvedElementId, "web-btn-learn-2");
      assert.equal(res.resolutionMethod, "text-and-bounds");
      assert.equal(res.usedFallback, true);
    });

    it("4. duplicate text with equally or near-equally plausible candidates is rejected", () => {
      const doc = buildWebsiteDomFixture();
      // Midpoint between web-p-dup-1 (y=700..728, center 714) and web-p-dup-2 (y=750..778, center 764)
      const res = resolveWebsiteDomTargetElement(
        {
          targetElementId: undefined,
          tagName: "p",
          text: "Enterprise automation for field operations",
          bounds: { x: 120, y: 725, width: 360, height: 28 },
        },
        doc,
      );
      assert.equal(res.element, undefined);
      assert.equal(res.resolvedElementId, undefined);
      assert.equal(res.reason, AMBIGUOUS_TARGET_RESOLUTION_REASON);
    });

    it("5. missing bounds with duplicate text is rejected cleanly", () => {
      const doc = buildWebsiteDomFixture();
      const res = resolveWebsiteDomTargetElement(
        {
          targetElementId: undefined,
          tagName: "button",
          text: "Learn more",
        },
        doc,
      );
      assert.equal(res.element, undefined);
      assert.equal(res.resolvedElementId, undefined);
      assert.equal(res.reason, AMBIGUOUS_TARGET_RESOLUTION_REASON);
    });

    it('6. similar text such as "Products" vs "3 Bell products" does not falsely match', () => {
      const doc = buildWebsiteDomFixture();
      // Asking for an <h3> with "Products" (only exists on <a>, while <h3> says "3 Bell products")
      const mismatchTagRes = resolveWebsiteDomTargetElement(
        {
          targetElementId: undefined,
          tagName: "h3",
          text: "Products",
          bounds: { x: 120, y: 260, width: 240, height: 32 },
        },
        doc,
      );
      assert.equal(mismatchTagRes.element, undefined);

      // Asking for an issue via buildDualPaneFixesFromAudit without exact ID must never map "Products" -> "3 Bell products"
      const fixes = buildDualPaneFixesFromAudit(
        [
          {
            id: "issue-products-only",
            auditId: "audit-target-safe",
            category: "typography",
            severity: "medium",
            title: "Nav label check",
            summary: "Inspect spacing",
            problem: "Check spacing on Products",
            whyItMatters: "Readability",
            evidence: {
              nodeName: 'h3 ("Products")',
              boundingBox: { x: 120, y: 260, width: 240, height: 32 },
            },
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
        doc,
      );
      assert.equal(fixes[0]?.targetElementId, undefined);
    });

    it("7. resolved fallback applies the intended diff cleanly to the resolved element", () => {
      const doc = buildWebsiteDomFixture();
      const snapshot = createDesignSnapshot(doc, "Fallback Apply");
      const fallbackFix = {
        id: "fix-fallback-btn-2",
        number: 1,
        title: "Enlarge CTA touch target",
        pinLabel: "Tap Target < 44px",
        pinPosition: { xPercent: 12, yPercent: 52 },
        severity: "high" as const,
        category: "accessibility" as const,
        categoryLabel: "Touch Target",
        whatIsWrong: "Button is 34px tall",
        whyItHurtsConversion: "Hard to tap on touch devices",
        scoreBoost: 10,
        targetElementId: "stale-btn-id",
        targetTagName: "button",
        targetText: "Learn more",
        evidenceRegion: { x: 120, y: 1120, width: 140, height: 34 },
        patch: { height: 46, padding: 12 },
        applied: false,
        status: "detected" as const,
      };

      const res = applyFixesToDesignSnapshot(snapshot, [fallbackFix], ["fix-fallback-btn-2"]);
      assert.equal(res.changedCount, 1);
      assert.deepEqual(res.appliedFixIds, ["fix-fallback-btn-2"]);
      assert.equal(res.fixes[0]?.targetElementId, "web-btn-learn-2");
      assert.equal(res.fixes[0]?.resolutionMethod, "text-and-bounds");
      assert.equal(res.fixes[0]?.usedFallbackResolution, true);

      // Only the closer duplicate (web-btn-learn-2) changed; web-btn-learn-1 stayed 34px
      const btn1 = res.snapshot.document.elements.find((e) => e.id === "web-btn-learn-1");
      const btn2 = res.snapshot.document.elements.find((e) => e.id === "web-btn-learn-2");
      assert.equal(btn1?.height, 34);
      assert.equal(btn2?.height, 46);
    });

    it("8. ambiguous fallback blocks the fix and never mutates any element", () => {
      const doc = buildWebsiteDomFixture();
      const snapshot = createDesignSnapshot(doc, "Ambiguous Block");
      const ambiguousFix = {
        id: "fix-ambiguous-btn",
        number: 1,
        title: "Enlarge ambiguous CTA",
        pinLabel: "Tap Target < 44px",
        pinPosition: { xPercent: 12, yPercent: 50 },
        severity: "high" as const,
        category: "accessibility" as const,
        categoryLabel: "Touch Target",
        whatIsWrong: "Button is 34px tall",
        whyItHurtsConversion: "Hard to tap",
        scoreBoost: 10,
        targetElementId: undefined,
        targetTagName: "button",
        targetText: "Learn more",
        patch: { height: 46 },
        applied: false,
        status: "detected" as const,
      };

      const res = applyFixesToDesignSnapshot(snapshot, [ambiguousFix], ["fix-ambiguous-btn"]);
      assert.equal(res.changedCount, 0);
      assert.equal(res.appliedFixIds.length, 0);
      assert.equal(res.failedFixes.length, 1);
      assert.equal(res.failedFixes[0]?.reason, AMBIGUOUS_TARGET_RESOLUTION_REASON);
      assert.equal(res.fixes[0]?.applied, false);
      assert.equal(res.fixes[0]?.applyStatus, "failed");
      assert.equal(res.fixes[0]?.applyError, AMBIGUOUS_TARGET_RESOLUTION_REASON);
      assert.deepEqual(res.snapshot, snapshot);
    });
  });

  describe("Figma Spatial AFTER Renderer", () => {
    const buildMoneyGoFigmaDocument = (): EditorDocument =>
      convertFigmaExtractedFrameToEditorDocument({
        fileKey: "MoneyGoFigmaRender1",
        fileName: "MoneyGo App",
        rootNodeId: "0:1",
        rootNodeName: "MoneyGo Login",
        width: 1440,
        height: 900,
        backgroundColor: "#f3f4f6",
        nodes: [
          {
            nodeId: "0:1",
            nodeName: "MoneyGo Login",
            nodeType: "FRAME",
            depth: 0,
            x: 0,
            y: 0,
            width: 1440,
            height: 900,
            fills: ["#f3f4f6"],
            strokes: [],
          },
          {
            nodeId: "1:10",
            parentId: "0:1",
            nodeName: "Login Card",
            nodeType: "FRAME",
            depth: 1,
            x: 480,
            y: 120,
            width: 480,
            height: 640,
            fills: ["#ffffff"],
            strokes: ["#e5e7eb"],
            cornerRadius: 20,
          },
          {
            nodeId: "1:20",
            parentId: "1:10",
            nodeName: "MoneyGo Logo",
            nodeType: "GROUP",
            depth: 2,
            x: 620,
            y: 176,
            width: 200,
            height: 48,
            fills: [],
            strokes: [],
          },
          {
            nodeId: "1:21",
            parentId: "1:20",
            nodeName: "Logo Mark",
            nodeType: "VECTOR",
            depth: 3,
            x: 620,
            y: 180,
            width: 40,
            height: 40,
            fills: ["#10b981"],
            strokes: [],
          },
          {
            nodeId: "1:22",
            parentId: "1:20",
            nodeName: "Logo Wordmark",
            nodeType: "TEXT",
            depth: 3,
            x: 672,
            y: 184,
            width: 148,
            height: 32,
            fills: ["#0f766e"],
            strokes: [],
            characters: "MoneyGo",
            fontSize: 24,
            fontWeight: 700,
          },
          {
            nodeId: "1:30",
            parentId: "1:10",
            nodeName: "Heading",
            nodeType: "TEXT",
            depth: 2,
            x: 528,
            y: 260,
            width: 384,
            height: 36,
            fills: ["#111827"],
            strokes: [],
            characters: "Welcome back",
            fontSize: 28,
            fontWeight: 700,
            textAlignHorizontal: "CENTER",
          },
          {
            nodeId: "1:31",
            parentId: "1:10",
            nodeName: "Subheading",
            nodeType: "TEXT",
            depth: 2,
            x: 528,
            y: 304,
            width: 384,
            height: 22,
            fills: ["#6b7280"],
            strokes: [],
            characters: "Sign in to manage your MoneyGo account",
            fontSize: 14,
            fontWeight: 400,
            textAlignHorizontal: "CENTER",
          },
          {
            nodeId: "1:40",
            parentId: "1:10",
            nodeName: "Email Input",
            nodeType: "FRAME",
            depth: 2,
            x: 528,
            y: 362,
            width: 384,
            height: 48,
            fills: ["#f9fafb"],
            strokes: ["#d1d5db"],
            cornerRadius: 10,
          },
          {
            nodeId: "1:41",
            parentId: "1:40",
            nodeName: "Email Placeholder",
            nodeType: "TEXT",
            depth: 3,
            x: 544,
            y: 376,
            width: 220,
            height: 20,
            fills: ["#9ca3af"],
            strokes: [],
            characters: "Enter your email",
            fontSize: 14,
            fontWeight: 400,
            textAlignHorizontal: "LEFT",
          },
          {
            nodeId: "1:50",
            parentId: "1:10",
            nodeName: "Password Input",
            nodeType: "FRAME",
            depth: 2,
            x: 528,
            y: 428,
            width: 384,
            height: 48,
            fills: ["#f9fafb"],
            strokes: ["#d1d5db"],
            cornerRadius: 10,
          },
          {
            nodeId: "1:51",
            parentId: "1:50",
            nodeName: "Password Placeholder",
            nodeType: "TEXT",
            depth: 3,
            x: 544,
            y: 442,
            width: 220,
            height: 20,
            fills: ["#9ca3af"],
            strokes: [],
            characters: "Enter your password",
            fontSize: 14,
            fontWeight: 400,
            textAlignHorizontal: "LEFT",
          },
          {
            nodeId: "1:60",
            parentId: "1:10",
            nodeName: "Login Button",
            nodeType: "FRAME",
            depth: 2,
            x: 528,
            y: 512,
            width: 384,
            height: 48,
            fills: ["#10b981"],
            strokes: [],
            cornerRadius: 12,
          },
          {
            nodeId: "1:61",
            parentId: "1:60",
            nodeName: "Login Text",
            nodeType: "TEXT",
            depth: 3,
            x: 690,
            y: 526,
            width: 60,
            height: 20,
            fills: ["#ffffff"],
            strokes: [],
            characters: "Login",
            fontSize: 16,
            fontWeight: 600,
            textAlignHorizontal: "CENTER",
          },
          {
            nodeId: "1:70",
            parentId: "1:10",
            nodeName: "Forgot Password Link",
            nodeType: "TEXT",
            depth: 2,
            x: 528,
            y: 576,
            width: 160,
            height: 20,
            fills: ["#2563eb"],
            strokes: [],
            characters: "Forgot Password?",
            fontSize: 14,
            fontWeight: 500,
            textAlignHorizontal: "LEFT",
          },
          {
            nodeId: "1:80",
            parentId: "1:10",
            nodeName: "Sign Up Link",
            nodeType: "TEXT",
            depth: 2,
            x: 780,
            y: 576,
            width: 132,
            height: 20,
            fills: ["#2563eb"],
            strokes: [],
            characters: "Sign Up",
            fontSize: 14,
            fontWeight: 600,
            textAlignHorizontal: "RIGHT",
          },
        ],
      });

    it("preserves Figma container hierarchy, spatial coordinates, input vs button styling, and logo asset", () => {
      const doc = buildMoneyGoFigmaDocument();
      const samplePng =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
      const html = renderEditorDocumentToHtml(doc, "MoneyGo Login", {
        baselineImageSrc: samplePng,
      });

      assert.match(html, /data-source="figma"/);
      assert.match(html, /data-layout="figma-spatial"/);
      assert.doesNotMatch(html, /class="gc-card"/);
      assert.doesNotMatch(html, /Media \(200×48\)/);

      // Card container encloses logo, heading, subheading, inputs, and CTA
      const cardStart = html.indexOf('data-element-id="figma-node-1_10"');
      const logoStart = html.indexOf('data-element-id="figma-node-1_20"');
      const headingStart = html.indexOf('data-element-id="figma-node-1_30"');
      const emailStart = html.indexOf('data-element-id="figma-node-1_40"');
      const passwordStart = html.indexOf('data-element-id="figma-node-1_50"');
      const loginStart = html.indexOf('data-element-id="figma-node-1_60"');
      const cardEnd = html.lastIndexOf("</main>");

      assert.ok(cardStart > 0);
      assert.ok(cardStart < logoStart && logoStart < headingStart);
      assert.ok(headingStart < emailStart && emailStart < passwordStart && passwordStart < loginStart && loginStart < cardEnd);

      // Logo uses preserved image container + exact cropped base image, not converted text
      assert.match(html, /class="gc-figma-image" role="img"[^>]*data-element-id="figma-node-1_20"[^>]*data-role="logo" data-logo-preserved="true"/);
      assert.match(html, /class="gc-figma-cropped-img" src="data:image\/png;base64,/);

      // Inputs render as left-aligned inputs with subtle surface/border, NOT buttons
      assert.match(
        html,
        /<input type="text" readonly class="gc-figma-input" data-element-id="figma-node-1_40" data-role="input" value="Enter your email"[^>]*background:#f9fafb;color:#9ca3af;[^>]*text-align:left;[^>]*border:1px solid #d1d5db;/,
      );
      assert.match(
        html,
        /<input type="text" readonly class="gc-figma-input" data-element-id="figma-node-1_50" data-role="input" value="Enter your password"[^>]*text-align:left;[^>]*border:1px solid #d1d5db;/,
      );

      // Only Login renders as a button with CTA accent styling
      assert.match(
        html,
        /<button type="button" class="gc-figma-btn" data-element-id="figma-node-1_60" data-role="cta"[^>]*background:#10b981;color:#ffffff;[^>]*>Login<\/button>/,
      );
      assert.match(html, /data-element-id="figma-node-1_70"[^>]*>Forgot Password\?<\/div>/);
      assert.match(html, /data-element-id="figma-node-1_80"[^>]*>Sign Up<\/div>/);
      assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_70"], "figma-node-1_10");
      assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_80"], "figma-node-1_10");
      assert.equal(doc.elements.find((el) => el.id === "figma-node-1_70")?.type, "text");
      assert.equal(doc.elements.find((el) => el.id === "figma-node-1_80")?.type, "text");

      // Card spatial percentages match 480,120,480,640 on 1440x900 stage
      assert.match(
        html,
        /data-element-id="figma-node-1_10" data-role="card" style="position:absolute;left:33\.3333%;top:13\.3333%;width:33\.3333%;height:71\.1111%;/,
      );
    });

    it("applies recommended visual system colors to CTA button and card without mutating logo or turning inputs into buttons", () => {
      const doc = buildMoneyGoFigmaDocument();
      const visualSystem: RecommendedVisualSystem = {
        id: "vs-moneygo-trust",
        visualDirection: "corporate-financial",
        visualDirectionSummary: "Trustworthy financial login",
        palette: {
          name: "Slate Trust",
          background: "#f8fafc",
          surface: "#ffffff",
          textPrimary: "#0f172a",
          textSecondary: "#475569",
          primaryAccent: "#1e40af",
          primaryAccentText: "#ffffff",
          secondaryAccent: "#0284c7",
          borderSubtle: "#cbd5e1",
          rolesSummary: "Neutral surface with high-contrast blue primary CTA.",
        },
        typography: {
          recommendedHeadingSize: 28,
          recommendedBodySize: 15,
          recommendedButtonSize: 16,
          headingScaleRatio: 1.5,
          headingWeight: 700,
          bodyWeight: 400,
          hierarchyRule: "Clear heading-to-body contrast ratio",
        },
        components: [
          {
            targetComponent: "cta",
            borderRadius: 10,
            padding: 16,
            minHeightPx: 46,
          },
          {
            targetComponent: "card",
            borderRadius: 16,
            padding: 24,
          },
          {
            targetComponent: "input",
            borderRadius: 8,
            padding: 12,
            minHeightPx: 44,
          },
        ],
        constraintsVerified: {
          minBodyContrastRatio: 4.5,
          minCtaContrastRatio: 4.5,
          minInteractiveHeightPx: 44,
        },
      };

      const compiled = compileVisualSystemPatches(visualSystem, doc, []);
      const afterHtml = renderEditorDocumentToHtml(compiled.document, "MoneyGo Login", {
        baselineDocument: doc,
      });

      // Visual system updates Login button to primaryAccent (#1e40af)
      assert.match(
        afterHtml,
        /<button type="button" class="gc-figma-btn" data-element-id="figma-node-1_60" data-role="cta"[^>]*background:#1e40af;color:#ffffff;[^>]*>Login<\/button>/i,
      );
      // Inputs remain inputs with subtle surface/border and left alignment (never primaryAccent #1e40af)
      assert.match(
        afterHtml,
        /<input type="text" readonly class="gc-figma-input" data-element-id="figma-node-1_40" data-role="input" value="Enter your email"[^>]*background:#ffffff;[^>]*border:1px solid #cbd5e1;/i,
      );
      assert.doesNotMatch(
        afterHtml,
        /data-element-id="figma-node-1_40"[^>]*#1e40af/i,
      );
      // Logo remains role="img" with SVG fallback mark (no PNG passed), not converted to plain text
      assert.match(
        afterHtml,
        /<div class="gc-figma-image gc-figma-image-mark" role="img" aria-label="MoneyGo Logo" data-element-id="figma-node-1_20" data-role="logo" data-logo-preserved="true"/,
      );
    });

    it("preserves MoneyGo full layout, transparent Form ownership, and input vs button roles across Minimal, Modern, and Dark High-Contrast presets and atomic Apply All", () => {
      const fullDoc = convertFigmaExtractedFrameToEditorDocument({
        fileKey: "MoneyGoFullPresets",
        fileName: "MoneyGo",
        rootNodeId: "0:1",
        rootNodeName: "MoneyGo Login",
        width: 1440,
        height: 900,
        backgroundColor: "#f3f4f6",
        nodes: [
          { nodeId: "0:1", nodeName: "MoneyGo Login", nodeType: "FRAME", depth: 0, x: 0, y: 0, width: 1440, height: 900, fills: ["#f3f4f6"], strokes: [] },
          { nodeId: "2:10", parentId: "0:1", nodeName: "Login Card", nodeType: "FRAME", depth: 1, x: 480, y: 80, width: 480, height: 740, fills: ["#ffffff"], strokes: ["#e5e7eb"], cornerRadius: 20 },
          { nodeId: "2:20", parentId: "2:10", nodeName: "MoneyGo", nodeType: "GROUP", depth: 2, x: 620, y: 124, width: 200, height: 44, fills: [], strokes: [] },
          { nodeId: "2:21", parentId: "2:20", nodeName: "Mark", nodeType: "VECTOR", depth: 3, x: 620, y: 126, width: 36, height: 36, fills: ["#10b981"], strokes: [] },
          { nodeId: "2:22", parentId: "2:20", nodeName: "Wordmark", nodeType: "TEXT", depth: 3, x: 668, y: 130, width: 140, height: 30, fills: ["#0f766e"], strokes: [], characters: "MoneyGo", fontSize: 22, fontWeight: 700 },
          { nodeId: "2:30", parentId: "2:10", nodeName: "Welcome Back", nodeType: "TEXT", depth: 2, x: 528, y: 196, width: 384, height: 36, fills: ["#111827"], strokes: [], characters: "Welcome Back", fontSize: 28, fontWeight: 700, textAlignHorizontal: "CENTER" },
          { nodeId: "2:31", parentId: "2:10", nodeName: "Login to continue", nodeType: "TEXT", depth: 2, x: 528, y: 238, width: 384, height: 22, fills: ["#6b7280"], strokes: [], characters: "Login to continue", fontSize: 14, fontWeight: 400, textAlignHorizontal: "CENTER" },
          { nodeId: "2:35", parentId: "2:10", nodeName: "Form", nodeType: "FRAME", depth: 2, x: 528, y: 286, width: 384, height: 256, fills: [], strokes: [], layoutMode: "VERTICAL" },
          { nodeId: "2:39", parentId: "2:35", nodeName: "Email", nodeType: "TEXT", depth: 3, x: 528, y: 286, width: 384, height: 20, fills: ["#374151"], strokes: [], characters: "Email", fontSize: 14, fontWeight: 500, textAlignHorizontal: "LEFT" },
          { nodeId: "2:40", parentId: "2:35", nodeName: "Rectangle 4", nodeType: "FRAME", depth: 3, x: 528, y: 314, width: 384, height: 46, fills: ["#f8fafc"], strokes: ["#d1d5db"], cornerRadius: 10 },
          { nodeId: "2:41", parentId: "2:40", nodeName: "Email Placeholder", nodeType: "TEXT", depth: 4, x: 544, y: 327, width: 240, height: 20, fills: ["#9ca3af"], strokes: [], characters: "you@example.com", fontSize: 14, fontWeight: 400, textAlignHorizontal: "LEFT" },
          { nodeId: "2:48", parentId: "2:35", nodeName: "Password", nodeType: "TEXT", depth: 3, x: 528, y: 380, width: 140, height: 20, fills: ["#374151"], strokes: [], characters: "Password", fontSize: 14, fontWeight: 500, textAlignHorizontal: "LEFT" },
          { nodeId: "2:49", parentId: "2:35", nodeName: "Forgot Password?", nodeType: "TEXT", depth: 3, x: 780, y: 380, width: 132, height: 20, fills: ["#0f766e"], strokes: [], characters: "Forgot Password?", fontSize: 13, fontWeight: 500, textAlignHorizontal: "RIGHT" },
          { nodeId: "2:50", parentId: "2:35", nodeName: "Rectangle 5", nodeType: "FRAME", depth: 3, x: 528, y: 408, width: 384, height: 46, fills: ["#f8fafc"], strokes: ["#d1d5db"], cornerRadius: 10 },
          { nodeId: "2:51", parentId: "2:50", nodeName: "Password Placeholder", nodeType: "TEXT", depth: 4, x: 544, y: 421, width: 240, height: 20, fills: ["#9ca3af"], strokes: [], characters: "Enter your password", fontSize: 14, fontWeight: 400, textAlignHorizontal: "LEFT" },
          { nodeId: "2:60", parentId: "2:35", nodeName: "Login Button", nodeType: "FRAME", depth: 3, x: 528, y: 486, width: 384, height: 48, fills: ["#10b981"], strokes: [], cornerRadius: 12 },
          { nodeId: "2:61", parentId: "2:60", nodeName: "Login Text", nodeType: "TEXT", depth: 4, x: 690, y: 500, width: 60, height: 20, fills: ["#ffffff"], strokes: [], characters: "Login", fontSize: 16, fontWeight: 600, textAlignHorizontal: "CENTER" },
          { nodeId: "2:70", parentId: "2:10", nodeName: "Don't have an account?", nodeType: "TEXT", depth: 2, x: 580, y: 626, width: 190, height: 20, fills: ["#6b7280"], strokes: [], characters: "Don't have an account?", fontSize: 14, fontWeight: 400, textAlignHorizontal: "RIGHT" },
          { nodeId: "2:71", parentId: "2:10", nodeName: "Sign Up", nodeType: "TEXT", depth: 2, x: 778, y: 626, width: 72, height: 20, fills: ["#10b981"], strokes: [], characters: "Sign Up", fontSize: 14, fontWeight: 600, textAlignHorizontal: "LEFT" },
        ],
      });

      const presets: Array<{ name: string; id: string; bg: string; surface: string; ink: string; muted: string; accent: string; accentText: string; border: string }> = [
        { name: "Minimal", id: "preset-minimal", bg: "#FCFBF7", surface: "#FFFFFF", ink: "#111622", muted: "#4B5563", accent: "#111622", accentText: "#FFFFFF", border: "#E6E3DA" },
        { name: "Modern", id: "preset-modern", bg: "#F8FAFC", surface: "#FFFFFF", ink: "#0F172A", muted: "#475569", accent: "#1D4ED8", accentText: "#FFFFFF", border: "#E2E8F0" },
        { name: "High-Contrast", id: "preset-hc", bg: "#0E1015", surface: "#171A21", ink: "#F8FAFC", muted: "#CBD5E1", accent: "#D4B475", accentText: "#111622", border: "#2A303D" },
      ];

      for (const preset of presets) {
        const vs: RecommendedVisualSystem = {
          id: preset.id,
          visualDirection: preset.name === "Minimal" ? "minimal" : preset.name === "Modern" ? "modern-saas" : "premium",
          visualDirectionSummary: `${preset.name} Preset`,
          palette: {
            name: preset.name,
            background: preset.bg,
            surface: preset.surface,
            textPrimary: preset.ink,
            textSecondary: preset.muted,
            primaryAccent: preset.accent,
            primaryAccentText: preset.accentText,
            borderSubtle: preset.border,
            rolesSummary: preset.name,
          },
          typography: {
            recommendedHeadingSize: 30,
            recommendedBodySize: 15,
            recommendedButtonSize: 16,
            headingScaleRatio: 1.5,
            headingWeight: 700,
            bodyWeight: 400,
            hierarchyRule: "Clear scale",
          },
          components: [
            { targetComponent: "cta", borderRadius: 12, padding: 14, minHeightPx: 46 },
            { targetComponent: "card", borderRadius: 18, padding: 24 },
            { targetComponent: "input", borderRadius: 8, padding: 12, minHeightPx: 44 },
          ],
          constraintsVerified: {
            minBodyContrastRatio: 4.5,
            minCtaContrastRatio: 4.5,
            minInteractiveHeightPx: 44,
          },
        };

        const compiled = compileVisualSystemPatches(vs, fullDoc, []);
        const afterHtml = renderEditorDocumentToHtml(compiled.document, "MoneyGo Login", {
          baselineDocument: fullDoc,
        });

        // Transparent Form container remains transparent without creating a fake sub-card around Email/Password/Login
        const formRegex = new RegExp(`data-element-id="figma-node-2_35"[^>]*style="[^"]*background:transparent;`, "i");
        assert.match(afterHtml, formRegex, `${preset.name} must not paint a card background onto Form wrapper`);

        // Login Card encloses ALL elements: Logo, Welcome Back, Login to continue, Email/Password inputs, Login CTA, Sign Up
        const cardPos = afterHtml.indexOf('data-element-id="figma-node-2_10"');
        const logoPos = afterHtml.indexOf('data-element-id="figma-node-2_20"');
        const welcomePos = afterHtml.indexOf('data-element-id="figma-node-2_30"');
        const emailPos = afterHtml.indexOf('data-element-id="figma-node-2_40"');
        const passPos = afterHtml.indexOf('data-element-id="figma-node-2_50"');
        const loginPos = afterHtml.indexOf('data-element-id="figma-node-2_60"');
        const signUpPos = afterHtml.indexOf('data-element-id="figma-node-2_71"');
        assert.ok(cardPos > 0 && cardPos < logoPos && logoPos < welcomePos && welcomePos < emailPos && emailPos < passPos && passPos < loginPos && loginPos < signUpPos);

        // Both inputs stay left-aligned <input> elements with surface bg and subtle border, never CTA accent
        assert.match(afterHtml, new RegExp(`<input type="text" readonly class="gc-figma-input" data-element-id="figma-node-2_40" data-role="input" value="you@example\\.com"[^>]*background:${preset.surface};[^>]*text-align:left;[^>]*border:1px solid ${preset.border};`, "i"));
        assert.match(afterHtml, new RegExp(`<input type="text" readonly class="gc-figma-input" data-element-id="figma-node-2_50" data-role="input" value="Enter your password"[^>]*background:${preset.surface};[^>]*text-align:left;[^>]*border:1px solid ${preset.border};`, "i"));

        // ONLY Login renders as CTA button with preset accent
        assert.match(afterHtml, new RegExp(`<button type="button" class="gc-figma-btn" data-element-id="figma-node-2_60" data-role="cta"[^>]*background:${preset.accent};color:${preset.accentText};[^>]*>Login<\\/button>`, "i"));
      }

      // Atomic Apply All produces exactly one new snapshot revision and preserves baseline unchanged
      const baselineSnap = createDesignSnapshot(fullDoc, "MoneyGo Login", [], [], 0);
      const twoFixes = [
        {
          id: "fix-email-contrast",
          number: 1,
          title: "Improve Email text contrast",
          pinLabel: "Contrast < 4.5:1",
          pinPosition: { xPercent: 40, yPercent: 36 },
          severity: "high" as const,
          category: "color-contrast" as const,
          categoryLabel: "Color Contrast",
          whatIsWrong: "Email placeholder too faint",
          whyItHurtsConversion: "Low readability",
          scoreBoost: 8,
          targetElementId: "figma-node-2_40",
          patch: { color: "#475569" },
          applied: false,
          status: "detected" as const,
        },
        {
          id: "fix-sub-contrast",
          number: 2,
          title: "Improve subtitle contrast",
          pinLabel: "Contrast < 4.5:1",
          pinPosition: { xPercent: 40, yPercent: 27 },
          severity: "medium" as const,
          category: "color-contrast" as const,
          categoryLabel: "Color Contrast",
          whatIsWrong: "Subtitle contrast low",
          whyItHurtsConversion: "Hard to scan",
          scoreBoost: 6,
          targetElementId: "figma-node-2_31",
          patch: { color: "#334155" },
          applied: false,
          status: "detected" as const,
        },
      ];
      const batchRes = applyFixesToDesignSnapshot(baselineSnap, twoFixes, ["fix-email-contrast", "fix-sub-contrast"]);
      assert.equal(batchRes.changedCount, 2);
      assert.equal(batchRes.snapshot.revision, 1);
      assert.equal(baselineSnap.document.elements.find((e) => e.id === "figma-node-2_40")?.color, "#9ca3af");
      assert.equal(batchRes.snapshot.document.elements.find((e) => e.id === "figma-node-2_40")?.color, "#475569");
      assert.equal(batchRes.snapshot.document.elements.find((e) => e.id === "figma-node-2_31")?.color, "#334155");
    });

    it("MoneyGo Pay: CTA hierarchy, preserved payment content, input affordance, semantic codegen, and preservation guard", () => {
      const payDoc = convertFigmaExtractedFrameToEditorDocument({
        fileKey: "MoneyGoPayRender1",
        fileName: "MoneyGo Pay",
        rootNodeId: "0:1",
        rootNodeName: "MoneyGo Pay",
        width: 1440,
        height: 960,
        backgroundColor: "#f3f4f6",
        nodes: [
          { nodeId: "0:1", nodeName: "MoneyGo Pay", nodeType: "FRAME", depth: 0, x: 0, y: 0, width: 1440, height: 960, fills: ["#f3f4f6"], strokes: [] },
          { nodeId: "4:10", parentId: "0:1", nodeName: "Checkout Card", nodeType: "FRAME", depth: 1, x: 460, y: 60, width: 520, height: 840, fills: ["#ffffff"], strokes: ["#e5e7eb"], cornerRadius: 20 },
          { nodeId: "4:20", parentId: "4:10", nodeName: "Payment methods", nodeType: "TEXT", depth: 2, x: 500, y: 100, width: 240, height: 28, fills: ["#111827"], strokes: [], characters: "Payment methods", fontSize: 20, fontWeight: 700, textAlignHorizontal: "LEFT" },
          { nodeId: "4:30", parentId: "4:10", nodeName: "Saved Card Row", nodeType: "FRAME", depth: 2, x: 500, y: 146, width: 440, height: 64, fills: ["#f8fafc"], strokes: ["#e2e8f0"], cornerRadius: 12 },
          { nodeId: "4:31", parentId: "4:30", nodeName: "Card Logo", nodeType: "VECTOR", depth: 3, x: 516, y: 164, width: 36, height: 28, fills: ["#1d4ed8"], strokes: [], isImageAsset: true },
          { nodeId: "4:32", parentId: "4:30", nodeName: "Card Title", nodeType: "TEXT", depth: 3, x: 564, y: 154, width: 220, height: 20, fills: ["#334155"], strokes: [], characters: "Credit / Debit Card", fontSize: 13, fontWeight: 500, textAlignHorizontal: "LEFT" },
          { nodeId: "4:33", parentId: "4:30", nodeName: "Masked Card", nodeType: "TEXT", depth: 3, x: 564, y: 178, width: 240, height: 22, fills: ["#111827"], strokes: [], characters: "HDFC Visa •••• 4821", fontSize: 15, fontWeight: 600, textAlignHorizontal: "LEFT" },
          { nodeId: "4:40", parentId: "4:10", nodeName: "Promo Box", nodeType: "FRAME", depth: 2, x: 500, y: 230, width: 440, height: 48, fills: ["#1e293b"], strokes: [], cornerRadius: 10 },
          { nodeId: "4:41", parentId: "4:40", nodeName: "Promo Text", nodeType: "TEXT", depth: 3, x: 520, y: 244, width: 200, height: 20, fills: ["#cbd5e1"], strokes: [], characters: "Promo Code", fontSize: 14, fontWeight: 400, textAlignHorizontal: "CENTER" },
          { nodeId: "4:50", parentId: "4:10", nodeName: "Cancel Order", nodeType: "FRAME", depth: 2, x: 500, y: 310, width: 200, height: 48, fills: ["#10b981"], strokes: [], cornerRadius: 12 },
          { nodeId: "4:51", parentId: "4:50", nodeName: "Cancel Text", nodeType: "TEXT", depth: 3, x: 540, y: 324, width: 120, height: 20, fills: ["#ffffff"], strokes: [], characters: "Cancel Order", fontSize: 15, fontWeight: 600, textAlignHorizontal: "CENTER" },
          { nodeId: "4:60", parentId: "4:10", nodeName: "Pay Primary", nodeType: "FRAME", depth: 2, x: 740, y: 310, width: 200, height: 48, fills: ["#10b981"], strokes: [], cornerRadius: 12 },
          { nodeId: "4:61", parentId: "4:60", nodeName: "Pay Text", nodeType: "TEXT", depth: 3, x: 790, y: 324, width: 100, height: 20, fills: ["#ffffff"], strokes: [], characters: "Pay ₹2,499", fontSize: 16, fontWeight: 700, textAlignHorizontal: "CENTER" },
        ],
      });

      const vs: RecommendedVisualSystem = {
        id: "vs-checkout-minimal",
        visualDirection: "minimal",
        visualDirectionSummary: "Minimal checkout clarity",
        palette: {
          name: "Minimal",
          background: "#FCFBF7",
          surface: "#FFFFFF",
          textPrimary: "#111622",
          textSecondary: "#4B5563",
          primaryAccent: "#047857",
          primaryAccentText: "#FFFFFF",
          secondaryAccent: "#475569",
          borderSubtle: "#CBD5E1",
          rolesSummary: "Crisp neutral card with emerald primary CTA.",
        },
        typography: {
          recommendedHeadingSize: 24,
          recommendedBodySize: 15,
          recommendedButtonSize: 16,
          headingScaleRatio: 1.4,
          headingWeight: 700,
          bodyWeight: 400,
          hierarchyRule: "Clear heading and CTA scale",
        },
        components: [
          { targetComponent: "cta", borderRadius: 10, padding: 14, minHeightPx: 46 },
          { targetComponent: "button", borderRadius: 10, padding: 14, minHeightPx: 46 },
          { targetComponent: "input", borderRadius: 8, padding: 12, minHeightPx: 44 },
          { targetComponent: "card", borderRadius: 16, padding: 24 },
        ],
        constraintsVerified: {
          minBodyContrastRatio: 4.5,
          minCtaContrastRatio: 4.5,
          minInteractiveHeightPx: 44,
        },
      };

      const compiled = compileVisualSystemPatches(vs, payDoc, []);
      const afterHtml = renderEditorDocumentToHtml(compiled.document, "MoneyGo Pay", {
        baselineDocument: payDoc,
      });

      // Pay ₹2,499 gets primaryAccent (#047857) while Cancel Order is demoted to secondary (#FFFFFF)
      assert.match(afterHtml, /data-element-id="figma-node-4_60"[^>]*background:#047857;color:#ffffff;[^>]*>Pay ₹2,499<\/button>/i);
      assert.match(afterHtml, /data-element-id="figma-node-4_50"[^>]*background:#FFFFFF;[^>]*>Cancel Order<\/button>/i);
      assert.match(afterHtml, /<input type="text" readonly class="gc-figma-input" data-element-id="figma-node-4_40"[^>]*value="Promo Code"[^>]*background:#FFFFFF;[^>]*text-align:left;/);

      // Generated TSX code is semantic, uses actual labels, and never emits "Content Section" or p-[34px]
      const tsx = generateDualPaneReactTailwindCode(compiled.document, "MoneyGo Pay");
      assert.doesNotMatch(tsx, /Content Section/);
      assert.doesNotMatch(tsx, /p-\[\d+px\]/);
      assert.doesNotMatch(tsx, /rounded-\[\d+px\]/);
      assert.match(tsx, /HDFC Visa •••• 4821/);
      assert.match(tsx, /placeholder="Promo Code"/);
    });
  });
});
