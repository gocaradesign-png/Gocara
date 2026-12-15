import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditIssue } from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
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
});
