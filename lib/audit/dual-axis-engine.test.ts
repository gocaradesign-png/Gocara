import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import type { AuditIssue } from "../domain/audit.ts";
import type { FigmaExtractedFrameData } from "../domain/figma.ts";
import {
  buildEvidenceSnapshotFromDom,
  buildEvidenceSnapshotFromEditorDocument,
  buildEvidenceSnapshotFromFigmaFrame,
  buildEvidenceSnapshotFromPngAnalysis,
  computeWcagContrastRatio,
  reconcileAiAuditWithLayerA,
  runDeterministicDualAxisAudit,
  verifyAiIssueAgainstEvidence,
} from "./dual-axis-engine.ts";
import { reconstructEditorDocumentFromDom } from "../reconstruction/website-dom-reconstructor.ts";
import { analyzePngBytes } from "./png-pixel-analyzer.ts";
import { DeterministicMockAuditProvider } from "../ai/mock-audit-provider.ts";
import { AiProviderUnavailableError, UnavailableAiProvider } from "../ai/provider.ts";
import {
  buildDualPaneFixesFromAudit,
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  validateApprovedDesign,
} from "../workspace/dual-pane-helpers.ts";
import { convertFigmaExtractedFrameToEditorDocument } from "../figma/frame-converter.ts";
import { generateAuditCertificateData } from "../export/audit-certificate.ts";

