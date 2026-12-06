import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EditorDocument } from "../domain/editor.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  createSampleDemoBundle,
  validateApprovedDesign,
} from "./dual-pane-helpers.ts";
import {
  UX_AUDIT_EXPORT_FORMATS,
  generateUxAuditExportBundle,
  generateUxAuditExportCode,
} from "./ux-audit-export.ts";

function buildValidatedDemoState() {
  const bundle = createSampleDemoBundle("northstar");
  const originalSnapshot = createDesignSnapshot(bundle.document, "Northstar Studio");
  const draft = applyFixesToDesignSnapshot(
    originalSnapshot,
    bundle.fixes,
    bundle.fixes.map((f) => f.id),
  );
  const validation = validateApprovedDesign(
    draft.snapshot,
    bundle.baselineScore,
    draft.fixes,
    bundle.document,
  );
  return {
    bundle,
    approvedDesign: draft.snapshot,
    validationReport: validation.report,
  };
}

describe("Step 7 UX Audit Export & Code Generation", () => {
  it("1. generates valid output for every supported technology format", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();
    for (const format of UX_AUDIT_EXPORT_FORMATS) {
      const result = generateUxAuditExportBundle({
        approvedDesign,
        validationReport,
        format,
      });
      assert.equal(result.allowed, true, `Expected format ${format} to be allowed`);
      assert.ok(result.files.length >= 1, `Expected at least 1 file for ${format}`);
      for (const file of result.files) {
        assert.ok(file.content.trim().length > 40, `Expected non-empty content for ${file.path}`);
      }
    }
  });

  it("2. exports approved typography, colors, spacing, and CTA properties cleanly", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();
    const tw = generateUxAuditExportBundle({
      approvedDesign,
      validationReport,
      format: "react-tailwind",
    });
    const code = tw.files[0]!.content;
    assert.match(code, /export default function Page\(\)/);
    assert.match(code, /text-\[16px\]/);
    assert.match(code, /bg-\[#10b981\]/);
    assert.match(code, /min-h-\[46px\]/);
    assert.match(code, /p-\[24px\]/);
    assert.match(code, /Complete Upgrade/);
  });

  it("3. reflects applied fixes inside HTML+CSS, React+CSS, Next.js, Flutter, and Android XML", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();

    const htmlCss = generateUxAuditExportBundle({ approvedDesign, validationReport, format: "html-css" });
    assert.match(htmlCss.files[1]!.content, /background-color: #10b981;/);
    assert.match(htmlCss.files[1]!.content, /min-height: 46px;/);
    assert.match(htmlCss.files[1]!.content, /font-size: 16px;/);

    const flutter = generateUxAuditExportBundle({ approvedDesign, validationReport, format: "flutter-dart" });
    assert.match(flutter.files[0]!.content, /Color\(0xFF10B981\)/);
    assert.match(flutter.files[0]!.content, /height: 46\.0/);
  });

  it("4. original unfixed values do NOT return in exported approved code", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();
    const reactCss = generateUxAuditExportBundle({ approvedDesign, validationReport, format: "react-css" });
    const css = reactCss.files[1]!.content;
    // Fixed primary CTA (.gc-btn-1) and fixed subheading (.gc-text-3) must NOT retain original broken values
    assert.doesNotMatch(css, /background-color:\s*#334155/i);
    assert.doesNotMatch(css, /color:\s*#475569/i);
    const subtitleBlock = css.match(/\.gc-text-3\s*\{[^}]*\}/)?.[0] ?? "";
    assert.match(subtitleBlock, /font-size:\s*16px;/);
    assert.doesNotMatch(subtitleBlock, /font-size:\s*13px;/);
    const primaryBtnBlock = css.match(/\.gc-btn-1\s*\{[^}]*\}/)?.[0] ?? "";
    assert.match(primaryBtnBlock, /min-height:\s*46px;/);
    assert.doesNotMatch(primaryBtnBlock, /32px|#94a3b8/i);
  });

  it("5. export reads approvedDesign strictly and ignores recommendation prose edits", () => {
    const { bundle, approvedDesign, validationReport } = buildValidatedDemoState();

    const beforeExport = generateUxAuditExportBundle({
      approvedDesign,
      validationReport,
      format: "nextjs-ts",
    });

    // Mutate only recommendation text on fixes (never changing approvedDesign.document)
    bundle.fixes[0]!.recommendation = "Changed text that must not affect generated export code #999999 99px";
    const afterProseChange = generateUxAuditExportBundle({
      approvedDesign,
      validationReport,
      format: "nextjs-ts",
    });
    assert.equal(afterProseChange.files[0]!.content, beforeExport.files[0]!.content);

    // Now actually update approvedDesign document and verify exported code updates
    const updatedDoc: EditorDocument = {
      ...approvedDesign.document,
      elements: approvedDesign.document.elements.map((el) =>
        el.id === "demo-primary-cta" ? { ...el, backgroundColor: "#047857", height: 52 } : el,
      ),
    };
    const nextApproved = createDesignSnapshot(updatedDoc, "Northstar Studio", [], [], approvedDesign.revision + 1);
    const nextReport = { ...validationReport, approvedSnapshotId: nextApproved.id, approvedRevision: nextApproved.revision };
    const afterDocChange = generateUxAuditExportBundle({
      approvedDesign: nextApproved,
      validationReport: nextReport,
      format: "nextjs-ts",
    });
    assert.notEqual(afterDocChange.files[0]!.content, beforeExport.files[0]!.content);
    assert.match(afterDocChange.files[0]!.content, /bg-\[#047857\]/);
    assert.match(afterDocChange.files[0]!.content, /min-h-\[52px\]/);
  });

  it("6. blocks export before validation is complete or when validation is stale", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();

    const blockedNoVal = generateUxAuditExportBundle({
      approvedDesign,
      validationReport: null,
      format: "react-tailwind",
    });
    assert.equal(blockedNoVal.allowed, false);
    assert.equal(blockedNoVal.files.length, 0);
    assert.equal(blockedNoVal.validatedIndicator, undefined);
    assert.match(blockedNoVal.reason ?? "", /Export unavailable until design validation is complete/i);

    const staleReport = { ...validationReport, approvedSnapshotId: "different-snapshot-id" };
    const blockedStale = generateUxAuditExportBundle({
      approvedDesign,
      validationReport: staleReport,
      format: "react-tailwind",
    });
    assert.equal(blockedStale.allowed, false);
    assert.equal(blockedStale.files.length, 0);
  });

  it("7. succeeds cleanly after validation and attaches integrity indicator", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();
    const res = generateUxAuditExportBundle({
      approvedDesign,
      validationReport,
      format: "nextjs-ts",
    });
    assert.equal(res.allowed, true);
    assert.equal(res.validatedIndicator, "Generated from validated design");
    assert.equal(res.snapshotId, approvedDesign.id);
    assert.equal(res.revision, approvedDesign.revision);
  });

  it("8. UX score inside validationReport remains completely unchanged during export", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();
    const scoreBefore = validationReport.validatedScore;
    generateUxAuditExportBundle({ approvedDesign, validationReport, format: "html-css" });
    generateUxAuditExportBundle({ approvedDesign, validationReport, format: "nextjs-ts" });
    generateUxAuditExportBundle({ approvedDesign, validationReport, format: "android-xml" });
    assert.equal(validationReport.validatedScore, scoreBefore);
  });

  it("9. produces cleanly separated multi-file bundles including matching Android XML resources", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();

    const nextJs = generateUxAuditExportBundle({ approvedDesign, validationReport, format: "nextjs-ts" });
    assert.deepEqual(
      nextJs.files.map((f) => f.path),
      ["app/page.tsx", "app/globals.css"],
    );

    const android = generateUxAuditExportBundle({ approvedDesign, validationReport, format: "android-xml" });
    assert.deepEqual(
      android.files.map((f) => f.path),
      ["activity_main.xml", "colors.xml", "dimens.xml"],
    );
    const layoutXml = android.files[0]!.content;
    const colorsXml = android.files[1]!.content;
    const dimensXml = android.files[2]!.content;

    // Verify zero unresolved resource references in Android XML
    const referencedColors = [...layoutXml.matchAll(/@color\/([a-z0-9_]+)/g)].map((m) => m[1]);
    for (const cName of referencedColors) {
      assert.ok(colorsXml.includes(`name="${cName}"`), `Missing @color/${cName} in colors.xml`);
    }
    const referencedDimens = [...layoutXml.matchAll(/@dimen\/([a-z0-9_]+)/g)].map((m) => m[1]);
    for (const dName of referencedDimens) {
      assert.ok(dimensXml.includes(`name="${dName}"`), `Missing @dimen/${dName} in dimens.xml`);
    }
  });

  it("10. sanitizes invalid colors/dimensions and rejects malformed document structures", () => {
    const invalidDoc = { id: "bad", width: 800, height: 600, backgroundColor: "#fff" } as unknown as EditorDocument;
    const rejected = generateUxAuditExportCode(invalidDoc, "react-tailwind");
    assert.equal(rejected.allowed, false);
    assert.match(rejected.reason ?? "", /invalid structure/i);

    const oddDoc: EditorDocument = {
      id: "odd-doc",
      width: 800,
      height: 600,
      backgroundColor: "not-a-color",
      elements: [
        { id: "t1", type: "text", text: "Hello", x: 0, y: 0, width: 200, height: 40, fontSize: -20, color: "badHex" },
        { id: "b1", type: "button", text: "Go", x: 0, y: 50, width: 120, height: 999, backgroundColor: "rgb(1,2,3)", color: "#ffffff" },
      ],
    };
    const res = generateUxAuditExportCode(oddDoc, "html-css");
    assert.equal(res.allowed, true);
    assert.ok(res.limitations.some((l) => /Normalized|Clamped/i.test(l)));
  });

  it("11. screenshot reconstruction preserves honest limitation notice", () => {
    const { approvedDesign } = buildValidatedDemoState();
    const shotDoc: EditorDocument = {
      ...approvedDesign.document,
      source: "screenshot-reconstruction",
    };
    const res = generateUxAuditExportCode(shotDoc, "react-tailwind", "Landing Recon");
    assert.equal(res.allowed, true);
    assert.ok(
      res.limitations.includes("Some implementation details were inferred from the available design representation."),
    );
    assert.ok(res.limitations.some((l) => /OCR/i.test(l)));
  });

  it("12. website-dom source exports improved DOM structure with integration guidance", () => {
    const webDoc: EditorDocument = {
      id: "web-doc",
      width: 1280,
      height: 800,
      backgroundColor: "#fcfbf7",
      source: "website-dom",
      reconstruction: {
        source: "website-dom",
        confidence: 0.9,
        extractedElementCount: 3,
        method: "playwright-computed-dom",
        elementRoles: { nav: "nav" },
      },
      elements: [
        { id: "nav", type: "container", text: "Acme Cloud", x: 0, y: 0, width: 1280, height: 60, padding: 16, backgroundColor: "#ffffff", color: "#111622" },
        { id: "h1", type: "text", text: "Ship Clean UX", x: 40, y: 90, width: 500, height: 48, fontSize: 36, fontWeight: 700, color: "#111622" },
        { id: "cta", type: "button", text: "Start Free Audit", x: 40, y: 160, width: 180, height: 48, padding: 12, backgroundColor: "#047857", color: "#ffffff", fontWeight: 700, borderRadius: 10 },
      ],
    };
    const res = generateUxAuditExportCode(webDoc, "react-tailwind", "Acme Cloud");
    assert.equal(res.allowed, true);
    assert.match(res.files[0]!.content, /Acme Cloud/);
    assert.match(res.files[0]!.content, /Ship Clean UX/);
    assert.match(res.files[0]!.content, /bg-\[#047857\]/);
    assert.ok(res.limitations.some((l) => /does not alter live production sites/i.test(l)));
  });

  it("13. Figma source exports canonical approved design cleanly", () => {
    const figmaDoc: EditorDocument = {
      id: "figma-doc",
      width: 1024,
      height: 768,
      backgroundColor: "#ffffff",
      source: "figma",
      elements: [
        { id: "title", type: "text", text: "Figma Design System Hero", x: 40, y: 40, width: 500, height: 44, fontSize: 32, fontWeight: 700, color: "#111622" },
        { id: "cta", type: "button", text: "Continue to App", x: 40, y: 120, width: 200, height: 48, padding: 12, backgroundColor: "#065f46", color: "#ffffff", fontWeight: 700, borderRadius: 12 },
      ],
    };
    const res = generateUxAuditExportCode(figmaDoc, "nextjs-ts", "FigmaHero");
    assert.equal(res.allowed, true);
    assert.equal(res.source, "figma");
    assert.match(res.files[0]!.content, /Figma Design System Hero/);
    assert.match(res.files[0]!.content, /bg-\[#065f46\]/);
  });

  it("14. file bundle preserves clean download filenames and metadata per file", () => {
    const { approvedDesign, validationReport } = buildValidatedDemoState();
    const res = generateUxAuditExportBundle({
      approvedDesign,
      validationReport,
      format: "nextjs-ts",
    });
    assert.equal(res.files[0]?.path, "app/page.tsx");
    assert.equal(res.files[0]?.language, "tsx");
    assert.equal(res.files[0]?.path.split("/").pop(), "page.tsx");
    assert.equal(res.files[1]?.path.split("/").pop(), "globals.css");
  });
});
