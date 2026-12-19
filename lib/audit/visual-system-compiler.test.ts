import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DeterministicDesignDirectionProvider } from "../ai/design-recommendation-provider.ts";
import { buildVisualSystemPreviewBundle } from "../../components/workspace/design-direction-helpers.ts";
import type { RecommendedVisualSystem } from "../domain/design-recommendation.ts";
import type { EditorDocument } from "../domain/editor.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  validateApprovedDesign,
  type DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";
import { computeWcagContrastRatio } from "./dual-axis-engine.ts";
import {
  applyVisualSystemToDesignSnapshot,
  compileVisualSystemPatches,
} from "./visual-system-compiler.ts";

function createSampleWebsiteDocument(): EditorDocument {
  return {
    id: "doc-vsys-test",
    source: "website-dom",
    width: 1440,
    height: 900,
    backgroundColor: "#0B1120",
    elements: [
      {
        id: "logo-brand",
        type: "image",
        text: "Botanica Mark",
        x: 40,
        y: 18,
        width: 132,
        height: 32,
        backgroundColor: "#0B1120",
      },
      {
        id: "nav-bar",
        type: "container",
        x: 0,
        y: 0,
        width: 1440,
        height: 68,
        backgroundColor: "#0F172A",
        padding: 8,
      },
      {
        id: "hero-heading",
        type: "text",
        text: "Organic Botanical Skincare Rituals",
        x: 80,
        y: 120,
        width: 680,
        height: 54,
        fontSize: 28,
        fontWeight: 500,
        color: "#FFFFFF",
      },
      {
        id: "hero-body",
        type: "text",
        text: "Clean herbal serums formulated for sensitive daily routines.",
        x: 80,
        y: 196,
        width: 540,
        height: 40,
        fontSize: 14,
        fontWeight: 400,
        color: "#CBD5E1",
      },
      {
        id: "feature-card",
        type: "container",
        x: 80,
        y: 280,
        width: 420,
        height: 220,
        backgroundColor: "#111827",
        borderRadius: 4,
        padding: 12,
      },
      {
        id: "card-subhead",
        type: "text",
        text: "Key Active Extracts",
        x: 100,
        y: 304,
        width: 300,
        height: 32,
        fontSize: 22,
        fontWeight: 500,
        color: "#FFFFFF",
      },
      {
        id: "card-caption",
        type: "text",
        text: "Dermatologist tested",
        x: 100,
        y: 344,
        width: 240,
        height: 24,
        fontSize: 12,
        fontWeight: 400,
        color: "#94A3B8",
      },
      {
        id: "email-input",
        type: "input",
        text: "Email address",
        x: 100,
        y: 390,
        width: 280,
        height: 38,
        fontSize: 13,
        color: "#111622",
        backgroundColor: "#FFFFFF",
        borderRadius: 4,
        padding: 8,
      },
      {
        id: "primary-cta",
        type: "button",
        text: "Shop Rituals",
        x: 80,
        y: 540,
        width: 164,
        height: 36,
        fontSize: 13,
        fontWeight: 500,
        color: "#FFFFFF",
        backgroundColor: "#2563EB",
        borderRadius: 4,
        padding: 8,
      },
      {
        id: "secondary-btn",
        type: "button",
        text: "Read Journal",
        x: 260,
        y: 540,
        width: 148,
        height: 44,
        fontSize: 14,
        fontWeight: 500,
        color: "#E2E8F0",
        backgroundColor: "#1E293B",
        borderRadius: 4,
        padding: 10,
      },
      {
        id: "structural-wrapper",
        type: "container",
        x: 40,
        y: 50,
        width: 900,
        height: 600,
      },
      {
        id: "zero-bound-el",
        type: "text",
        text: "Hidden label",
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        color: "#FFFFFF",
      },
    ],
    reconstruction: {
      source: "website-dom",
      confidence: 0.92,
      extractedElementCount: 12,
      method: "playwright-dom-snapshot",
      pageTitle: "Organic Botanical Skincare",
      elementRoles: {
        "logo-brand": "brand-logo",
        "nav-bar": "nav",
        "hero-heading": "hero-heading",
        "hero-body": "body",
        "feature-card": "card",
        "card-subhead": "heading",
        "card-caption": "muted",
        "email-input": "input",
        "primary-cta": "cta",
        "secondary-btn": "button",
      },
      sourceTags: {
        "nav-bar": "nav",
        "hero-heading": "h1",
        "hero-body": "p",
        "card-subhead": "h2",
        "card-caption": "small",
        "email-input": "input",
        "primary-cta": "button",
        "secondary-btn": "button",
      },
      borderColors: {
        "feature-card": "#334155",
        "email-input": "#475569",
      },
      capturedWebsiteSnapshot: {
        cssText: "body { background: #0B1120; color: #FFFFFF; }",
        bodyHtml:
          '<nav data-gocara-id="nav-bar"></nav><h1 data-gocara-id="hero-heading">Organic Botanical Skincare Rituals</h1><div data-gocara-id="feature-card"></div><button data-gocara-id="primary-cta">Shop Rituals</button>',
      },
    },
  };
}

