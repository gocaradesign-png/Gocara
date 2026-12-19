import test from "node:test";
import assert from "node:assert/strict";
import { GocaraDatabase } from "../db/database.ts";
import { MemoryStorageAdapter } from "../db/adapters/memory-adapter.ts";
import { INITIAL_DATABASE_SCHEMA } from "../db/schema.ts";
import type { EditorDocument } from "../domain/editor.ts";
import type { FigmaExtractedFrameData } from "../domain/figma.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  validateApprovedDesign,
  type DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";
import { applyManualIssueFixToSnapshot } from "../workspace/per-issue-fix-helpers.ts";
import {
  buildFigmaConnectionStatus,
  inspectFigmaTokenCookie,
  saveUserFigmaOAuthCredential,
} from "./figma-oauth.ts";
import {
  convertFigmaExtractedFrameToEditorDocument,
  convertFigmaFrameToEditorDocument,
} from "./frame-converter.ts";
import { evaluateFigmaSyncState, executeControlledFigmaSync } from "./sync-service.ts";
import { clearAllSyncSessions } from "./sync-session.ts";

function createValidFigmaCredential(userId = "user-figma-1", expired = false) {
  const now = Date.now();
  return {
    userId,
    accessToken: "figu_valid_test_token_12345",
    figmaUserId: "9988776655",
    scope: "file_content:read",
    issuedAt: expired ? now - 7200_000 : now,
    expiresAt: expired ? now - 3600_000 : now + 3600_000,
  };
}

function createSampleFigmaFixDocument(): {
  doc: EditorDocument;
  fixes: DualPaneFixItem[];
} {
  const doc: EditorDocument = {
    id: "doc-figma-FileKeyAbc123-10_20",
    source: "figma",
    width: 1280,
    height: 800,
    backgroundColor: "#FFFFFF",
    elements: [
      {
        id: "figma-node-10_21",
        type: "button",
        text: "Upgrade",
        x: 40,
        y: 80,
        width: 160,
        height: 32,
        color: "#FFFFFF",
        backgroundColor: "#111622",
        fontSize: 14,
        fontWeight: 600,
        figmaNodeId: "10:21",
      },
      {
        id: "figma-node-10_22",
        type: "text",
        text: "Subtitle copy",
        x: 40,
        y: 140,
        width: 300,
        height: 24,
        color: "#94A3B8",
        backgroundColor: "#FFFFFF",
        fontSize: 15,
        figmaNodeId: "10:22",
      },
    ],
  };

  const fixes: DualPaneFixItem[] = [
    {
      id: "figma-fix-touch",
      number: 1,
      pinLabel: "1",
      pinPosition: { xPercent: 10, yPercent: 10 },
      title: "Small Figma CTA button height",
      axis: "UX",
      category: "accessibility",
      categoryLabel: "Touch Target",
      severity: "high",
      targetElementId: "figma-node-10_21",
      affectedElementName: "Upgrade",
      whatIsWrong: "Button height is 32px (< 44px).",
      whyItHurtsConversion: "Undersized touch target.",
      recommendation: "Increase height to >= 44px.",
      scoreBoost: 12,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { height: 46 },
      structuredChange: {
        elementId: "figma-node-10_21",
        elementLabel: "Upgrade",
        property: "Height",
        propertyPath: "height",
        originalValue: "32px",
        updatedValue: "46px",
        figmaCategory: "geometry",
        figmaProperty: "height",
      },
    },
    {
      id: "figma-fix-contrast",
      number: 2,
      pinLabel: "2",
      pinPosition: { xPercent: 10, yPercent: 20 },
      title: "Low contrast subtitle",
      axis: "UX",
      category: "color-contrast",
      categoryLabel: "Color & Contrast",
      severity: "medium",
      targetElementId: "figma-node-10_22",
      affectedElementName: "Subtitle copy",
      whatIsWrong: "Light slate text on white surface.",
      whyItHurtsConversion: "Low legibility.",
      recommendation: "Darken color to #111622.",
      scoreBoost: 8,
      applied: false,
      status: "detected",
      hasReliableTarget: true,
      patch: { color: "#111622" },
      structuredChange: {
        elementId: "figma-node-10_22",
        elementLabel: "Subtitle copy",
        property: "Text Color",
        propertyPath: "fills.0.color",
        originalValue: "#94A3B8",
        updatedValue: "#111622",
        figmaCategory: "color",
        figmaProperty: "color",
      },
    },
  ];

  return { doc, fixes };
}

