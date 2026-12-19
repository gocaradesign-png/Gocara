import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeWcagContrastRatio, type AuditEvidenceSnapshot } from "../audit/dual-axis-engine.ts";
import { extractVisualProfileSnapshot } from "../audit/visual-system-profiler.ts";
import type { EditorDocument } from "../domain/editor.ts";
import { DeterministicDesignDirectionProvider } from "./design-recommendation-provider.ts";
import {
  DesignRecommendationValidationError,
  validateDesignRecommendationRequest,
} from "./design-recommendation-validator.ts";

function buildOrganicHeavyBlackBlueDoc(): EditorDocument {
  return {
    id: "doc-botanical",
    source: "website-dom",
    width: 1440,
    height: 900,
    backgroundColor: "#0B0D10",
    elements: [
      {
        id: "logo-mark",
        type: "image",
        text: "Verdant Brand Logo",
        x: 48,
        y: 22,
        width: 136,
        height: 32,
        backgroundColor: "#0B0D10",
      },
      {
        id: "hero-heading",
        type: "text",
        text: "Organic botanical skincare crafted in small batches",
        x: 64,
        y: 160,
        width: 680,
        height: 84,
        fontSize: 28,
        fontWeight: 600,
        color: "#F8FAFC",
      },
      {
        id: "hero-body",
        type: "text",
        text: "Herbal wellness formulations made with natural cold-pressed oils.",
        x: 64,
        y: 264,
        width: 540,
        height: 48,
        fontSize: 13,
        fontWeight: 400,
        color: "#CBD5E1",
      },
      {
        id: "card-1",
        type: "container",
        x: 64,
        y: 360,
        width: 340,
        height: 220,
        backgroundColor: "#141923",
        borderRadius: 6,
        padding: 16,
      },
      {
        id: "cta-shop",
        type: "button",
        text: "Shop Rituals",
        x: 64,
        y: 320,
        width: 168,
        height: 38,
        fontSize: 14,
        color: "#FFFFFF",
        backgroundColor: "#1D4ED8",
        borderRadius: 4,
        padding: 10,
      },
    ],
    reconstruction: {
      source: "website-dom",
      confidence: 0.9,
      extractedElementCount: 5,
      method: "playwright-dom-snapshot",
      pageTitle: "Verdant Botanical Skincare Atelier",
      elementRoles: {
        "logo-mark": "brand-logo",
        "hero-heading": "hero-heading",
        "card-1": "card",
      },
      sourceTags: {
        "hero-heading": "h1",
        "hero-body": "p",
      },
    },
  };
}

function buildSaasHeavyBlackBlueSnapshot(): AuditEvidenceSnapshot {
  return {
    source: "figma",
    width: 1440,
    height: 900,
    backgroundColor: "#0F172A",
    ocrAvailable: true,
    colorDistribution: [
      { hex: "#0F172A", coveragePercent: 62, saturation: 0.08, luminance: 0.01 },
      { hex: "#2563EB", coveragePercent: 22, saturation: 0.78, luminance: 0.14 },
      { hex: "#F8FAFC", coveragePercent: 16, saturation: 0.02, luminance: 0.96 },
    ],
    elements: [
      {
        id: "saas-h1",
        name: "Analytics Hero",
        source: "figma",
        kind: "text",
        text: "Automate workflow analytics across engineering teams",
        hasExactText: true,
        x: 72,
        y: 140,
        width: 620,
        height: 96,
        fontSize: 40,
        fontWeight: 700,
        color: "#F8FAFC",
      },
      {
        id: "saas-body",
        name: "Subcopy",
        source: "figma",
        kind: "text",
        text: "Real-time API deploy metrics and pricing controls.",
        hasExactText: true,
        x: 72,
        y: 256,
        width: 500,
        height: 44,
        fontSize: 16,
        fontWeight: 400,
        color: "#CBD5E1",
      },
      {
        id: "saas-btn-1",
        name: "Book Demo",
        source: "figma",
        kind: "button",
        text: "Book Demo",
        hasExactText: true,
        x: 72,
        y: 330,
        width: 160,
        height: 46,
        fontSize: 15,
        color: "#FFFFFF",
        backgroundColor: "#2563EB",
        borderRadius: 8,
        padding: 12,
      },
      {
        id: "saas-input",
        name: "Work Email",
        source: "figma",
        kind: "input",
        hasExactText: false,
        x: 72,
        y: 400,
        width: 280,
        height: 44,
        borderRadius: 8,
      },
      {
        id: "saas-input-2",
        name: "API Workspace",
        source: "figma",
        kind: "input",
        hasExactText: false,
        x: 370,
        y: 400,
        width: 280,
        height: 44,
        borderRadius: 8,
      },
    ],
  };
}

