import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

// Domain & Repository
import { JsonFileStorageAdapter } from "../../lib/db/adapters/json-file-adapter.ts";
import { INITIAL_DATABASE_SCHEMA } from "../../lib/db/schema.ts";
import { GocaraDatabase } from "../../lib/db/index.ts";
import { ProjectService } from "../../lib/projects/service.ts";
import { VersionService } from "../../lib/versions/version-service.ts";

// Figma & Editor Conversion
import { convertFigmaFrameToEditorDocument } from "../../lib/figma/frame-converter.ts";
import { buildFigmaBridgeMutationManifest } from "../../lib/figma/bridge-mutation-builder.ts";
import { processSyncPayloadRequest, processGetSyncPayload } from "../../lib/figma/sync-payload-schema.ts";
import { clearAllSyncSessions } from "../../lib/figma/sync-session.ts";

// UX Audit & Simulation & Certificate
import { simulateAttentionHeatmap } from "../../lib/ai/attention-simulation.ts";
import { generateAuditCertificateData } from "../../lib/export/audit-certificate.ts";
import type { EditorDocument } from "../../lib/domain/editor.ts";

test("E2E Workspace Lifecycle: Project -> Ingestion -> Audit -> Refinement -> Snapshot -> Bridge Sync -> Certificate", async () => {
  clearAllSyncSessions();
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "gocara-e2e-"));
  const dbFile = path.join(tempDir, "e2e-test-db.json");

  try {
    const adapter = new JsonFileStorageAdapter(dbFile, INITIAL_DATABASE_SCHEMA);
    const gocaraDb = new GocaraDatabase(adapter);
    await gocaraDb.init();
    const projectService = new ProjectService(gocaraDb);
    const versionService = new VersionService(gocaraDb.versions);

    // 1. Project Creation
    const project = await projectService.createProject({
      name: "E2E Enterprise Portal",
      description: "Full end-to-end lifecycle verification test",
      type: "WEBSITE",
      ownerId: "user-admin-1",
    });

    assert.ok(project.id);
    assert.equal(project.name, "E2E Enterprise Portal");
    assert.equal(project.type, "WEBSITE");

    // 2. Design Ingestion (Figma Import Conversion)
    const initialDoc: EditorDocument = convertFigmaFrameToEditorDocument({
      fileKey: "portalFileKey987",
      nodeId: "100:1",
      name: "Landing Hero Frame",
      width: 1280,
      height: 800,
      backgroundColor: "#ffffff",
    });

    assert.equal(initialDoc.width, 1280);
    assert.equal(initialDoc.height, 800);
    assert.ok(initialDoc.elements.length >= 3);
    const initialButton = initialDoc.elements.find((e) => e.type === "button");
    assert.ok(initialButton, "Initial design must contain an interactive button");
    assert.equal(initialButton.figmaNodeId, "100:1");

    // 3. Synthetic User Attention Simulation on Initial Design
    const initialSimulation = simulateAttentionHeatmap(initialDoc);
    assert.ok(initialSimulation.zones.length >= 3);
    assert.ok(initialSimulation.summary.overallClarityScore > 50);
    assert.equal(initialSimulation.documentId, initialDoc.id);

    // 4. Design Refinement / UX Fix Application
    // We improve the button: expand touch target, enhance contrast, adjust typography
    const modifiedElements = initialDoc.elements.map((el) => {
      if (el.type === "button") {
        return {
          ...el,
          text: "Start Free Trial Today", // content fix
          width: 200,                    // geometry fix
          height: 48,                    // geometry fix
          fontSize: 16,                  // typography fix
          fontWeight: 700,               // typography fix
          backgroundColor: "#166534",    // color contrast fix (AAA)
          padding: 14,                   // layout fix
          margin: 16,                    // layout fix
        };
      }
      if (el.type === "text" && el.fontSize && el.fontSize >= 20) {
        return {
          ...el,
          text: "Enterprise Portal · Audited & Secured",
          color: "#0f172a",
        };
      }
      return el;
    });

    const modifiedDoc: EditorDocument = {
      ...initialDoc,
      elements: modifiedElements,
    };

    // 5. Attention Simulation on Refined Design
    const refinedSimulation = simulateAttentionHeatmap(modifiedDoc);
    assert.ok(refinedSimulation.summary.overallClarityScore >= initialSimulation.summary.overallClarityScore);
    const refinedButtonZone = refinedSimulation.zones.find((z) => z.elementType === "button");
    assert.ok(refinedButtonZone);
    assert.ok(refinedButtonZone.score >= 0.75, "Refined CTA button must have top-tier visual saliency");

    // 6. Version History Snapshot & Progressive Delta
    const snapshot1 = await versionService.saveVersionSnapshot({
      projectId: project.id,
      label: "v1.0 Baseline Intake",
      editorDocument: initialDoc,
      score: 72,
      source: "manual",
    });
    assert.equal(snapshot1.score, 72);

    const snapshot2 = await versionService.saveVersionSnapshot({
      projectId: project.id,
      label: "v1.1 CTA Contrast & Touch Envelope Fix",
      editorDocument: modifiedDoc,
      score: 88,
      source: "improvement",
      notes: "Expanded button padding to 14px and boosted contrast to WCAG AAA",
    });
    assert.equal(snapshot2.score, 88);

    // Verify computed delta
    const versions = await versionService.getVersions(project.id);
    assert.equal(versions.length, 2);
    const latestVersion = versions.find((v) => v.id === snapshot2.id);
    assert.ok(latestVersion);
    assert.equal(latestVersion.scoreDelta, 16); // 88 - 72 = +16

    // 7. Figma Bridge Mutation Engine & Two-Way Sync Payload
    const manifest = buildFigmaBridgeMutationManifest({
      initialDocument: initialDoc,
      modifiedDocument: modifiedDoc,
      fileKey: "portalFileKey987",
      rootNodeId: "100:1",
    });

    assert.ok(manifest.totalMutations >= 5);
    assert.ok(manifest.summary.colorFixes >= 1);
    assert.ok(manifest.summary.layoutFixes >= 1);
    assert.ok(manifest.summary.typographyFixes >= 1);
    assert.ok(manifest.summary.contentFixes >= 1);

    const syncPayloadResult = processSyncPayloadRequest({
      projectId: project.id,
      fileKey: "portalFileKey987",
      nodeId: "100:1",
      initialDocument: initialDoc,
      modifiedDocument: modifiedDoc,
    });

    assert.equal(syncPayloadResult.ok, true);
    if (syncPayloadResult.ok) {
      const syncSession = syncPayloadResult.session;
      assert.equal(syncSession.code.length, 6);
      assert.equal(syncSession.deepLinkUrl, "figma://file/portalFileKey987?node-id=100%3A1");

      // Verify retrieval by 6-character code
      const getResult = processGetSyncPayload(syncSession.code);
      assert.equal(getResult.ok, true);
      if (getResult.ok) {
        assert.equal(getResult.session.code, syncSession.code);
        assert.equal(getResult.session.manifest.totalMutations, manifest.totalMutations);
      }
    }

    // 8. Executive UX Audit Certificate Generation
    const certificate = generateAuditCertificateData({
      projectId: project.id,
      projectName: project.name,
      baselineScore: 72,
      currentScore: 88,
      improvementHistory: [
        {
          id: "imp-e2e-1",
          projectId: project.id,
          timestamp: new Date().toISOString(),
          title: "WCAG AAA Button Contrast & 48px Envelope",
          category: "accessibility",
          scoreBefore: 72,
          scoreAfter: 88,
          scoreDelta: 16,
          issuesBefore: 4,
          issuesAfter: 2,
          resolvedIssueCount: 2,
          remainingIssueCount: 2,
          status: "validated",
        },
      ],
    });

    assert.equal(certificate.projectId, project.id);
    assert.equal(certificate.baselineScore, 72);
    assert.equal(certificate.currentScore, 88);
    assert.equal(certificate.scoreDelta, 16);
    assert.equal(certificate.improvementPercentage, 22);
    assert.equal(certificate.ratingTier, "Optimal");
    assert.equal(certificate.verificationStamp.verified, true);
    assert.ok(certificate.verificationStamp.shaSignature.startsWith("GOCARA-VERIFIED-"));
    assert.equal(certificate.topResolvedIssues.length, 3);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