test("OAuth: detects expired Figma OAuth cookie and reports authorization-required without exposing tokens", async () => {
  const secret = "phase9-test-secret-key-32-bytes!!";
  const { cookieValue } = await saveUserFigmaOAuthCredential({
    userId: "user-1",
    token: {
      accessToken: "figu_secret_should_never_leak",
      expiresInSeconds: 60,
      figmaUserId: "1234567890",
      scope: "file_content:read",
    },
    issuedAt: Date.now() - 120_000, // already expired 60s ago
    secret,
  });

  const inspected = await inspectFigmaTokenCookie(cookieValue, "user-1", secret);
  assert.equal(inspected.credential, null);
  assert.equal(inspected.expired, true);

  const status = buildFigmaConnectionStatus(inspected.credential, { expired: inspected.expired });
  assert.equal(status.connected, false);
  assert.equal(status.authorizationState, "authorization-required");
  assert.equal(JSON.stringify(status).includes("figu_secret"), false);
});

test("Import integrity: preserves brand/logo assets, strokes, alignment, page metadata, and omits unknown missing values", () => {
  const frame: FigmaExtractedFrameData = {
    fileKey: "FigmaKey99",
    fileName: "Brand System",
    pageName: "Landing Page",
    rootNodeId: "1:10",
    rootNodeName: "Hero Frame",
    width: 1200,
    height: 720,
    backgroundColor: "#FFFFFF",
    nodes: [
      {
        nodeId: "1:11",
        nodeName: "Company Logo",
        nodeType: "VECTOR",
        fills: [],
        strokes: [],
        isImageAsset: true,
        x: 40,
        y: 24,
        width: 120,
        height: 32,
        parentId: "1:10",
        depth: 1,
      },
      {
        nodeId: "1:12",
        nodeName: "Centered Headline",
        nodeType: "TEXT",
        characters: "Design cleanly",
        fills: [], // intentionally missing fills
        strokes: [],
        // intentionally omit fontSize & fontWeight to ensure zero silent fabrication
        textAlignHorizontal: "CENTER",
        x: 200,
        y: 120,
        width: 500,
        height: 48,
        parentId: "1:10",
        depth: 1,
      },
      {
        nodeId: "1:13",
        nodeName: "Card Box",
        nodeType: "FRAME",
        fills: ["#FCFBF7"],
        strokes: ["#E6E3DA"],
        cornerRadius: 12,
        paddingTop: 20,
        x: 40,
        y: 200,
        width: 400,
        height: 200,
        parentId: "1:10",
        depth: 1,
      },
    ],
  };

  const doc = convertFigmaExtractedFrameToEditorDocument(frame, { sourceDesignInputId: "in-1" });
  const logoEl = doc.elements.find((e) => e.figmaNodeId === "1:11");
  const textEl = doc.elements.find((e) => e.figmaNodeId === "1:12");
  const cardEl = doc.elements.find((e) => e.figmaNodeId === "1:13");

  assert.equal(logoEl?.type, "image");
  assert.equal(doc.reconstruction?.elementRoles?.[logoEl!.id], "logo");
  assert.equal(textEl?.alignment, "center");
  assert.equal(textEl?.color, undefined, "Missing Figma fill must not fabricate hex color");
  assert.equal(textEl?.fontSize, undefined, "Missing Figma fontSize must not fabricate size");
  assert.equal(doc.reconstruction?.borderColors?.[cardEl!.id], "#E6E3DA");
  assert.equal(doc.reconstruction?.pageTitle, "Brand System · Landing Page");

  // Empty/missing node tree falls back safely without inventing elements
  const emptyDoc = convertFigmaExtractedFrameToEditorDocument({
    fileKey: "FigmaKey99",
    fileName: "Empty",
    rootNodeId: "99:99",
    rootNodeName: "Empty Frame",
    width: 1200,
    height: 700,
    backgroundColor: "#FFFFFF",
    nodes: [],
  });
  assert.equal(emptyDoc.id, "doc-figma-FigmaKey99-99_99");
  assert.throws(() => convertFigmaFrameToEditorDocument({ fileKey: "" }), /fileKey is required/);
});

