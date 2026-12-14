import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AuditIssue } from "../domain/audit.ts";
import {
  applyFixesToDesignSnapshot,
  applyOneClickFix,
  buildDualPaneFixesFromAudit,
  computeContrastRatio,
  computeDocumentElementDiffs,
  createDesignSnapshot,
  createSampleDemoBundle,
  generateDualPaneReactTailwindCode,
  renderEditorDocumentToHtml,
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
});