describe("AI Design Recommendations Phase 1", () => {
  it("extracts visual profile roles, typography hierarchy, component tokens, and header logo evidence", () => {
    const profile = extractVisualProfileSnapshot({
      document: buildOrganicHeavyBlackBlueDoc(),
    });

    assert.equal(profile.source, "website");
    assert.equal(profile.canvasBackgroundHex, "#0B0D10");
    assert.equal(profile.surfaceColorHex, "#141923");
    assert.equal(profile.primaryTextColorHex, "#F8FAFC");
    assert.equal(profile.accentColorHex, "#1D4ED8");

    assert.equal(profile.typography.largestHeadingPx, 28);
    assert.equal(profile.typography.medianBodyPx, 13);
    assert.equal(profile.typography.headingToBodyRatio, 2.15);

    assert.deepEqual(profile.components.buttonHeights, [38]);
    assert.deepEqual(profile.components.buttonRadii, [4]);
    assert.deepEqual(profile.components.cardRadii, [6]);
    assert.deepEqual(profile.components.cardPaddings, [16]);
    assert.deepEqual(profile.components.ctaLabels, ["Shop Rituals"]);

    assert.ok(profile.brandLogoCandidate !== undefined);
    assert.equal(profile.brandLogoCandidate?.elementId, "logo-mark");
    assert.equal(profile.brandLogoCandidate?.detectionBasis, "explicit-logo-role");
    assert.ok((profile.contextSignals.keywordMatches["organic-natural"] ?? []).includes("organic"));
  });

  it("recommends context-aware olive-beige palette for organic black+blue design vs slate-cobalt for SaaS black+blue", async () => {
    const provider = new DeterministicDesignDirectionProvider();

    const organicResult = await provider.recommend({
      auditId: "audit-organic-1",
      projectId: "proj-organic-1",
      source: "website",
      document: buildOrganicHeavyBlackBlueDoc(),
      issues: [
        {
          id: "iss-1",
          auditId: "audit-organic-1",
          category: "cta-clarity",
          severity: "medium",
          title: "Undersized CTA height",
          summary: "Button is 38px high",
          problem: "Button below 44px",
          whyItMatters: "Touch usability",
          createdAt: "2026-12-18T10:00:00.000Z",
        },
      ],
    });

    assert.equal(organicResult.provider.mode, "deterministic");
    assert.equal(organicResult.recommendedVisualSystem.visualDirection, "organic-natural");
    assert.equal(organicResult.recommendedVisualSystem.palette.rolesSummary, "Olive Green + Beige + Charcoal");
    assert.ok(organicResult.recommendations.some((r) => r.category === "brand-logo-direction"));
    assert.ok(organicResult.recommendations.every((r) => r.measuredEvidence.length > 0));
    assert.ok(
      computeWcagContrastRatio(
        organicResult.recommendedVisualSystem.palette.textPrimary,
        organicResult.recommendedVisualSystem.palette.background,
      ) >= 4.5,
    );

    const saasResult = await provider.recommend({
      auditId: "audit-saas-1",
      projectId: "proj-saas-1",
      source: "figma",
      snapshot: buildSaasHeavyBlackBlueSnapshot(),
      issues: [],
    });

    assert.equal(saasResult.recommendedVisualSystem.visualDirection, "modern-saas");
    assert.notEqual(
      saasResult.recommendedVisualSystem.palette.rolesSummary,
      "Olive Green + Beige + Charcoal",
    );
    assert.equal(saasResult.recommendations.some((r) => r.category === "brand-logo-direction"), false);
  });

  it("handles empty or low-confidence inputs conservatively without fabricating evidence", async () => {
    const provider = new DeterministicDesignDirectionProvider();
    const emptySnapshot: AuditEvidenceSnapshot = {
      source: "screenshot",
      width: 1280,
      height: 800,
      backgroundColor: "#FFFFFF",
      elements: [],
      colorDistribution: [],
      ocrAvailable: false,
    };

    const result = await provider.recommend({
      auditId: "audit-empty-1",
      projectId: "proj-empty-1",
      source: "screenshot",
      snapshot: emptySnapshot,
      issues: [],
    });

    assert.ok(result.currentProfile.confidence <= 0.35);
    assert.equal(result.recommendedVisualSystem.visualDirection, "minimal");
    assert.equal(result.currentProfile.brandLogoCandidate, undefined);
    assert.equal(result.recommendations.some((r) => r.category === "brand-logo-direction"), false);
    assert.ok(
      result.limitations.some((note) => note.includes("No structured UI elements")),
    );
    const typoRec = result.recommendations.find((r) => r.category === "typography-direction");
    assert.ok(typoRec?.measuredEvidence.includes("no exact px fontSize"));
  });

  it("validates bounded POST /api/design-recommendations payloads and rejects malformed input", () => {
    assert.throws(
      () =>
        validateDesignRecommendationRequest({
          auditId: "aud-1",
          projectId: "proj-1",
          source: "website",
        }),
      (err) => err instanceof DesignRecommendationValidationError && err.status === 400,
    );

    assert.throws(
      () =>
        validateDesignRecommendationRequest({
          auditId: "aud-1",
          projectId: "proj-1",
          source: "invalid-source",
          snapshot: buildSaasHeavyBlackBlueSnapshot(),
        }),
      (err) => err instanceof DesignRecommendationValidationError && err.status === 400,
    );

    const validated = validateDesignRecommendationRequest({
      auditId: "aud-1",
      projectId: "proj-1",
      source: "figma",
      snapshot: buildSaasHeavyBlackBlueSnapshot(),
      pageTitle: "Workspace Analytics",
      issues: [
        {
          id: "iss-1",
          category: "typography",
          severity: "medium",
          title: "Improve hierarchy",
        },
      ],
    });

    assert.equal(validated.auditId, "aud-1");
    assert.equal(validated.projectId, "proj-1");
    assert.equal(validated.source, "figma");
    assert.equal(validated.pageTitle, "Workspace Analytics");
    assert.equal(validated.issues.length, 1);
  });
});