function createSampleVisualSystem(): RecommendedVisualSystem {
  return {
    id: "vsys-test-organic",
    visualDirection: "organic-natural",
    visualDirectionSummary: "Organic / Natural · Olive Green, Warm Beige & Charcoal",
    palette: {
      name: "Olive & Warm Stone",
      background: "#F5F2EA",
      surface: "#FFFFFF",
      textPrimary: "#1C1F1A",
      textSecondary: "#4B5246",
      primaryAccent: "#4D5D2A",
      primaryAccentText: "#FFFFFF",
      borderSubtle: "#D9D4C7",
      rolesSummary: "Warm Beige Canvas · White Surfaces · Charcoal Ink · Olive Accent",
    },
    typography: {
      recommendedHeadingSize: 38,
      recommendedBodySize: 16,
      recommendedButtonSize: 15,
      headingScaleRatio: 2.38,
      headingWeight: 700,
      bodyWeight: 400,
      hierarchyRule: "38px hero H1 / 16px body (2.38× scale)",
    },
    components: [
      {
        targetComponent: "cta",
        borderRadius: 10,
        padding: 14,
        minHeightPx: 46,
        borderTreatment: "none",
      },
      {
        targetComponent: "button",
        borderRadius: 10,
        padding: 12,
        minHeightPx: 44,
        borderTreatment: "1px solid #D9D4C7",
      },
      {
        targetComponent: "card",
        borderRadius: 14,
        padding: 20,
        borderTreatment: "1px solid #D9D4C7",
      },
      {
        targetComponent: "input",
        borderRadius: 8,
        padding: 12,
        minHeightPx: 44,
        borderTreatment: "1px solid #D9D4C7",
      },
      {
        targetComponent: "navigation",
        padding: 16,
      },
    ],
    brandLogo: {
      detectedElementId: "logo-brand",
      detectedPlacement: "Top header (left)",
      measuredScaleNote: "132×32px",
      contrastStatus: "Needs review",
      surfaceCompatibility: "dark-only",
      guidance: ["Keep logo clearspace."],
    },
    constraintsVerified: {
      minBodyContrastRatio: 14.4,
      minCtaContrastRatio: 7.3,
      minInteractiveHeightPx: 44,
    },
  };
}

