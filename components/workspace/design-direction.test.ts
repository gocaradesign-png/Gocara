import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DeterministicDesignDirectionProvider } from "../../lib/ai/design-recommendation-provider.ts";
import type { AuditEvidenceSnapshot } from "../../lib/audit/dual-axis-engine.ts";
import type { EditorDocument } from "../../lib/domain/editor.ts";
import {
  buildDesignDirectionViewModel,
  buildDesignRecommendationApiRequest,
  mapWorkspaceSourceToRecommendationSource,
} from "./design-direction-helpers.ts";

function createBotanicalDocumentWithLogo(): EditorDocument {
  return {
    id: "doc-botanical-ui",
    source: "website-dom",
    width: 1440,
    height: 900,
    backgroundColor: "#0B0D10",
    elements: [
      {
        id: "logo-mark",
        type: "image",
        text: "Verdant Brand Logo",
        x: 40,
        y: 20,
        width: 140,
        height: 32,
        backgroundColor: "#0B0D10",
      },
      {
        id: "hero-title",
        type: "text",
        text: "Organic botanical skincare rituals",
        x: 64,
        y: 160,
        width: 600,
        height: 76,
        fontSize: 30,
        fontWeight: 600,
        color: "#F8FAFC",
      },
      {
        id: "hero-body",
        type: "text",
        text: "Natural herbal blends formulated cleanly.",
        x: 64,
        y: 250,
        width: 520,
        height: 44,
        fontSize: 14,
        fontWeight: 400,
        color: "#CBD5E1",
      },
      {
        id: "cta-primary",
        type: "button",
        text: "Explore Rituals",
        x: 64,
        y: 320,
        width: 170,
        height: 40,
        fontSize: 14,
        color: "#FFFFFF",
        backgroundColor: "#1D4ED8",
        borderRadius: 6,
        padding: 10,
      },
    ],
    reconstruction: {
      source: "website-dom",
      confidence: 0.9,
      extractedElementCount: 4,
      method: "playwright-dom-snapshot",
      pageTitle: "Verdant Botanical Skincare",
      elementRoles: { "logo-mark": "brand-logo" },
      capturedWebsiteSnapshot: {
        cssText: "body { color: #fff; }",
        bodyHtml: "<div>Heavy website HTML payload</div>",
      },
    },
  };
}