test("Controlled Sync: enforces auth, project ownership, Figma connection, validation, and canonical approvedDesign exclusivity", async () => {
  clearAllSyncSessions();
  const db = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
  await db.init();
  await db.projects.create({
    id: "proj-figma-sync",
    name: "Figma Project",
    initial: "F",
    type: "WEBSITE",
    status: "In progress",
    updated: "Now",
    tone: "mint",
    ownerId: "user-owner",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const { doc, fixes } = createSampleFigmaFixDocument();
  const baseline = createDesignSnapshot(doc, "Figma Project");
  const cred = createValidFigmaCredential("user-owner");

  // 1. Staged AI fix (not yet approved/validated) CANNOT sync
  const stagedAi = applyFixesToDesignSnapshot(baseline, fixes, ["figma-fix-touch"]);
  const unapprovedRes = await executeControlledFigmaSync({
    db,
    userId: "user-owner",
    projectId: "proj-figma-sync",
    credential: cred,
    originalDocument: doc,
    approvedDesign: null,
    updatedDesign: stagedAi.snapshot,
    validationReport: null,
  });
  assert.equal(unapprovedRes.ok, false);
  assert.equal(unapprovedRes.status, 409);

  // 2. Unauthenticated user rejected (401)
  const validApproved = validateApprovedDesign(stagedAi.snapshot, 65, stagedAi.fixes, doc);
  const unauthRes = await executeControlledFigmaSync({
    db,
    userId: "",
    projectId: "proj-figma-sync",
    credential: cred,
    originalDocument: doc,
    approvedDesign: stagedAi.snapshot,
    updatedDesign: stagedAi.snapshot,
    validationReport: validApproved.report,
  });
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.status, 401);

  // 3. Another user rejected (403)
  const wrongUserRes = await executeControlledFigmaSync({
    db,
    userId: "user-intruder",
    projectId: "proj-figma-sync",
    credential: createValidFigmaCredential("user-intruder"),
    originalDocument: doc,
    approvedDesign: stagedAi.snapshot,
    updatedDesign: stagedAi.snapshot,
    validationReport: validApproved.report,
  });
  assert.equal(wrongUserRes.ok, false);
  assert.equal(wrongUserRes.status, 403);

  // 4. Disconnected Figma rejected (401)
  const disconnectedRes = await executeControlledFigmaSync({
    db,
    userId: "user-owner",
    projectId: "proj-figma-sync",
    credential: null,
    originalDocument: doc,
    approvedDesign: stagedAi.snapshot,
    updatedDesign: stagedAi.snapshot,
    validationReport: validApproved.report,
  });
  assert.equal(disconnectedRes.ok, false);
  assert.equal(disconnectedRes.status, 401);
  assert.equal(disconnectedRes.syncState, "not-connected");

  // 5. Pending unapproved Manual Fix ahead of approvedDesign CANNOT sync
  const stagedManual = applyManualIssueFixToSnapshot({
    currentSnapshot: stagedAi.snapshot,
    fixes: validApproved.verifiedFixes,
    issueId: "figma-fix-contrast",
    elementId: "figma-node-10_22",
    patch: { color: "#111622" },
  });
  assert.equal(stagedManual.accepted, true);
  const unapprovedManualSync = await executeControlledFigmaSync({
    db,
    userId: "user-owner",
    projectId: "proj-figma-sync",
    credential: cred,
    originalDocument: doc,
    approvedDesign: stagedAi.snapshot,
    updatedDesign: stagedManual.snapshot, // ahead of approvedDesign!
    validationReport: validApproved.report,
  });
  assert.equal(unapprovedManualSync.ok, false);
  assert.equal(unapprovedManualSync.status, 409);

  // 6. Successful sync of validated approvedDesign -> Version 01, persisted in repository + idempotent replay
  const success1 = await executeControlledFigmaSync({
    db,
    userId: "user-owner",
    projectId: "proj-figma-sync",
    credential: cred,
    originalDocument: doc,
    approvedDesign: stagedAi.snapshot,
    updatedDesign: stagedAi.snapshot,
    validationReport: validApproved.report,
  });
  assert.equal(success1.ok, true);
  if (success1.ok) {
    assert.equal(success1.record.versionLabel, "Version 01");
    assert.equal(success1.record.fileKey, "FileKeyAbc123");
    assert.equal(success1.record.nodeId, "10:21");
    assert.equal(success1.syncSnapshot.status, "synced");
    assert.equal(success1.syncSnapshot.history.length, 1);
  }

  const replay = await executeControlledFigmaSync({
    db,
    userId: "user-owner",
    projectId: "proj-figma-sync",
    credential: cred,
    originalDocument: doc,
    approvedDesign: stagedAi.snapshot,
    updatedDesign: stagedAi.snapshot,
    validationReport: validApproved.report,
  });
  assert.equal(replay.ok, true);
  if (replay.ok) {
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.syncSnapshot.history.length, 1);
  }

  // 7. Stale detection when a newer approved version is validated
  const validApprovedV2 = validateApprovedDesign(stagedManual.snapshot, 65, stagedManual.fixes, doc);
  const staleCheck = evaluateFigmaSyncState({
    figmaConnected: true,
    approvedDesign: stagedManual.snapshot,
    updatedDesign: stagedManual.snapshot,
    validationReport: validApprovedV2.report,
    history: await db.figmaSyncs.listByProject("proj-figma-sync"),
  });
  assert.equal(staleCheck.status, "stale");
  assert.equal(staleCheck.eligible, true);
  assert.equal(staleCheck.lastSyncedVersion, 1);
  assert.equal(staleCheck.currentApprovedRevision, stagedManual.snapshot.revision);

  // 8. Sync failure + recovery retry: failed sync preserves approvedDesign & previous Version 01, retry creates synced Version 03
  const approvedHashBefore = JSON.stringify(stagedManual.snapshot.document);
  const failedSync = await executeControlledFigmaSync({
    db,
    userId: "user-owner",
    projectId: "proj-figma-sync",
    credential: cred,
    originalDocument: doc,
    approvedDesign: stagedManual.snapshot,
    updatedDesign: stagedManual.snapshot,
    validationReport: validApprovedV2.report,
    verifyFigmaTarget: async () => ({
      ok: false,
      status: 502,
      error: "Simulated Figma API timeout",
    }),
  });
  assert.equal(failedSync.ok, false);
  assert.equal(failedSync.syncState, "failed");
  assert.equal(JSON.stringify(stagedManual.snapshot.document), approvedHashBefore);
  const histAfterFail = await db.figmaSyncs.listByProject("proj-figma-sync");
  assert.equal(histAfterFail.length, 2);
  assert.equal(histAfterFail[0]?.status, "failed");
  assert.equal(histAfterFail[1]?.status, "synced");

  const retrySuccess = await executeControlledFigmaSync({
    db,
    userId: "user-owner",
    projectId: "proj-figma-sync",
    credential: cred,
    originalDocument: doc,
    approvedDesign: stagedManual.snapshot,
    updatedDesign: stagedManual.snapshot,
    validationReport: validApprovedV2.report,
    forceRetry: true,
    verifyFigmaTarget: async () => ({ ok: true, fileName: "Brand System" }),
  });
  assert.equal(retrySuccess.ok, true);
  if (retrySuccess.ok) {
    assert.equal(retrySuccess.record.versionLabel, "Version 03");
    assert.equal(retrySuccess.syncSnapshot.status, "synced");
    assert.equal(retrySuccess.syncSnapshot.history.length, 3);
  }
});
