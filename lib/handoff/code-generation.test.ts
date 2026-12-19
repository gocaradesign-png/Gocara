import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CODE_TARGETS } from "../domain/code-generation.ts";
import type { EditorDocument } from "../domain/editor.ts";
import { getDatabase } from "../db/database.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  createSampleDemoBundle,
  validateApprovedDesign,
} from "../workspace/dual-pane-helpers.ts";
import { createZipArchive, parseZipEntryNames } from "../workspace/zip-archive.ts";
import {
  generateProductionCodePackage,
  resolveCodeGenerationStatus,
  validateCanonicalApprovalForCodegen,
} from "./code-generator.ts";
import { buildDeveloperHandoff, extractDesignTokenBundle } from "./developer-handoff.ts";

function buildValidatedTestState() {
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
    originalSnapshot,
    approvedDesign: draft.snapshot,
    validationReport: validation.report,
  };
}

describe("Phase 10 — Production Code & Developer Handoff", () => {
  it("1. strictly gates code generation behind canonical approvedDesign & passing validationReport", () => {
    const { approvedDesign, validationReport } = buildValidatedTestState();

    // Missing approvedDesign
    const missingApproved = validateCanonicalApprovalForCodegen({
      approvedDesign: null,
      validationReport,
    });
    assert.equal(missingApproved.allowed, false);
    assert.equal(missingApproved.status, "unavailable");

    // Failed validation report
    const failedValidation = validateCanonicalApprovalForCodegen({
      approvedDesign,
      validationReport: {
        ...validationReport,
        validationFailed: true,
        summary: { ...validationReport.summary, passed: false },
      },
    });
    assert.equal(failedValidation.allowed, false);
    assert.equal(failedValidation.status, "unavailable");

    // Stale validation revision
    const staleRevision = validateCanonicalApprovalForCodegen({
      approvedDesign: { ...approvedDesign, revision: approvedDesign.revision + 1 },
      validationReport,
    });
    assert.equal(staleRevision.allowed, false);
    assert.equal(staleRevision.status, "outdated");

    // Pending unapproved edits in updatedDesign
    const unapprovedDraft = {
      ...approvedDesign,
      revision: approvedDesign.revision + 1,
    };
    const pendingEdits = generateProductionCodePackage({
      projectId: "proj-northstar",
      projectName: "Northstar Studio",
      target: "react-tailwind",
      approvedDesign,
      validationReport,
      updatedDesign: unapprovedDraft,
    });
    assert.equal(pendingEdits.allowed, false);
    assert.equal(pendingEdits.status, "outdated");
    assert.equal(pendingEdits.files.length, 0);
  });

  it("2. tracks ready, generating, generated, outdated, and failed statuses accurately", () => {
    const { approvedDesign, validationReport } = buildValidatedTestState();

    assert.equal(
      resolveCodeGenerationStatus({
        approvedDesign,
        validationReport,
        selectedTarget: "react-tailwind",
      }),
      "ready",
    );

    assert.equal(
      resolveCodeGenerationStatus({
        approvedDesign,
        validationReport,
        isGenerating: true,
        selectedTarget: "react-tailwind",
      }),
      "generating",
    );

    assert.equal(
      resolveCodeGenerationStatus({
        approvedDesign,
        validationReport,
        generationError: "Network timeout",
        selectedTarget: "react-tailwind",
      }),
      "failed",
    );

    const pkg = generateProductionCodePackage({
      projectId: "proj-northstar",
      projectName: "Northstar Studio",
      target: "react-tailwind",
      approvedDesign,
      validationReport,
      updatedDesign: approvedDesign,
    });
    assert.equal(pkg.allowed, true);
    assert.equal(pkg.status, "generated");

    // Same snapshot & target -> generated
    assert.equal(
      resolveCodeGenerationStatus({
        approvedDesign,
        validationReport,
        updatedDesign: approvedDesign,
        lastGenerated: {
          target: "react-tailwind",
          approvedSnapshotId: pkg.approvedSnapshotId,
          approvedRevision: pkg.approvedRevision,
          approvedDesignHash: pkg.approvedDesignHash,
        },
        selectedTarget: "react-tailwind",
      }),
      "generated",
    );

    // Design edited -> outdated
    assert.equal(
      resolveCodeGenerationStatus({
        approvedDesign,
        validationReport,
        updatedDesign: { ...approvedDesign, revision: approvedDesign.revision + 1 },
        lastGenerated: {
          target: "react-tailwind",
          approvedSnapshotId: pkg.approvedSnapshotId,
          approvedRevision: pkg.approvedRevision,
          approvedDesignHash: pkg.approvedDesignHash,
        },
        selectedTarget: "react-tailwind",
      }),
      "outdated",
    );
  });

  it("3. extracts exact spacing & visual tokens without silent rounding and preserves real brand image metadata", () => {
    const baseBundle = createSampleDemoBundle("northstar");
    const customDoc: EditorDocument = {
      ...baseBundle.document,
      id: "doc-exact-tokens",
      source: "figma",
      backgroundColor: "#FCFBF7",
      elements: [
        {
          id: "header-logo",
          type: "image",
          text: "Gocara Wordmark Logo",
          x: 24,
          y: 20,
          width: 164,
          height: 40,
          figmaNodeId: "10:42",
        },
        ...baseBundle.document.elements.map((el) =>
          el.type === "button" ? { ...el, padding: 12, margin: 12, borderRadius: 10 } : el,
        ),
      ],
    };

    const originalSnap = createDesignSnapshot(customDoc, "Precision Brand Landing");
    const draft = applyFixesToDesignSnapshot(
      originalSnap,
      baseBundle.fixes,
      baseBundle.fixes.map((f) => f.id),
    );
    const validation = validateApprovedDesign(
      draft.snapshot,
      baseBundle.baselineScore,
      draft.fixes,
      customDoc,
    );
    const snapshot = draft.snapshot;
    const tokens = extractDesignTokenBundle(snapshot.document);

    // 12px must remain 12px (never silently coerced to 8px or 16px)
    assert.ok(tokens.spacing.valuesPx.includes(12));
    assert.ok(tokens.spacing.paddingValuesPx.includes(12));
    assert.ok(tokens.spacing.marginValuesPx.includes(12));
    assert.equal(tokens.colors.canvasBackground, "#FCFBF7");
    assert.ok(tokens.colors.primary);
    assert.ok(tokens.colors.text);
    assert.ok(tokens.radius.valuesPx.includes(10));

    const handoff = buildDeveloperHandoff({
      projectId: "proj-precision",
      projectName: "Precision Brand Landing",
      approvedDesign: snapshot,
      validationReport: validation.report,
    });

    const imageComponent = handoff.components.find((c) => c.kind === "Image");
    assert.ok(imageComponent);
    assert.equal(imageComponent.figmaNodeId, "10:42");
    assert.equal(imageComponent.assetMetadata?.preserved, true);
    assert.equal(imageComponent.assetMetadata?.label, "Gocara Wordmark Logo");

    // Screenshot / single-frame source must explicitly mark responsive evidence as not-available
    assert.equal(handoff.responsive.evidenceStatus, "not-available");
    assert.equal(handoff.accessibility.targetSizeChecks[0]?.passesMinimum, true);

    const pkg = generateProductionCodePackage({
      projectId: "proj-precision",
      projectName: "Precision Brand Landing",
      target: "react-tailwind",
      approvedDesign: snapshot,
      validationReport: validation.report,
      updatedDesign: snapshot,
    });
    assert.equal(pkg.allowed, true);
    const assetDoc = pkg.files.find((f) => f.path === "assets/ASSETS.md");
    assert.ok(assetDoc, "Expected assets/ASSETS.md when brand/image asset exists");
    assert.match(assetDoc.content, /Gocara Wordmark Logo/);
  });

  it("4. generates complete multi-file packages for all 6 supported code targets with tokens and README.md", () => {
    const { approvedDesign, validationReport } = buildValidatedTestState();
    const scoreBefore = validationReport.validatedScore;

    for (const target of CODE_TARGETS) {
      const pkg = generateProductionCodePackage({
        projectId: "proj-northstar",
        projectName: "Northstar Studio",
        target,
        approvedDesign,
        validationReport,
        updatedDesign: approvedDesign,
      });

      assert.equal(pkg.allowed, true, `Expected ${target} generation to succeed`);
      assert.equal(pkg.validatedIndicator, "Generated from validated approvedDesign");
      assert.ok(pkg.approvedDesignHash && pkg.approvedDesignHash.length >= 16);

      const paths = pkg.files.map((f) => f.path);
      assert.ok(paths.includes("README.md"), `${target} missing README.md`);
      assert.ok(paths.includes("design-tokens/tokens.json"), `${target} missing tokens.json`);
      assert.ok(paths.includes("design-tokens/tokens.css"), `${target} missing tokens.css`);

      for (const file of pkg.files) {
        assert.ok(file.content.trim().length > 20, `${target}:${file.path} should not be empty`);
        assert.doesNotMatch(file.content, /lorem ipsum/i, `${target}:${file.path} must not contain lorem ipsum`);
      }

      if (target === "android-xml") {
        assert.ok(paths.includes("res/values/strings.xml"));
        assert.ok(paths.includes("res/values/colors.xml"));
        assert.ok(paths.includes("res/values/dimens.xml"));
      } else if (target === "flutter-dart") {
        assert.ok(paths.includes("lib/theme/design_tokens.dart"));
        assert.ok(paths.includes("lib/screens/approved_screen.dart"));
        assert.ok(paths.includes("lib/widgets/design_components.dart"));
      } else if (target === "nextjs-ts") {
        assert.ok(paths.includes("app/page.tsx"));
        assert.ok(paths.includes("app/globals.css"));
      }
    }

    // Score & approvedDesign remain strictly unmodified
    assert.equal(validationReport.validatedScore, scoreBefore);
  });

  it("5. builds a valid ZIP archive containing all generated files under gocara-export/", () => {
    const { approvedDesign, validationReport } = buildValidatedTestState();
    const pkg = generateProductionCodePackage({
      projectId: "proj-northstar",
      projectName: "Northstar Studio",
      target: "nextjs-ts",
      approvedDesign,
      validationReport,
      updatedDesign: approvedDesign,
    });

    assert.equal(pkg.allowed, true);
    const zipBytes = createZipArchive(pkg.files, "gocara-export");
    // PKZIP local file header signature
    assert.equal(zipBytes[0], 0x50);
    assert.equal(zipBytes[1], 0x4b);
    assert.equal(zipBytes[2], 0x03);
    assert.equal(zipBytes[3], 0x04);

    const entries = parseZipEntryNames(zipBytes);
    assert.ok(entries.includes("gocara-export/README.md"));
    assert.ok(entries.includes("gocara-export/design-tokens/tokens.json"));
    assert.ok(entries.includes("gocara-export/design-tokens/tokens.css"));
    assert.ok(entries.includes("gocara-export/app/page.tsx"));
    assert.equal(entries.length, pkg.files.length);
  });

  it("6. persists and retrieves CodeGenerationRecord entries safely via db.codeGenerations", async () => {
    const db = getDatabase({ memory: true, forceNew: true });
    await db.init();

    const first = await db.codeGenerations.recordGeneration({
      id: "cg-1",
      projectId: "proj-1",
      userId: "user-1",
      target: "react-tailwind",
      approvedSnapshotId: "snap-1",
      approvedRevision: 2,
      approvedDesignHash: "hash-abc",
      generatedCodeVersion: "v2-hashabc",
      fileCount: 6,
      status: "generated",
      generatedAt: "2026-12-19T10:00:00.000Z",
    });

    const second = await db.codeGenerations.recordGeneration({
      id: "cg-2",
      projectId: "proj-1",
      userId: "user-1",
      target: "nextjs-ts",
      approvedSnapshotId: "snap-1",
      approvedRevision: 2,
      approvedDesignHash: "hash-abc",
      generatedCodeVersion: "v2-hashabc",
      fileCount: 7,
      status: "generated",
      generatedAt: "2026-12-19T10:05:00.000Z",
    });

    const listed = await db.codeGenerations.listByProject("proj-1");
    assert.equal(listed.length, 2);
    assert.equal(listed[0]?.id, second.id);
    assert.equal(listed[1]?.id, first.id);
  });
});