function buildValidPngBytes(width: number, height: number, r: number, g: number, b: number): Uint8Array {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c ^= buf[i]!;
      for (let k = 0; k < 8; k += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type: string, data: Buffer): Buffer {
    const typeBuf = Buffer.from(type, "ascii");
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = width * 3 + 1;
  const raw = Buffer.alloc(height * rowStride);
  for (let y = 0; y < height; y += 1) {
    raw[y * rowStride] = 0; // filter 0
    for (let x = 0; x < width; x += 1) {
      const p = y * rowStride + 1 + x * 3;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
    }
  }
  const idat = deflateSync(raw);
  return new Uint8Array(
    Buffer.concat([signature, makeChunk("IHDR", ihdr), makeChunk("IDAT", idat), makeChunk("IEND", Buffer.alloc(0))]),
  );
}

describe("Dual-Axis UI + UX Evidence Audit Engine", () => {
  it("1 & 9. detects saturated blue #1D4ED8 surface dominance on Figma frame without substituting #236249", () => {
    const frame: FigmaExtractedFrameData = {
      fileKey: "FigmaBlue01",
      fileName: "BlueHero.fig",
      rootNodeId: "1:10",
      rootNodeName: "Hero Blue Frame",
      width: 1200,
      height: 800,
      backgroundColor: "#1D4ED8",
      nodes: [
        {
          nodeId: "1:10",
          nodeName: "Hero Blue Frame",
          nodeType: "FRAME",
          fills: ["#1D4ED8"],
          strokes: [],
          x: 0,
          y: 0,
          width: 1200,
          height: 800,
          depth: 0,
        },
        {
          nodeId: "1:11",
          nodeName: "Hero Title",
          nodeType: "TEXT",
          characters: "Ship faster with clarity",
          fills: ["#FFFFFF"],
          strokes: [],
          fontSize: 32,
          fontWeight: 700,
          x: 80,
          y: 120,
          width: 480,
          height: 44,
          parentId: "1:10",
          depth: 1,
        },
      ],
    };

    const snapshot = buildEvidenceSnapshotFromFigmaFrame(frame);
    const result = runDeterministicDualAxisAudit(snapshot, "audit-blue");
    const colorIssue = result.issues.find((i) => i.principle === "Color Balance / Surface Dominance");

    assert.ok(colorIssue, "Expected Color Balance / Surface Dominance issue for saturated #1D4ED8 frame");
    assert.equal(colorIssue.axis, "UI");
    assert.equal(colorIssue.evidence?.measuredColor, "#1D4ED8");
    assert.ok((colorIssue.evidence?.surfaceCoverage ?? 0) >= 70);
    assert.equal(JSON.stringify(result).includes("236249"), false);
  });

  it("2. detects weak typography hierarchy when heading and body lack differentiation", () => {
    const snapshot = buildEvidenceSnapshotFromDom({
      url: "https://example.com/typo",
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollHeight: 800,
      backgroundColor: "#ffffff",
      elements: [
        {
          id: "h1-flat",
          tag: "h1",
          role: "heading",
          type: "text",
          text: "Product Overview Section",
          x: 40,
          y: 40,
          width: 420,
          height: 24,
          fontSize: 15,
          fontWeight: 400,
          color: "#111622",
          backgroundColor: "#ffffff",
        },
        {
          id: "p-flat",
          tag: "p",
          role: "paragraph",
          type: "text",
          text: "Supporting description paragraph text.",
          x: 40,
          y: 80,
          width: 480,
          height: 22,
          fontSize: 14,
          fontWeight: 400,
          color: "#334155",
          backgroundColor: "#ffffff",
        },
      ],
    });

    const result = runDeterministicDualAxisAudit(snapshot, "audit-typo");
    const hier = result.issues.find((i) => i.principle === "Visual Hierarchy");
    assert.ok(hier, "Expected Visual Hierarchy issue");
    assert.equal(hier.axis, "UI");
    assert.match(hier.evidence?.measuredValue ?? "", /15px/);
    assert.match(hier.evidence?.measuredValue ?? "", /14px/);
  });

  it("3. detects inconsistent sibling spacing citing real pixel gaps", () => {
    const snapshot = buildEvidenceSnapshotFromDom({
      url: "https://example.com/spacing",
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollHeight: 800,
      backgroundColor: "#ffffff",
      elements: [
        { id: "blk-1", tag: "p", role: "paragraph", type: "text", text: "Step one summary item", x: 40, y: 40, width: 320, height: 24, fontSize: 16, fontWeight: 400, color: "#111622", backgroundColor: "#ffffff" },
        { id: "blk-2", tag: "p", role: "paragraph", type: "text", text: "Step two summary item", x: 40, y: 70, width: 320, height: 24, fontSize: 16, fontWeight: 400, color: "#111622", backgroundColor: "#ffffff" },
        { id: "blk-3", tag: "p", role: "paragraph", type: "text", text: "Step three summary item", x: 40, y: 142, width: 320, height: 24, fontSize: 16, fontWeight: 400, color: "#111622", backgroundColor: "#ffffff" },
      ],
    });

    const result = runDeterministicDualAxisAudit(snapshot, "audit-spacing");
    const spacingIssue = result.issues.find((i) => i.category === "layout-spacing");
    assert.ok(spacingIssue, "Expected Spacing & Alignment rhythm issue");
    assert.equal(spacingIssue.axis, "UI");
    assert.match(spacingIssue.evidence?.measuredValue ?? "", /6px, 48px/);
  });

  it("4. computes exact WCAG contrast ratio against real background color", () => {
    const ratio = computeWcagContrastRatio("#94A3B8", "#FFFFFF");
    assert.ok(ratio > 2.4 && ratio < 2.7);

    const snapshot = buildEvidenceSnapshotFromDom({
      url: "https://example.com/contrast",
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollHeight: 800,
      backgroundColor: "#ffffff",
      elements: [
        {
          id: "low-contrast-copy",
          tag: "p",
          role: "paragraph",
          type: "text",
          text: "Muted subtitle copy",
          x: 40,
          y: 60,
          width: 260,
          height: 24,
          fontSize: 14,
          fontWeight: 400,
          color: "#94a3b8",
          backgroundColor: "#ffffff",
        },
      ],
    });

    const result = runDeterministicDualAxisAudit(snapshot, "audit-contrast");
    const contrastIssue = result.issues.find((i) => i.principle === "Accessibility / Contrast");
    assert.ok(contrastIssue);
    assert.equal(contrastIssue.axis, "UX");
    assert.match(contrastIssue.problem, /Text contrast: 2\.[56]\d?:1 against background #FFFFFF/);
  });

  it("5. detects small interaction target showing actual measured dimensions vs 44x44px guidance", () => {
    const frame: FigmaExtractedFrameData = {
      fileKey: "FigTap",
      fileName: "Compact.fig",
      rootNodeId: "2:1",
      rootNodeName: "Compact Card",
      width: 600,
      height: 400,
      backgroundColor: "#FFFFFF",
      nodes: [
        { nodeId: "2:1", nodeName: "Compact Card", nodeType: "FRAME", fills: ["#FFFFFF"], strokes: [], x: 0, y: 0, width: 600, height: 400, depth: 0 },
        { nodeId: "2:2", nodeName: "Save Button", nodeType: "FRAME", fills: ["#111622"], strokes: [], x: 40, y: 120, width: 36, height: 32, parentId: "2:1", depth: 1 },
        { nodeId: "2:3", nodeName: "Label", nodeType: "TEXT", characters: "Go", fills: ["#FFFFFF"], strokes: [], fontSize: 12, fontWeight: 600, x: 48, y: 128, width: 20, height: 16, parentId: "2:2", depth: 2 },
      ],
    };

    const result = runDeterministicDualAxisAudit(buildEvidenceSnapshotFromFigmaFrame(frame), "audit-tap");
    const targetIssue = result.issues.find((i) => i.principle === "Interaction Targets");
    assert.ok(targetIssue);
    assert.equal(targetIssue.axis, "UX");
    assert.equal(targetIssue.evidence?.measuredValue, "Actual: 36 × 32px");
    assert.equal(targetIssue.evidence?.expectedValue, "Expected guidance: 44 × 44px");
  });

  it("6. detects cognitive load from multiple competing high-salience CTA buttons", () => {
    const snapshot = buildEvidenceSnapshotFromDom({
      url: "https://example.com/ctas",
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollHeight: 800,
      backgroundColor: "#ffffff",
      elements: [
        { id: "cta-1", tag: "button", role: "cta", type: "button", text: "Buy Monthly", x: 40, y: 80, width: 140, height: 48, fontSize: 15, fontWeight: 600, color: "#ffffff", backgroundColor: "#111622" },
        { id: "cta-2", tag: "button", role: "cta", type: "button", text: "Buy Annual", x: 200, y: 80, width: 140, height: 48, fontSize: 15, fontWeight: 600, color: "#ffffff", backgroundColor: "#1d4ed8" },
        { id: "cta-3", tag: "button", role: "cta", type: "button", text: "Start Enterprise", x: 360, y: 80, width: 160, height: 48, fontSize: 15, fontWeight: 600, color: "#ffffff", backgroundColor: "#7c3aed" },
      ],
    });

    const result = runDeterministicDualAxisAudit(snapshot, "audit-density");
    const cog = result.issues.find((i) => i.principle === "Cognitive Load / Action Density");
    assert.ok(cog);
    assert.equal(cog.axis, "UX");
    assert.match(cog.problem, /Buy Monthly/);
    assert.match(cog.problem, /Buy Annual/);
  });

  it("7 & 8. preserves exact 'AI assists. You decide.' copy and NEVER fabricates 'Primary Action'", () => {
    const frame: FigmaExtractedFrameData = {
      fileKey: "FigAi01",
      fileName: "AssistFlow.fig",
      rootNodeId: "3:1",
      rootNodeName: "Decision Canvas",
      width: 1000,
      height: 700,
      backgroundColor: "#FFFFFF",
      nodes: [
        { nodeId: "3:1", nodeName: "Decision Canvas", nodeType: "FRAME", fills: ["#FFFFFF"], strokes: [], x: 0, y: 0, width: 1000, height: 700, depth: 0 },
        { nodeId: "3:2", nodeName: "Headline", nodeType: "TEXT", characters: "Review Decisions", fills: ["#111622"], strokes: [], fontSize: 30, fontWeight: 700, x: 48, y: 48, width: 320, height: 40, parentId: "3:1", depth: 1 },
        { nodeId: "3:3", nodeName: "Action Button", nodeType: "FRAME", fills: ["#1D4ED8"], strokes: [], x: 48, y: 120, width: 220, height: 32, parentId: "3:1", depth: 1 },
        { nodeId: "3:4", nodeName: "CTA Copy", nodeType: "TEXT", characters: "AI assists. You decide.", fills: ["#FFFFFF"], strokes: [], fontSize: 15, fontWeight: 600, x: 64, y: 126, width: 188, height: 20, parentId: "3:3", depth: 2 },
      ],
    };

    const doc = convertFigmaExtractedFrameToEditorDocument(frame);
    const snapshot = buildEvidenceSnapshotFromFigmaFrame(frame);
    const result = runDeterministicDualAxisAudit(snapshot, "audit-assist");
    const fixes = buildDualPaneFixesFromAudit(result.issues, doc);

    const serialized = JSON.stringify({ doc, result, fixes });
    assert.ok(serialized.includes("AI assists. You decide."));
    assert.equal(serialized.includes("Primary Action"), false);
  });

  it("10, 11, 13 & 14. different designs yield distinct scores; clean design returns 0 issues; never hardcoded 71/100 or 6-issue template", () => {
    const cleanFrame: FigmaExtractedFrameData = {
      fileKey: "Clean01",
      fileName: "Healthy.fig",
      rootNodeId: "4:1",
      rootNodeName: "Clean Workspace",
      width: 1280,
      height: 800,
      backgroundColor: "#FCFBF7",
      nodes: [
        { nodeId: "4:1", nodeName: "Clean Workspace", nodeType: "FRAME", fills: ["#FCFBF7"], strokes: [], x: 0, y: 0, width: 1280, height: 800, depth: 0 },
        { nodeId: "4:2", nodeName: "Main Headline", nodeType: "TEXT", characters: "Design with Clarity", fills: ["#111622"], strokes: [], fontSize: 36, fontWeight: 700, x: 64, y: 64, width: 480, height: 48, parentId: "4:1", depth: 1 },
        { nodeId: "4:3", nodeName: "Subtitle", nodeType: "TEXT", characters: "Clear visual hierarchy and high-contrast accessible controls.", fills: ["#334155"], strokes: [], fontSize: 16, fontWeight: 400, x: 64, y: 132, width: 520, height: 24, parentId: "4:1", depth: 1 },
        { nodeId: "4:4", nodeName: "Create Audit CTA", nodeType: "FRAME", fills: ["#111622"], strokes: [], x: 64, y: 188, width: 196, height: 48, parentId: "4:1", depth: 1 },
        { nodeId: "4:5", nodeName: "CTA Text", nodeType: "TEXT", characters: "Create Audit Project", fills: ["#FFFFFF"], strokes: [], fontSize: 15, fontWeight: 600, x: 84, y: 202, width: 156, height: 20, parentId: "4:4", depth: 2 },
      ],
    };

    const cleanResult = runDeterministicDualAxisAudit(buildEvidenceSnapshotFromFigmaFrame(cleanFrame), "audit-clean");
    assert.equal(cleanResult.issues.length, 0);
    assert.equal(cleanResult.dualAxis.overall, 100);
    assert.equal(cleanResult.dualAxis.uiScore, 100);
    assert.equal(cleanResult.dualAxis.uxScore, 100);

    // Flawed frame with 1 specific issue yields 1 issue and distinct non-71 score
    const singleIssueFrame: FigmaExtractedFrameData = {
      ...cleanFrame,
      nodes: cleanFrame.nodes.map((n) =>
        n.nodeId === "4:4" ? { ...n, height: 30 } : n,
      ),
    };
    const flawedResult = runDeterministicDualAxisAudit(buildEvidenceSnapshotFromFigmaFrame(singleIssueFrame), "audit-1-issue");
    assert.equal(flawedResult.issues.length, 1);
    assert.notEqual(flawedResult.dualAxis.overall, 71);
    assert.equal(flawedResult.dualAxis.uiScore, 100);
    assert.ok(flawedResult.dualAxis.uxScore < 100);
  });

  it("12. AI provider unavailability fails cleanly without mock data & Layer B rejects fabricated AI claims", async () => {
    const unavailable = new UnavailableAiProvider();
    await assert.rejects(() => unavailable.audit(), AiProviderUnavailableError);

    const cleanSnapshot = buildEvidenceSnapshotFromDom({
      url: "https://example.com/ai-guard",
      viewportWidth: 1200,
      viewportHeight: 800,
      scrollHeight: 800,
      backgroundColor: "#FFFFFF",
      elements: [
        { id: "hero-btn", tag: "button", role: "cta", type: "button", text: "AI assists. You decide.", x: 48, y: 120, width: 180, height: 48, fontSize: 16, fontWeight: 600, color: "#FFFFFF", backgroundColor: "#1D4ED8" },
      ],
    });

    const hallucinatedIssue: AuditIssue = {
      id: "ai-fake-1",
      auditId: "audit-ai",
      axis: "UX",
      category: "color-contrast",
      severity: "high",
      title: 'Low contrast on "Primary Action"',
      summary: "Fake finding",
      problem: 'Button "Primary Action" uses #236249 which was never in the input.',
      whyItMatters: "Fabricated.",
      evidence: {
        uiElement: "Primary Action",
        measuredColor: "#236249",
        description: "Primary Action uses #236249",
        location: { label: "Hero" },
      },
      createdAt: new Date().toISOString(),
    };

    const guardCheck = verifyAiIssueAgainstEvidence(hallucinatedIssue, cleanSnapshot);
    assert.equal(guardCheck.valid, false);

    const reconciled = reconcileAiAuditWithLayerA({
      auditId: "audit-ai",
      projectId: "proj-1",
      inputIds: ["in-1"],
      providerId: "openai",
      aiIssues: [hallucinatedIssue],
      aiRecommendations: [],
      snapshot: cleanSnapshot,
    });
    assert.equal(reconciled.rejectedAiIssues.length, 1);
    assert.equal(JSON.stringify(reconciled.issues).includes("Primary Action"), false);
    assert.equal(JSON.stringify(reconciled.issues).includes("236249"), false);
  });

  it("15. Score Integrity: resolving ONLY a UI issue improves UI score and leaves UX score unchanged", () => {
    const frame: FigmaExtractedFrameData = {
      fileKey: "ScoreIntegrity",
      fileName: "Mixed.fig",
      rootNodeId: "5:1",
      rootNodeName: "Blue Surface Card",
      width: 1000,
      height: 700,
      backgroundColor: "#1D4ED8",
      nodes: [
        { nodeId: "5:1", nodeName: "Blue Surface Card", nodeType: "FRAME", fills: ["#1D4ED8"], strokes: [], x: 0, y: 0, width: 1000, height: 700, depth: 0 },
        { nodeId: "5:2", nodeName: "Small CTA", nodeType: "FRAME", fills: ["#111622"], strokes: [], x: 64, y: 120, width: 140, height: 32, parentId: "5:1", depth: 1 },
        { nodeId: "5:3", nodeName: "Small CTA Text", nodeType: "TEXT", characters: "Start Free Trial", fills: ["#FFFFFF"], strokes: [], fontSize: 15, fontWeight: 600, x: 80, y: 128, width: 110, height: 16, parentId: "5:2", depth: 2 },
      ],
    };

    const doc = convertFigmaExtractedFrameToEditorDocument(frame);
    const audit = runDeterministicDualAxisAudit(buildEvidenceSnapshotFromFigmaFrame(frame), "audit-integrity");
    const fixes = buildDualPaneFixesFromAudit(audit.issues, doc);

    const uiColorFix = fixes.find((f) => f.axis === "UI" && f.principle === "Color Balance / Surface Dominance");
    const uxTargetFix = fixes.find((f) => f.axis === "UX");
    assert.ok(uiColorFix && uxTargetFix, "Expected both a UI color issue and UX target issue");

    const initialSnap = createDesignSnapshot(doc, "Mixed");
    const onlyUiFixed = applyFixesToDesignSnapshot(initialSnap, fixes, [uiColorFix.id]);

    const validation = validateApprovedDesign(
      onlyUiFixed.snapshot,
      audit.dualAxis.overall,
      onlyUiFixed.fixes,
      doc,
      audit.dualAxis,
    );

    assert.ok(validation.report.validatedDualAxis);
    assert.ok(validation.report.validatedDualAxis.uiScore > audit.dualAxis.uiScore);
    assert.equal(validation.report.validatedDualAxis.uxScore, audit.dualAxis.uxScore);
  });

  it("16. PNG pixel analyzer & Evidence provider sample real #1D4ED8 pixels directly without metadata", async () => {
    const bluePng = buildValidPngBytes(120, 80, 29, 78, 216); // #1D4ED8
    const analyzed = analyzePngBytes(bluePng, { projectId: "png-test", sourceLabel: "blue.png" });
    assert.equal(analyzed.supported, true);
    assert.equal(analyzed.colorDistribution[0]?.hex, "#1D4ED8");
    assert.equal(analyzed.colorDistribution[0]?.coveragePercent, 100);

    const provider = new DeterministicMockAuditProvider();
    const res = await provider.audit({
      projectId: "png-test",
      image: {
        fileName: "blue.png",
        mimeType: "image/png",
        sizeBytes: bluePng.byteLength,
        bytes: bluePng,
      },
      inputs: [
        {
          id: "input-blue",
          projectId: "png-test",
          kind: "screenshot",
          status: "ready",
          createdAt: new Date().toISOString(),
          file: { name: "blue.png", mimeType: "image/png", sizeBytes: bluePng.byteLength },
        },
      ],
    });

    assert.equal(res.score.dualAxis?.uiScore !== undefined, true);
    assert.ok(res.issues.some((i) => i.evidence?.measuredColor === "#1D4ED8"));
    assert.equal(JSON.stringify(res).includes("Primary Action"), false);
    assert.equal(JSON.stringify(res).includes("236249"), false);
  });

  it("17. Audit Certificate includes Overall, UI, UX scores and category breakdowns cleanly", () => {
    const baselineDual = runDeterministicDualAxisAudit(
      buildEvidenceSnapshotFromPngAnalysis(
        analyzePngBytes(buildValidPngBytes(120, 80, 29, 78, 216)),
      ),
      "audit-cert",
    ).dualAxis;

    const cert = generateAuditCertificateData({
      projectId: "proj-cert-dual",
      projectName: "Dual Axis Check",
      baselineScore: baselineDual.overall,
      currentScore: 94,
      baselineDualAxis: baselineDual,
      currentDualAxis: {
        ...baselineDual,
        overall: 94,
        uiScore: 92,
        uxScore: 96,
      },
    });

    assert.equal(cert.uiScore, 92);
    assert.equal(cert.uxScore, 96);
    assert.ok(cert.certificateId.startsWith("CERT-"));
    assert.ok(cert.verificationStamp.shaSignature.startsWith("GOCARA-VERIFIED-"));
  });

  it("18. resolves website-dom transparent & multi-ancestor backgrounds before contrast calculation", () => {
    // Case A: Reconstructed EditorDocument with #1D4ED8 card backdrop (e.g. "3 Bell products" white text in #1D4ED8 card)
    const recon = reconstructEditorDocumentFromDom(
      {
        url: "https://www.3belltechnologies.com/",
        viewportWidth: 1440,
        viewportHeight: 900,
        scrollHeight: 1200,
        backgroundColor: "#ffffff",
        elements: [
          {
            id: "web-section-1",
            tag: "section",
            role: "card",
            type: "container",
            x: 0,
            y: 0,
            width: 1440,
            height: 700,
            backgroundColor: "#ffffff",
          },
          {
            id: "web-h3-products",
            tag: "h3",
            role: "heading",
            type: "text",
            text: "3 Bell products",
            x: 120,
            y: 260,
            width: 240,
            height: 32,
            fontSize: 20,
            fontWeight: 600,
            color: "#ffffff",
            backgroundColor: "transparent",
            backdropColor: "#1d4ed8",
          },
        ],
      },
      { projectId: "3bell-contrast-test" },
    );

    assert.equal(recon.supported, true);
    assert.ok(recon.document);

    const docSnapshot = buildEvidenceSnapshotFromEditorDocument(recon.document);
    const productsEl = docSnapshot.elements.find((e) => e.id === "web-h3-products");
    assert.equal(productsEl?.effectiveBackgroundColor, "#1D4ED8");

    const docAudit = runDeterministicDualAxisAudit(docSnapshot, "audit-3bell");
    const productsContrastIssue = docAudit.issues.find(
      (i) => i.category === "color-contrast" && i.evidence?.elementId === "web-h3-products",
    );
    assert.equal(productsContrastIssue, undefined);

    const ratioOnBlue = computeWcagContrastRatio("#FFFFFF", productsEl!.effectiveBackgroundColor!);
    assert.ok(ratioOnBlue > 6.5, `Expected #FFFFFF on #1D4ED8 to be ~6.7:1, got ${ratioOnBlue}`);

    // Case B, C, D: Transparent child -> colored parent, multiple transparent ancestors -> colored ancestor,
    // and no colored ancestor -> document/page background fallback
    const domSnapshot = buildEvidenceSnapshotFromDom({
      url: "https://example.com/ancestors",
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollHeight: 800,
      backgroundColor: "#0f172a",
      elements: [
        // Colored card parent (#1D4ED8)
        {
          id: "card-blue",
          tag: "section",
          role: "card",
          type: "container",
          x: 40,
          y: 40,
          width: 400,
          height: 280,
          backgroundColor: "#1D4ED8",
        },
        // Transparent child (rgba alpha = 0) directly inside #1D4ED8 parent
        {
          id: "child-direct",
          tag: "p",
          role: "paragraph",
          type: "text",
          text: "Direct child on blue card",
          x: 64,
          y: 72,
          width: 240,
          height: 24,
          fontSize: 16,
          fontWeight: 600,
          color: "#FFFFFF",
          backgroundColor: "rgba(255, 255, 255, 0)",
          parentId: "card-blue",
        },
        // Multiple transparent ancestors -> colored grandparent (#1D4ED8)
        {
          id: "wrap-outer",
          tag: "section",
          role: "section",
          type: "container",
          x: 48,
          y: 120,
          width: 360,
          height: 160,
          backgroundColor: "transparent",
          parentId: "card-blue",
        },
        {
          id: "wrap-inner",
          tag: "article",
          role: "card",
          type: "container",
          x: 56,
          y: 132,
          width: 340,
          height: 120,
          backgroundColor: "rgba(0, 0, 0, 0)",
          parentId: "wrap-outer",
        },
        {
          id: "child-nested",
          tag: "h3",
          role: "heading",
          type: "text",
          text: "3 Bell products",
          x: 64,
          y: 150,
          width: 220,
          height: 28,
          fontSize: 20,
          fontWeight: 600,
          color: "#FFFFFF",
          backgroundColor: "transparent",
          parentId: "wrap-inner",
        },
        // No colored ancestor -> must fall back to document background (#0F172A), NOT white (#FFFFFF)
        {
          id: "doc-wrap",
          tag: "section",
          role: "section",
          type: "container",
          x: 40,
          y: 360,
          width: 400,
          height: 140,
          backgroundColor: "transparent",
        },
        {
          id: "child-doc-fallback",
          tag: "p",
          role: "paragraph",
          type: "text",
          text: "No colored ancestor text",
          x: 64,
          y: 390,
          width: 260,
          height: 24,
          fontSize: 16,
          fontWeight: 400,
          color: "#FFFFFF",
          backgroundColor: "rgba(255, 255, 255, 0)",
          parentId: "doc-wrap",
        },
      ],
    });

    assert.equal(domSnapshot.elements.find((e) => e.id === "child-direct")?.effectiveBackgroundColor, "#1D4ED8");
    assert.equal(domSnapshot.elements.find((e) => e.id === "child-nested")?.effectiveBackgroundColor, "#1D4ED8");
    assert.equal(domSnapshot.elements.find((e) => e.id === "child-doc-fallback")?.effectiveBackgroundColor, "#0F172A");

    const domAudit = runDeterministicDualAxisAudit(domSnapshot, "audit-ancestors");
    const falseContrast = domAudit.issues.filter((i) => i.category === "color-contrast");
    assert.equal(falseContrast.length, 0);
  });
});