describe("Design Advisor Phase 5: Context-Aware Archetype, Goals, Alternatives, Strengths & AI Guard", () => {
  it("1. classifies organic, modern SaaS, premium, and editorial designs accurately by weighted context", async () => {
    const provider = new DeterministicDesignDirectionProvider();

    const organic = await provider.recommend({
      auditId: "adv-organic",
      projectId: "proj-1",
      source: "website",
      document: buildOrganicHeavyBlackBlueDoc(),
      issues: [],
    });
    assert.equal(organic.archetype, "organic-natural");
    assert.ok((organic.designGoals ?? []).some((g) => g.goal === "natural-sustainable"));
    assert.ok((organic.strengths ?? []).length >= 2);
    assert.ok((organic.avoid ?? []).length >= 3);

    const saas = await provider.recommend({
      auditId: "adv-saas",
      projectId: "proj-2",
      source: "figma",
      snapshot: buildSaasHeavyBlackBlueSnapshot(),
      issues: [],
    });
    assert.equal(saas.archetype, "modern-saas");
    assert.equal(saas.recommendedVisualSystem.palette.primaryAccent, "#1D4ED8");

    const premiumSnap: AuditEvidenceSnapshot = {
      source: "website",
      width: 1440,
      height: 900,
      backgroundColor: "#0F1115",
      ocrAvailable: true,
      colorDistribution: [
        { hex: "#0F1115", coveragePercent: 72, saturation: 0.06, luminance: 0.01 },
        { hex: "#F8FAFC", coveragePercent: 20, saturation: 0.02, luminance: 0.96 },
      ],
      elements: [
        {
          id: "prem-h1",
          name: "Atelier Heading",
          source: "website",
          kind: "text",
          text: "Bespoke Atelier & Private Client Craftsmanship",
          hasExactText: true,
          x: 80,
          y: 120,
          width: 720,
          height: 80,
          fontSize: 44,
          fontWeight: 600,
          color: "#F8FAFC",
        },
        {
          id: "prem-sub",
          name: "Sub",
          source: "website",
          kind: "text",
          text: "Limited edition heritage collection crafted with precision.",
          hasExactText: true,
          x: 80,
          y: 220,
          width: 560,
          height: 44,
          fontSize: 16,
          fontWeight: 400,
          color: "#CBD5E1",
        },
        {
          id: "prem-cta",
          name: "CTA",
          source: "website",
          kind: "button",
          text: "Request Private Viewing",
          hasExactText: true,
          x: 80,
          y: 300,
          width: 210,
          height: 46,
          fontSize: 15,
          color: "#111622",
          backgroundColor: "#D4B475",
        },
      ],
    };
    const premium = await provider.recommend({
      auditId: "adv-premium",
      projectId: "proj-3",
      source: "website",
      snapshot: premiumSnap,
      issues: [],
    });
    assert.ok(premium.archetype === "premium" || premium.archetype === "luxury");

    const editorialDoc: EditorDocument = {
      id: "doc-editorial",
      source: "website-dom",
      width: 1440,
      height: 900,
      backgroundColor: "#FAF9F6",
      elements: [
        { id: "ed-h1", type: "text", text: "The Quarterly Architectural Monograph", x: 100, y: 100, width: 700, height: 60, fontSize: 42, fontWeight: 600, color: "#18181B" },
        { id: "ed-p1", type: "text", text: "An editorial essay examining urban timber daylighting.", x: 100, y: 180, width: 600, height: 48, fontSize: 17, fontWeight: 400, color: "#18181B" },
        { id: "ed-p2", type: "text", text: "Issue 14 archival notes and spatial publication.", x: 100, y: 240, width: 600, height: 48, fontSize: 17, fontWeight: 400, color: "#52525B" },
        { id: "ed-p3", type: "text", text: "Longform reading rhythms and chapter index.", x: 100, y: 300, width: 600, height: 48, fontSize: 16, fontWeight: 400, color: "#52525B" },
        { id: "ed-p4", type: "text", text: "Dispatches from field research archives.", x: 100, y: 360, width: 600, height: 48, fontSize: 16, fontWeight: 400, color: "#52525B" },
      ],
    };
    const editorial = await provider.recommend({
      auditId: "adv-editorial",
      projectId: "proj-4",
      source: "website",
      document: editorialDoc,
      issues: [],
    });
    assert.equal(editorial.archetype, "editorial");
  });

  it("2. recommends keeping current cohesive palette & typography when existing design is already strong", async () => {
    const provider = new DeterministicDesignDirectionProvider();
    const healthyDoc: EditorDocument = {
      id: "doc-healthy",
      source: "figma",
      width: 1440,
      height: 900,
      backgroundColor: "#F8FAFC",
      elements: [
        { id: "ok-h1", type: "text", text: "Clear System Architecture", x: 80, y: 90, width: 600, height: 54, fontSize: 38, fontWeight: 700, color: "#0F172A" },
        { id: "ok-p", type: "text", text: "Clean workspace typography at 16px body height.", x: 80, y: 170, width: 540, height: 42, fontSize: 16, fontWeight: 400, color: "#0F172A" },
        { id: "ok-card", type: "container", x: 80, y: 240, width: 420, height: 220, backgroundColor: "#FFFFFF", borderRadius: 12, padding: 20 },
        { id: "ok-cta", type: "button", text: "Launch Audit", x: 100, y: 360, width: 170, height: 46, fontSize: 15, fontWeight: 600, color: "#FFFFFF", backgroundColor: "#0F4C81", borderRadius: 10, padding: 14 },
      ],
    };

    const res = await provider.recommend({
      auditId: "adv-healthy",
      projectId: "proj-healthy",
      source: "figma",
      document: healthyDoc,
      issues: [],
    });

    assert.equal(res.recommendedVisualSystem.palette.keepCurrentPalette, true);
    assert.equal(res.recommendedVisualSystem.typography.keepCurrentTypography, true);
    assert.equal(res.keepCurrentDesignRecommended, true);
    assert.equal(res.recommendedVisualSystem.palette.background, "#F8FAFC");
    assert.equal(res.recommendedVisualSystem.palette.primaryAccent, "#0F4C81");
  });

  it("3. marks insufficient evidence as low confidence, omits forced industry/logo, and avoids olive default", async () => {
    const provider = new DeterministicDesignDirectionProvider();
    const sparseSnapshot: AuditEvidenceSnapshot = {
      source: "screenshot",
      width: 1280,
      height: 800,
      backgroundColor: "#FFFFFF",
      elements: [
        { id: "sparse-box", name: "Region", source: "screenshot", kind: "container", hasExactText: false, x: 40, y: 40, width: 400, height: 200 },
      ],
      colorDistribution: [],
      ocrAvailable: false,
    };

    const res = await provider.recommend({
      auditId: "adv-sparse",
      projectId: "proj-sparse",
      source: "screenshot",
      snapshot: sparseSnapshot,
      issues: [],
    });

    assert.equal(res.archetypeConfidenceTier, "low");
    assert.equal(res.archetype, "minimal");
    assert.deepEqual(res.currentProfile.contextSignals.industrySignals, []);
    assert.equal(res.recommendations.some((r) => r.category === "brand-logo-direction"), false);
    assert.notEqual(res.recommendedVisualSystem.palette.primaryAccent, "#4D5D2A");
  });

  it("4. generates distinct alternatives preserving >= 4.5:1 WCAG contrast and exposes zero audit score mutation", async () => {
    const provider = new DeterministicDesignDirectionProvider();
    const res = await provider.recommend({
      auditId: "adv-alts",
      projectId: "proj-alts",
      source: "website",
      document: buildOrganicHeavyBlackBlueDoc(),
      issues: [],
    });

    const alts = res.alternatives ?? [];
    assert.equal(alts.length, 3);

    const signatures = alts.map((a) => `${a.archetype}:${a.palette.background}:${a.palette.primaryAccent}`);
    assert.equal(new Set(signatures).size, 3);

    for (const alt of alts) {
      assert.ok(computeWcagContrastRatio(alt.palette.textPrimary, alt.palette.background) >= 4.5);
      assert.ok(computeWcagContrastRatio(alt.palette.primaryAccentText, alt.palette.primaryAccent) >= 4.5);
      assert.ok((alt.palette.tokens ?? []).length === 8);
    }

    assert.equal("validatedScore" in res, false);
    assert.equal("score" in res, false);
  });

  it("5. optional AI enrichment works deterministically when AI is unavailable and rejects hallucinated hex values", async () => {
    const { HybridDesignAdvisorProvider, validateAiAdvisorEnrichment } = await import("./design-advisor-enrichment.ts");

    // A. No AI client -> pure deterministic advisor works completely
    const offlineProvider = new HybridDesignAdvisorProvider();
    const offlineResult = await offlineProvider.recommend({
      auditId: "adv-offline",
      projectId: "proj-offline",
      source: "website",
      document: buildOrganicHeavyBlackBlueDoc(),
      issues: [],
    });
    assert.equal(offlineResult.provider.mode, "deterministic");
    assert.equal(offlineResult.archetype, "organic-natural");

    // B. AI proposes invented hex color or fake score claim -> rejected cleanly!
    const badValidation = validateAiAdvisorEnrichment(offlineResult, {
      whyThisDirection: "Switch immediately to unverified neon #FF00FF!",
      strengths: ["Boosts score to 98/100 (+25 pts) automatically!"],
    });
    assert.equal(badValidation, null);

    // C. Failing AI client falls back cleanly to deterministic advisor
    const failingAiProvider = new HybridDesignAdvisorProvider({
      async enrich() {
        throw new Error("Simulated AI network outage");
      },
    });
    const fallbackResult = await failingAiProvider.recommend({
      auditId: "adv-fallback",
      projectId: "proj-fallback",
      source: "website",
      document: buildOrganicHeavyBlackBlueDoc(),
      issues: [],
    });
    assert.equal(fallbackResult.provider.mode, "deterministic");
    assert.equal(fallbackResult.recommendedVisualSystem.palette.primaryAccent, "#4D5D2A");
  });
});