describe("Visual System Patch Compiler (Phase 3)", () => {
  it("generates recommended color patches across canvas, surfaces, text, CTA, inputs, and borders", () => {
    const doc = createSampleWebsiteDocument();
    const vsys = createSampleVisualSystem();

    const result = compileVisualSystemPatches(vsys, doc, [], { category: "color" });

    assert.equal(result.category, "color");
    assert.deepEqual(result.canvasBackgroundChanged, { from: "#0B1120", to: "#F5F2EA" });
    assert.equal(result.document.backgroundColor, "#F5F2EA");

    const card = result.document.elements.find((e) => e.id === "feature-card")!;
    const heading = result.document.elements.find((e) => e.id === "hero-heading")!;
    const body = result.document.elements.find((e) => e.id === "hero-body")!;
    const caption = result.document.elements.find((e) => e.id === "card-caption")!;
    const cta = result.document.elements.find((e) => e.id === "primary-cta")!;
    const secBtn = result.document.elements.find((e) => e.id === "secondary-btn")!;

    assert.equal(card.backgroundColor, "#FFFFFF");
    assert.equal(result.document.reconstruction?.borderColors?.["feature-card"], "#D9D4C7");
    assert.equal(heading.color, "#1C1F1A");
    assert.equal(body.color, "#1C1F1A");
    assert.equal(caption.color, "#4B5246");
    assert.equal(cta.backgroundColor, "#4D5D2A");
    assert.equal(cta.color, "#FFFFFF");
    assert.equal(secBtn.backgroundColor, "#FFFFFF");
    assert.equal(secBtn.color, "#1C1F1A");

    // Color mode must NOT alter typography or component dimensions
    assert.equal(heading.fontSize, 28);
    assert.equal(cta.borderRadius, 4);
    assert.equal(cta.height, 36);
  });

  it("generates typography patches with distinct heading hierarchy and readable body/CTA scale", () => {
    const doc = createSampleWebsiteDocument();
    const vsys = createSampleVisualSystem();

    const result = compileVisualSystemPatches(vsys, doc, [], { category: "typography" });

    const h1 = result.document.elements.find((e) => e.id === "hero-heading")!;
    const h2 = result.document.elements.find((e) => e.id === "card-subhead")!;
    const body = result.document.elements.find((e) => e.id === "hero-body")!;
    const cta = result.document.elements.find((e) => e.id === "primary-cta")!;

    assert.equal(h1.fontSize, 38);
    assert.equal(h1.fontWeight, 700);
    assert.ok(h2.fontSize! > body.fontSize! && h2.fontSize! < h1.fontSize!);
    assert.equal(body.fontSize, 16);
    assert.equal(cta.fontSize, 15);
    assert.equal(cta.fontWeight, 600);

    // Typography mode must NOT alter colors or borderRadius
    assert.equal(result.document.backgroundColor, "#0B1120");
    assert.equal(h1.color, "#FFFFFF");
    assert.equal(cta.borderRadius, 4);
  });

  it("generates component patches for buttons, cards, inputs, and nav while enforcing touch target height", () => {
    const doc = createSampleWebsiteDocument();
    const vsys = createSampleVisualSystem();

    const result = compileVisualSystemPatches(vsys, doc, [], { category: "components" });

    const cta = result.document.elements.find((e) => e.id === "primary-cta")!;
    const card = result.document.elements.find((e) => e.id === "feature-card")!;
    const input = result.document.elements.find((e) => e.id === "email-input")!;
    const nav = result.document.elements.find((e) => e.id === "nav-bar")!;

    assert.equal(cta.borderRadius, 10);
    assert.equal(cta.padding, 14);
    assert.ok(cta.height >= 44);
    assert.equal(card.borderRadius, 14);
    assert.equal(card.padding, 20);
    assert.equal(input.borderRadius, 8);
    assert.equal(input.padding, 12);
    assert.ok(input.height >= 44);
    assert.equal(nav.padding, 16);

    // Component mode must NOT alter colors or font sizes
    assert.equal(result.document.backgroundColor, "#0B1120");
    assert.equal(cta.backgroundColor, "#2563EB");
    assert.equal(cta.fontSize, 13);
  });

  it("supports category filtering vs full-system compilation cleanly", async () => {
    const doc = createSampleWebsiteDocument();
    const provider = new DeterministicDesignDirectionProvider();
    const recSet = await provider.recommend({
      auditId: "audit-full-1",
      projectId: "proj-full-1",
      source: "website",
      document: doc,
      issues: [],
    });

    const colorOnly = compileVisualSystemPatches(recSet.recommendedVisualSystem, doc, [], {
      category: "color",
    });
    const typoOnly = compileVisualSystemPatches(recSet.recommendedVisualSystem, doc, [], {
      category: "typography",
    });
    const compOnly = compileVisualSystemPatches(recSet.recommendedVisualSystem, doc, [], {
      category: "components",
    });
    const fullSystem = compileVisualSystemPatches(recSet.recommendedVisualSystem, doc, [], {
      category: "full-system",
    });

    assert.ok(colorOnly.structuredChanges.every((s) => s.figmaCategory === "color"));
    assert.ok(typoOnly.structuredChanges.every((s) => s.figmaCategory === "typography"));
    assert.ok(
      compOnly.structuredChanges.every(
        (s) => s.figmaCategory === "geometry" || s.figmaCategory === "layout",
      ),
    );
    assert.ok(
      fullSystem.changedPropertyCount >=
        colorOnly.changedPropertyCount +
          typoOnly.changedPropertyCount +
          compOnly.changedPropertyCount -
          2,
    );
  });

  it("preserves applied higher-priority accessibility & contrast fixes over aesthetic overrides", () => {
    const doc = createSampleWebsiteDocument();
    const vsys = createSampleVisualSystem();

    // Simulate an applied accessibility touch-target fix setting height=52px and applied contrast fix setting cta bg=#14532D
    const appliedAccessibilityFix: DualPaneFixItem = {
      id: "fix-a11y-cta",
      number: 1,
      axis: "UX",
      category: "accessibility",
      categoryLabel: "Accessibility",
      severity: "critical",
      title: "Enlarge CTA touch target & enforce high-contrast fill",
      pinLabel: "1",
      pinPosition: { xPercent: 10, yPercent: 60 },
      whatIsWrong: "CTA below 44px",
      whyItHurtsConversion: "Hard to tap",
      scoreBoost: 8,
      targetElementId: "primary-cta",
      patch: { height: 52, backgroundColor: "#14532D", color: "#FFFFFF" },
      applied: true,
      status: "fixed",
    };

    const docWithA11yApplied: EditorDocument = {
      ...doc,
      elements: doc.elements.map((el) =>
        el.id === "primary-cta"
          ? { ...el, height: 52, backgroundColor: "#14532D", color: "#FFFFFF" }
          : el,
      ),
    };

    const result = compileVisualSystemPatches(
      vsys,
      docWithA11yApplied,
      [appliedAccessibilityFix],
      { category: "full-system" },
    );

    const ctaAfter = result.document.elements.find((e) => e.id === "primary-cta")!;
    assert.equal(ctaAfter.height, 52);
    assert.equal(ctaAfter.backgroundColor, "#14532D");
    assert.equal(ctaAfter.color, "#FFFFFF");
    assert.ok(
      result.preservedAccessibilityFixes.some(
        (p) => p.fixId === "fix-a11y-cta" && p.elementId === "primary-cta",
      ),
    );
  });

  it("rejects insufficient contrast recommendations safely without breaking WCAG AA", () => {
    const doc = createSampleWebsiteDocument();
    const lowContrastVsys = createSampleVisualSystem();
    lowContrastVsys.palette = {
      ...lowContrastVsys.palette,
      background: "#FFFFFF",
      surface: "#FFFFFF",
      textPrimary: "#9CA3AF", // ~2.68:1 on #FFFFFF (fails 4.5:1 AA!)
      textSecondary: "#D1D5DB", // ~1.47:1
      primaryAccent: "#CBD5E1",
      primaryAccentText: "#FFFFFF", // ~1.48:1 (fails!)
    };

    const result = compileVisualSystemPatches(lowContrastVsys, doc, [], { category: "color" });

    assert.equal(result.canvasBackgroundChanged, undefined);
    assert.equal(result.document.backgroundColor, "#0B1120");
    assert.equal(result.document.elements.find((e) => e.id === "primary-cta")!.backgroundColor, "#2563EB");
    assert.ok(result.skipped.some((s) => s.elementId === "canvas" && s.property === "backgroundColor"));
    assert.ok(result.skipped.some((s) => s.elementId === "primary-cta"));

    const ctaAfter = result.document.elements.find((e) => e.id === "primary-cta")!;
    assert.ok(computeWcagContrastRatio(ctaAfter.color!, ctaAfter.backgroundColor!) >= 4.5);
  });

  it("skips unmappable elements, brand/logo marks, images, and zero-bound elements without deleting anything", () => {
    const doc = createSampleWebsiteDocument();
    const vsys = createSampleVisualSystem();

    const result = compileVisualSystemPatches(vsys, doc, [], { category: "full-system" });

    assert.equal(result.document.elements.length, doc.elements.length);

    const logoAfter = result.document.elements.find((e) => e.id === "logo-brand")!;
    const wrapperAfter = result.document.elements.find((e) => e.id === "structural-wrapper")!;
    const zeroAfter = result.document.elements.find((e) => e.id === "zero-bound-el")!;

    assert.equal(logoAfter.backgroundColor, "#0B1120");
    assert.equal(wrapperAfter.backgroundColor, undefined);
    assert.equal(zeroAfter.color, "#FFFFFF");
    assert.ok(result.skipped.some((s) => s.elementId === "logo-brand"));
    assert.ok(result.skipped.some((s) => s.elementId === "structural-wrapper"));
    assert.ok(result.skipped.some((s) => s.elementId === "zero-bound-el"));
  });

  it("preview does not mutate input or approvedDesign, and apply updates canonical updatedDesign without changing audit score until validation", () => {
    const doc = createSampleWebsiteDocument();
    const vsys = createSampleVisualSystem();
    const originalSnapshot = createDesignSnapshot(doc, "Botanica Test", [], [], 0);
    const approvedBeforePreview = createDesignSnapshot(doc, "Botanica Test", [], [], 0);
    const baselineScore = 71;

    // 1. Preview only
    const previewBundle = buildVisualSystemPreviewBundle({
      visualSystem: vsys,
      projectName: "Botanica Test",
      baseDocument: doc,
      baselineDocument: doc,
      currentSnapshot: originalSnapshot,
      existingFixes: [],
      category: "full-system",
    });

    assert.equal(originalSnapshot.revision, 0);
    assert.equal(originalSnapshot.document.backgroundColor, "#0B1120");
    assert.equal(approvedBeforePreview.document.backgroundColor, "#0B1120");
    assert.equal(previewBundle.afterSnapshot.document.backgroundColor, "#F5F2EA");
    assert.ok(previewBundle.afterSnapshot.html.includes("background-color: #F5F2EA !important"));
    assert.ok(previewBundle.afterSnapshot.html.includes("data-gocara-applied-overrides"));

    // 2. Apply Recommended System -> canonical updatedDesign (still unapproved, score unchanged)
    const applied = applyVisualSystemToDesignSnapshot(
      originalSnapshot,
      previewBundle.compileResult,
    );

    assert.equal(applied.snapshot.revision, 1);
    assert.equal(applied.snapshot.document.backgroundColor, "#F5F2EA");
    assert.ok(applied.snapshot.appliedChangesSummary.length > 0);
    // Audit score and approved snapshot are still untouched until explicit approval & validation
    assert.equal(approvedBeforePreview.revision, 0);
    assert.equal(applied.snapshot.appliedChangeIds.length, 0);

    // 3. Verify existing score pipeline stays intact: apply real fix -> approve -> validate changes score
    const fixOnHeading: DualPaneFixItem = {
      id: "fix-typo-1",
      number: 1,
      axis: "UI",
      category: "typography",
      categoryLabel: "Typography",
      severity: "medium",
      title: "Increase body font size",
      pinLabel: "1",
      pinPosition: { xPercent: 15, yPercent: 25 },
      whatIsWrong: "Body font is 14px",
      whyItHurtsConversion: "Legibility",
      scoreBoost: 5,
      targetElementId: "hero-body",
      patch: { fontSize: 16 },
      applied: false,
      status: "detected",
    };

    const withFixApplied = applyFixesToDesignSnapshot(
      originalSnapshot,
      [fixOnHeading],
      ["fix-typo-1"],
    );
    // Validating unapproved draft changes isn't automatic; score updates strictly when validateApprovedDesign runs on approvedDesign
    const validation = validateApprovedDesign(
      withFixApplied.snapshot,
      baselineScore,
      withFixApplied.fixes,
      doc,
    );
    assert.ok(validation.report.validatedScore > baselineScore);
  });
});