describe("Design Direction UI view model & payload helpers", () => {
  it("renders all 5 recommendation categories with palette swatches and brand/logo card when detected", async () => {
    const provider = new DeterministicDesignDirectionProvider();
    const recSet = await provider.recommend({
      auditId: "audit-ui-1",
      projectId: "proj-ui-1",
      source: "website",
      document: createBotanicalDocumentWithLogo(),
      issues: [],
    });

    const vm = buildDesignDirectionViewModel({
      isLoading: false,
      errorMessage: null,
      data: recSet,
    });

    assert.equal(vm.status, "ready");
    assert.equal(vm.isLowConfidence, false);
    assert.equal(vm.hasAnyCard, true);

    // 1. Color Direction & swatches
    assert.ok(vm.colorDirection !== undefined);
    assert.deepEqual(
      vm.colorDirection.recommendedSwatches.map((s) => s.role),
      ["Background", "Surface", "Primary Text", "Accent", "Border"],
    );
    assert.equal(vm.colorDirection.recommendedSwatches.find((s) => s.role === "Background")?.hex, "#F5F2EA");
    assert.equal(vm.colorDirection.recommendedSwatches.find((s) => s.role === "Accent")?.hex, "#4D5D2A");
    assert.ok(vm.colorDirection.currentSwatches.some((s) => s.hex === "#0B0D10"));

    // 2. Typography Direction
    assert.ok(vm.typographyDirection !== undefined);
    assert.equal(vm.typographyDirection.currentHeadingPx, 30);
    assert.equal(vm.typographyDirection.currentBodyPx, 14);
    assert.ok(vm.typographyDirection.spec.recommendedBodySize >= 16);

    // 3. Visual Style
    assert.equal(vm.visualStyle?.archetype, "organic-natural");
    assert.equal(vm.visualStyle?.archetypeLabel, "Organic / Natural");

    // 4. Component Style
    assert.ok((vm.componentStyle?.items.length ?? 0) >= 3);

    // 5. Conditional Brand / Logo card rendered
    assert.ok(vm.brandLogoDirection !== undefined);
    assert.equal(vm.brandLogoDirection.spec.detectedElementId, "logo-mark");
  });

  it("omits Brand / Logo Direction card when brandLogoDirection does not exist", async () => {
    const provider = new DeterministicDesignDirectionProvider();
    const docWithoutLogo: EditorDocument = {
      id: "doc-no-logo",
      source: "figma",
      width: 1280,
      height: 800,
      backgroundColor: "#FFFFFF",
      elements: [
        {
          id: "h1",
          type: "text",
          text: "Workspace pricing plans",
          x: 60,
          y: 180,
          width: 480,
          height: 60,
          fontSize: 36,
          color: "#111622",
        },
        {
          id: "cta",
          type: "button",
          text: "Start Trial",
          x: 60,
          y: 280,
          width: 160,
          height: 46,
          fontSize: 15,
          color: "#FFFFFF",
          backgroundColor: "#1D4ED8",
        },
      ],
    };

    const recSet = await provider.recommend({
      auditId: "audit-no-logo",
      projectId: "proj-no-logo",
      source: "figma",
      document: docWithoutLogo,
      issues: [],
    });

    const vm = buildDesignDirectionViewModel({ isLoading: false, data: recSet });
    assert.equal(vm.status, "ready");
    assert.equal(vm.brandLogoDirection, undefined);
  });

  it("handles loading, error, empty, and low-confidence states explicitly without fake data", async () => {
    const loadingVm = buildDesignDirectionViewModel({ isLoading: true });
    assert.equal(loadingVm.status, "loading");
    assert.equal(loadingVm.hasAnyCard, false);

    const errorVm = buildDesignDirectionViewModel({
      isLoading: false,
      errorMessage: "Unable to load design direction recommendations.",
    });
    assert.equal(errorVm.status, "error");
    assert.equal(errorVm.errorMessage, "Unable to load design direction recommendations.");

    const emptyVm = buildDesignDirectionViewModel({ isLoading: false, data: null });
    assert.equal(emptyVm.status, "empty");

    const provider = new DeterministicDesignDirectionProvider();
    const sparseSnapshot: AuditEvidenceSnapshot = {
      source: "screenshot",
      width: 1280,
      height: 800,
      backgroundColor: "#FFFFFF",
      elements: [],
      colorDistribution: [],
      ocrAvailable: false,
    };
    const lowConfSet = await provider.recommend({
      auditId: "audit-low",
      projectId: "proj-low",
      source: "screenshot",
      snapshot: sparseSnapshot,
      issues: [],
    });

    const lowConfVm = buildDesignDirectionViewModel({ isLoading: false, data: lowConfSet });
    assert.equal(lowConfVm.status, "ready");
    assert.equal(lowConfVm.isLowConfidence, true);
    assert.ok(lowConfVm.lowConfidenceNotice?.includes("Conservative direction"));
  });

  it("builds bounded recommendation API request without capturedWebsiteSnapshot HTML bloat", () => {
    const doc = createBotanicalDocumentWithLogo();
    const source = mapWorkspaceSourceToRecommendationSource(doc.source, "website-capture");
    assert.equal(source, "website");

    const payload = buildDesignRecommendationApiRequest({
      projectId: "proj-1",
      auditId: "aud-1",
      source,
      document: doc,
      issues: [],
      pageTitle: "Verdant Botanical Skincare",
    });

    assert.equal(payload.source, "website");
    assert.equal(payload.document.reconstruction?.pageTitle, "Verdant Botanical Skincare");
    assert.equal(
      "capturedWebsiteSnapshot" in (payload.document.reconstruction ?? {}),
      false,
    );
  });
});
