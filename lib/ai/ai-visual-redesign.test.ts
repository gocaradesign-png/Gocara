import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAiRedesignPreviewSnapshots } from "../../components/workspace/design-direction-helpers.ts";
import type { AiVisualRedesignRequest, ProposedAiRedesignChange } from "../domain/ai-visual-redesign.ts";
import type { RecommendedVisualSystem } from "../domain/design-recommendation.ts";
import type { EditorDocument } from "../domain/editor.ts";
import {
  createDesignSnapshot,
  validateApprovedDesign,
  type DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";
import {
  applyAiRedesignChangesToSnapshot,
  buildDocumentFromSelectedAiChanges,
  planAiVisualRedesign,
} from "./ai-visual-redesign-planner.ts";
import {
  DeterministicVisualRedesignPlannerProvider,
  OpenAiVisualRedesignPlannerProvider,
} from "./ai-visual-redesign-provider.ts";
import {
  AiVisualRedesignValidationError,
  validateAiVisualRedesignRequest,
} from "./ai-visual-redesign-validator.ts";

function createTestDocument(): EditorDocument {
  return {
    id: "doc-phase6-ai",
    source: "website-dom",
    width: 1440,
    height: 900,
    backgroundColor: "#0B1120",
    elements: [
      {
        id: "brand-logo",
        type: "image",
        text: "Verdant Mark",
        x: 40,
        y: 20,
        width: 120,
        height: 32,
        backgroundColor: "#0B1120",
      },
      {
        id: "hero-h1",
        type: "text",
        text: "Botanical Formulation Lab",
        x: 64,
        y: 120,
        width: 600,
        height: 48,
        fontSize: 28,
        fontWeight: 700,
        color: "#FFFFFF",
      },
      {
        id: "hero-body",
        type: "text",
        text: "Calm daily care crafted cleanly.",
        x: 64,
        y: 188,
        width: 500,
        height: 36,
        fontSize: 13,
        fontWeight: 400,
        // Failing contrast against #0B1120 (~1.96:1)
        color: "#334155",
      },
      {
        id: "cta-primary",
        type: "button",
        text: "Explore Formulations",
        x: 64,
        y: 256,
        width: 180,
        height: 36, // Below 44px touch target
        fontSize: 14,
        fontWeight: 500,
        color: "#FFFFFF",
        backgroundColor: "#2563EB",
        borderRadius: 6,
        padding: 10,
      },
    ],
    reconstruction: {
      source: "website-dom",
      confidence: 0.92,
      extractedElementCount: 4,
      method: "playwright-dom-snapshot",
      elementRoles: {
        "brand-logo": "brand-logo",
        "hero-h1": "hero-heading",
        "hero-body": "body",
        "cta-primary": "cta",
      },
      borderColors: {},
    },
  };
}

function createOrganicVisualSystem(): RecommendedVisualSystem {
  return {
    id: "vsys-organic-phase6",
    visualDirection: "organic-natural",
    visualDirectionSummary: "Organic / Natural · Olive Green + Beige + Charcoal",
    palette: {
      name: "Olive & Warm Stone",
      background: "#F5F2EA",
      surface: "#FFFFFF",
      textPrimary: "#1C1F1D",
      textSecondary: "#4B5246",
      primaryAccent: "#4D5D2A",
      primaryAccentText: "#FFFFFF",
      borderSubtle: "#E2DDD0",
      rolesSummary: "Olive Green + Beige + Charcoal",
    },
    typography: {
      recommendedHeadingSize: 36,
      recommendedBodySize: 16,
      recommendedButtonSize: 15,
      headingScaleRatio: 2.25,
      headingWeight: 600,
      bodyWeight: 400,
      hierarchyRule: "36px heading -> 16px body",
    },
    components: [
      { targetComponent: "cta", borderRadius: 12, padding: 14, minHeightPx: 46 },
    ],
    brandLogo: {
      detectedElementId: "brand-logo",
      detectedPlacement: "Header",
      measuredScaleNote: "120x32px",
      contrastStatus: "Needs review",
      surfaceCompatibility: "dark-only",
      guidance: ["Keep clearspace."],
    },
    constraintsVerified: {
      minBodyContrastRatio: 14.4,
      minCtaContrastRatio: 7.3,
      minInteractiveHeightPx: 46,
    },
  };
}

function createBaseRequest(overrides?: Partial<AiVisualRedesignRequest>): AiVisualRedesignRequest {
  const doc = createTestDocument();
  const vsys = createOrganicVisualSystem();
  return {
    projectId: "proj-p6",
    auditId: "audit-p6",
    inputType: "website",
    document: doc,
    issues: [
      {
        id: "iss-contrast-1",
        auditId: "audit-p6",
        axis: "UI",
        category: "color-contrast",
        severity: "high",
        title: "Body copy below WCAG AA",
        summary: "Low contrast",
        problem: "Contrast 1.96:1",
        whyItMatters: "Readability",
        evidence: { elementId: "hero-body" },
        createdAt: "2026-12-18T10:00:00.000Z",
      },
    ],
    selectedVisualSystem: vsys,
    selectedDirection: {
      alternativeId: "alt-organic",
      label: "Organic / Natural",
      archetype: "organic-natural",
      paletteRolesSummary: vsys.palette.rolesSummary,
    },
    designGoals: [],
    existingFixes: [
      {
        id: "iss-contrast-1",
        number: 1,
        axis: "UI",
        category: "color-contrast",
        categoryLabel: "Color Contrast",
        severity: "high",
        title: "Body copy below WCAG AA",
        pinLabel: "1",
        pinPosition: { xPercent: 18, yPercent: 22 },
        whatIsWrong: "Low contrast",
        whyItHurtsConversion: "Readability",
        scoreBoost: 8,
        targetElementId: "hero-body",
        patch: { color: "#1C1F1D" },
        applied: false,
        status: "detected",
      },
      {
        id: "iss-cta-height-2",
        number: 2,
        axis: "UX",
        category: "accessibility",
        categoryLabel: "Touch Target",
        severity: "critical",
        title: "CTA below 44px height",
        pinLabel: "2",
        pinPosition: { xPercent: 14, yPercent: 30 },
        whatIsWrong: "36px height",
        whyItHurtsConversion: "Hard to tap",
        scoreBoost: 10,
        targetElementId: "cta-primary",
        patch: { height: 46 },
        applied: false,
        status: "detected",
      },
    ],
    accessibilityConstraints: {
      minBodyContrastRatio: 4.5,
      minCtaContrastRatio: 4.5,
      minInteractiveHeightPx: 44,
      minReadableFontPx: 14,
    },
    pageMetadata: {
      projectName: "Botanical Lab",
      width: 1440,
      height: 900,
    },
    ...overrides,
  };
}

describe("Phase 6: AI Visual Redesign Planner, Safeguards, Fallback & Score Integrity", () => {
  it("1. validates structured AI proposals and rejects invalid targets, unsafe properties, off-direction colors, bad WCAG contrast, and tiny heights", () => {
    const req = createBaseRequest();
    const mixedProposals: ProposedAiRedesignChange[] = [
      // Valid canvas color matching selected Organic palette
      {
        id: "ok-canvas",
        category: "color",
        targetElementId: "document-canvas",
        property: "backgroundColor",
        after: "#F5F2EA",
        reason: "Organic warm beige background aligned with chosen direction.",
        confidence: 0.9,
      },
      // Valid dark text on warm beige (14.4:1 contrast)
      {
        id: "ok-body-color",
        category: "accessibility",
        targetElementId: "hero-body",
        property: "color",
        after: "#1C1F1D",
        reason: "Raises body contrast to WCAG AAA against #F5F2EA.",
        relatedIssueId: "iss-contrast-1",
        confidence: 0.95,
      },
      // Valid heading & CTA height/radius
      {
        id: "ok-h1-color",
        category: "color",
        targetElementId: "hero-h1",
        property: "color",
        after: "#1C1F1D",
        reason: "Maintains >= 4.5:1 contrast on light canvas.",
        confidence: 0.9,
      },
      {
        id: "ok-cta-height",
        category: "accessibility",
        targetElementId: "cta-primary",
        property: "height",
        after: 46,
        reason: "Satisfies >= 44px minimum touch envelope.",
        confidence: 0.94,
      },
      {
        id: "ok-cta-radius",
        category: "component",
        targetElementId: "cta-primary",
        property: "borderRadius",
        after: 12,
        reason: "Aligns with component direction radius.",
        confidence: 0.85,
      },
      // INVALID 1: nonexistent target ID
      {
        id: "bad-target",
        category: "component",
        targetElementId: "invented-card-99",
        property: "borderRadius",
        after: 12,
        reason: "Add rounded corners.",
        confidence: 0.8,
      },
      // INVALID 2: image/brand-logo target (must be preserved)
      {
        id: "bad-logo",
        category: "branding",
        targetElementId: "brand-logo",
        property: "backgroundColor",
        after: "#4D5D2A",
        reason: "Recolor logo box.",
        confidence: 0.8,
      },
      // INVALID 3: unsafe property ("text" rewrite / HTML injection attempt)
      {
        id: "bad-prop",
        category: "layout",
        targetElementId: "hero-h1",
        property: "text",
        after: "<script>alert(1)</script>Buy Now!",
        reason: "Rewrite copy.",
        confidence: 0.8,
      },
      // INVALID 4: arbitrary color outside selected visual direction palette
      {
        id: "bad-direction-color",
        category: "color",
        targetElementId: "cta-primary",
        property: "backgroundColor",
        after: "#FF00FF",
        reason: "Try neon magenta CTA.",
        confidence: 0.7,
      },
      // INVALID 5: undersized touch target (< 44px)
      {
        id: "bad-small-btn",
        category: "component",
        targetElementId: "cta-primary",
        property: "height",
        after: 30,
        reason: "Compact button.",
        confidence: 0.6,
      },
      // INVALID 6: failing WCAG contrast (light color #F5F2EA text on #F5F2EA ground -> 1.0:1!)
      {
        id: "bad-wcag",
        category: "color",
        targetElementId: "hero-h1",
        property: "color",
        after: "#F5F2EA",
        reason: "Low-contrast aesthetic test.",
        confidence: 0.5,
      },
    ];

    const plan = planAiVisualRedesign({
      request: req,
      rawProposals: mixedProposals,
      providerMeta: {
        id: "openai-visual-redesign-planner",
        mode: "openai-structured",
        usedFallback: false,
      },
    });

    const acceptedIds = plan.acceptedChanges.map((c) => c.id);
    const rejectedIds = plan.rejectedChanges.map((c) => c.id);

    assert.deepEqual(
      acceptedIds.sort(),
      ["ok-body-color", "ok-canvas", "ok-cta-height", "ok-cta-radius", "ok-h1-color"].sort(),
    );
    assert.ok(rejectedIds.includes("bad-target"));
    assert.ok(rejectedIds.includes("bad-logo"));
    assert.ok(rejectedIds.includes("bad-prop"));
    assert.ok(rejectedIds.includes("bad-direction-color"));
    assert.ok(rejectedIds.includes("bad-small-btn"));
    assert.ok(rejectedIds.includes("bad-wcag"));
    assert.equal(plan.provider.warningMessage, "Some AI suggestions could not be safely applied.");
  });

  it("2. enforces conflict protection & priority order so existing applied accessibility fixes win", () => {
    const appliedLockFix: DualPaneFixItem = {
      id: "iss-cta-locked",
      number: 1,
      axis: "UX",
      category: "accessibility",
      categoryLabel: "Accessibility",
      severity: "critical",
      title: "Protected CTA dimensions & contrast",
      pinLabel: "1",
      pinPosition: { xPercent: 10, yPercent: 25 },
      whatIsWrong: "Undersized button",
      whyItHurtsConversion: "Usability",
      scoreBoost: 10,
      targetElementId: "cta-primary",
      patch: { height: 50, backgroundColor: "#4D5D2A", color: "#FFFFFF" },
      applied: true,
      status: "fixed",
    };

    const req = createBaseRequest({
      existingFixes: [appliedLockFix],
      document: {
        ...createTestDocument(),
        elements: createTestDocument().elements.map((e) =>
          e.id === "cta-primary" ? { ...e, height: 50, backgroundColor: "#4D5D2A" } : e,
        ),
      },
    });

    const plan = planAiVisualRedesign({
      request: req,
      rawProposals: [
        {
          id: "attempt-override-height",
          category: "component",
          targetElementId: "cta-primary",
          property: "height",
          after: 44,
          reason: "Standardize CTA height to 44px.",
          confidence: 0.85,
        },
      ],
      providerMeta: { id: "test-ai", mode: "openai-structured", usedFallback: false },
    });

    assert.equal(plan.acceptedChanges.length, 0);
    assert.equal(plan.rejectedChanges[0]?.id, "attempt-override-height");
    assert.match(plan.rejectedChanges[0]?.rejectionReason ?? "", /applied fix/i);
  });

  it("3. user-kept changes only enter preview & updatedDesign cleanly while rejected changes are excluded and score stays untouched", () => {
    const req = createBaseRequest();
    const doc = req.document;
    const originalSnapshot = createDesignSnapshot(doc, "Botanical Lab", [], [], 0);
    const baselineScore = 64;

    const plan = planAiVisualRedesign({
      request: req,
      rawProposals: [
        {
          id: "c1-canvas",
          category: "color",
          targetElementId: "document-canvas",
          property: "backgroundColor",
          after: "#F5F2EA",
          reason: "Beige background",
          confidence: 0.9,
        },
        {
          id: "c1b-h1-color",
          category: "color",
          targetElementId: "hero-h1",
          property: "color",
          after: "#1C1F1D",
          reason: "Keep dark heading contrast on beige ground",
          confidence: 0.92,
        },
        {
          id: "c2-body-color",
          category: "accessibility",
          targetElementId: "hero-body",
          property: "color",
          after: "#1C1F1D",
          reason: "Fix WCAG contrast",
          confidence: 0.95,
        },
        {
          id: "c3-cta-radius",
          category: "component",
          targetElementId: "cta-primary",
          property: "borderRadius",
          after: 12,
          reason: "Round CTA button",
          confidence: 0.85,
        },
      ],
      providerMeta: { id: "test-ai", mode: "openai-structured", usedFallback: false },
    });

    // User rejects c3-cta-radius and keeps only the contrast/canvas changes
    const keptIds = new Set(["c1-canvas", "c1b-h1-color", "c2-body-color"]);
    const preview = buildAiRedesignPreviewSnapshots({
      projectName: "Botanical Lab",
      baseDocument: doc,
      baselineDocument: doc,
      currentSnapshot: originalSnapshot,
      acceptedChanges: plan.acceptedChanges,
      keptChangeIds: keptIds,
    });

    assert.equal(originalSnapshot.document.backgroundColor, "#0B1120");
    assert.equal(preview.afterSnapshot.document.backgroundColor, "#F5F2EA");
    assert.equal(
      preview.afterSnapshot.document.elements.find((e) => e.id === "cta-primary")?.borderRadius,
      6, // c3-cta-radius was rejected so radius remained untouched
    );

    // Apply Selected Changes -> canonical updatedDesign, score unchanged until Validate
    const applied = applyAiRedesignChangesToSnapshot(
      originalSnapshot,
      preview.keptChanges,
      plan.selectedDirectionLabel,
    );
    assert.equal(applied.appliedCount, 3);
    assert.equal(applied.snapshot.revision, 1);
    assert.equal(applied.snapshot.document.backgroundColor, "#F5F2EA");

    // Verify re-audit measures resulting design: c2 fixed contrast issue, c2 CTA height stayed 36px (still unresolved)
    const validation = validateApprovedDesign(
      applied.snapshot,
      baselineScore,
      req.existingFixes,
      doc,
    );
    assert.equal(validation.report.validationFailed, false);
    assert.ok(validation.report.resolvedIssueIds.includes("iss-contrast-1"));
    assert.ok(!validation.report.resolvedIssueIds.includes("iss-cta-height-2"));
    assert.equal(validation.report.validatedScore, baselineScore + 8);
  });

  it("4. non-issue-resolving AI redesign changes do NOT inflate audit score after Validate & Re-audit", () => {
    const req = createBaseRequest({
      existingFixes: [
        {
          id: "iss-copy-only",
          number: 1,
          axis: "UX",
          category: "cta-clarity",
          categoryLabel: "CTA Clarity",
          severity: "high",
          title: "Improve button copy clarity",
          pinLabel: "1",
          pinPosition: { xPercent: 14, yPercent: 30 },
          whatIsWrong: "Generic label",
          whyItHurtsConversion: "Conversion",
          scoreBoost: 9,
          targetElementId: "cta-primary",
          patch: { text: "Book Botanical Consult" },
          applied: false,
          status: "detected",
        },
      ],
    });
    const originalSnapshot = createDesignSnapshot(req.document, "No Score Lift", [], [], 0);
    const plan = planAiVisualRedesign({
      request: req,
      rawProposals: [
        {
          id: "c-radius-only",
          category: "component",
          targetElementId: "cta-primary",
          property: "borderRadius",
          after: 12,
          reason: "Smooth corner token",
          confidence: 0.85,
        },
      ],
      providerMeta: { id: "test-ai", mode: "openai-structured", usedFallback: false },
    });

    const applied = applyAiRedesignChangesToSnapshot(
      originalSnapshot,
      plan.acceptedChanges,
      plan.selectedDirectionLabel,
    );
    const validation = validateApprovedDesign(
      applied.snapshot,
      70,
      req.existingFixes,
      req.document,
    );
    assert.equal(validation.report.resolvedIssueIds.length, 0);
    assert.equal(validation.report.validatedScore, 70);
  });

  it("5. gracefully falls back to deterministic planner when OpenAI is unavailable or returns malformed JSON", async () => {
    const req = createBaseRequest();

    // A. Pure deterministic provider
    const detProvider = new DeterministicVisualRedesignPlannerProvider();
    const detPlan = await detProvider.planRedesign(req);
    assert.equal(detPlan.provider.mode, "deterministic-fallback");
    assert.ok(detPlan.acceptedChanges.length > 0);
    assert.equal(detPlan.redesignedDocument.backgroundColor, "#F5F2EA");

    // B. OpenAI network error -> falls back without throwing
    const errorOpenAi = new OpenAiVisualRedesignPlannerProvider("sk-test", "gpt-4.1-mini", async () => {
      throw new Error("503 Service Unavailable");
    });
    const recoveredPlan = await errorOpenAi.planRedesign(req);
    assert.equal(recoveredPlan.provider.mode, "deterministic-fallback");
    assert.equal(recoveredPlan.provider.warningMessage, "Some AI suggestions could not be safely applied.");
    assert.ok(recoveredPlan.acceptedChanges.length > 0);

    // C. Malformed JSON envelope from OpenAI -> falls back cleanly
    const malformedOpenAi = new OpenAiVisualRedesignPlannerProvider(
      "sk-test",
      "gpt-4.1-mini",
      async () =>
        new Response(
          JSON.stringify({
            output: [{ type: "message", content: [{ type: "output_text", text: "NOT_VALID_JSON{{{" }] }],
          }),
          { status: 200 },
        ),
    );
    const fallbackPlan = await malformedOpenAi.planRedesign(req);
    assert.equal(fallbackPlan.provider.mode, "deterministic-fallback");
    assert.ok(fallbackPlan.acceptedChanges.length > 0);
  });

  it("6. validates bounded POST /api/ai-visual-redesign payloads and rejects missing visual systems", () => {
    assert.throws(
      () =>
        validateAiVisualRedesignRequest({
          projectId: "p1",
          auditId: "a1",
          inputType: "website",
          document: createTestDocument(),
        }),
      (err) => err instanceof AiVisualRedesignValidationError && err.status === 400,
    );

    const docFromChanges = buildDocumentFromSelectedAiChanges(createTestDocument(), []);
    assert.equal(docFromChanges.backgroundColor, "#0B1120");
  });
});
