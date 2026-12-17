import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getDatabase } from "../db/database.ts";
import { computeDualAxisScoresFromIssues } from "../audit/dual-axis-engine.ts";
import type { EditorDocument } from "../domain/editor.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  validateApprovedDesign,
  type DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";
import {
  generateCertificateId,
  signCertificateRecord,
  verifyCertificateRecordSignature,
  verifySignedCertificateToken,
} from "./signing.ts";
import {
  CertificateValidationError,
  issueServerCertificate,
  verifyPublicCertificate,
} from "./service.ts";
import { buildQrSvgData } from "./types.ts";

const TEST_SECRET = "test-certificate-hmac-secret-32-bytes!!";

function makeFixtureAudit() {
  const originalDocument: EditorDocument = {
    id: "doc-cert-test",
    source: "manual",
    width: 1200,
    height: 800,
    backgroundColor: "#ffffff",
    elements: [
      {
        id: "cta-primary",
        type: "button",
        text: "Complete Upgrade",
        x: 120,
        y: 360,
        width: 180,
        height: 36,
        backgroundColor: "#334155",
        color: "#94a3b8",
        fontSize: 14,
        fontWeight: 600,
        borderRadius: 8,
      },
    ],
  };

  const fixes: DualPaneFixItem[] = [
    {
      id: "fix-contrast-1",
      number: 1,
      pinLabel: "1",
      title: "Low Contrast Primary Button",
      axis: "UX",
      category: "accessibility",
      categoryLabel: "Contrast",
      severity: "critical",
      principle: "WCAG AA Contrast",
      whatIsWrong: "Button contrast is 2.3:1 (#94a3b8 on #334155).",
      whyItHurtsConversion: "Low contrast makes primary actions difficult to notice.",
      recommendation: "Update fill to #10b981 and text to #ffffff.",
      targetElementId: "cta-primary",
      hasReliableTarget: true,
      pinPosition: { xPercent: 20, yPercent: 46 },
      patch: { backgroundColor: "#10b981", color: "#ffffff", height: 48 },
      scoreBoost: 14,
      applied: false,
      status: "detected",
    },
  ];

  const baselineDualAxis = computeDualAxisScoresFromIssues(
    fixes.map((f) => ({
      axis: f.axis,
      category: f.category ?? "accessibility",
      severity: f.severity,
      principle: f.principle,
    })),
    originalDocument.elements.length,
  ).dualAxis;

  const baselineSnapshot = createDesignSnapshot(originalDocument, "Acme Checkout", [], [], 0);
  const applied = applyFixesToDesignSnapshot(baselineSnapshot, fixes, ["fix-contrast-1"]);
  const { report, verifiedFixes } = validateApprovedDesign(
    applied.snapshot,
    baselineDualAxis.overall,
    applied.fixes,
    originalDocument,
    baselineDualAxis,
  );

  return {
    originalDocument,
    approvedDesign: applied.snapshot,
    validationReport: report,
    fixes: verifiedFixes,
    baselineScore: baselineDualAxis.overall,
    baselineDualAxis,
  };
}

describe("Server-Verified Certificate System", () => {
  it("1. generates collision-safe random CERT IDs instead of deterministic projectId+second IDs", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const id = generateCertificateId();
      assert.match(id, /^CERT-[0-9A-F]{16}$/);
      assert.equal(ids.has(id), false);
      ids.add(id);
    }
  });

  it("2. rejects unvalidated or stale design snapshots before issuing", async () => {
    const fixture = makeFixtureAudit();
    const db = getDatabase({ memory: true, forceNew: true });

    await assert.rejects(
      () =>
        issueServerCertificate(
          {
            projectId: "proj-unval",
            projectName: "Unvalidated Draft",
            originalDocument: fixture.originalDocument,
            approvedDesign: fixture.approvedDesign,
            validationReport: null,
            fixes: fixture.fixes,
          },
          { db, secret: TEST_SECRET, issuerUserId: "user-1" },
        ),
      (err: unknown) => err instanceof CertificateValidationError && err.code === "UNVALIDATED",
    );

    await assert.rejects(
      () =>
        issueServerCertificate(
          {
            projectId: "proj-stale",
            projectName: "Stale Draft",
            originalDocument: fixture.originalDocument,
            approvedDesign: { ...fixture.approvedDesign, revision: fixture.approvedDesign.revision + 1 },
            validationReport: fixture.validationReport,
            fixes: fixture.fixes,
          },
          { db, secret: TEST_SECRET, issuerUserId: "user-1" },
        ),
      (err: unknown) => err instanceof CertificateValidationError && err.code === "UNVALIDATED",
    );
  });

  it("3. prevents client score spoofing when underlying elements are unchanged", async () => {
    const fixture = makeFixtureAudit();
    const db = getDatabase({ memory: true, forceNew: true });

    const uneditedSnapshot = createDesignSnapshot(
      fixture.originalDocument,
      "Spoof Attempt",
      ["fix-contrast-1"],
      [],
      1,
      fixture.originalDocument,
    );

    const issued = await issueServerCertificate(
      {
        projectId: "proj-spoof",
        projectName: "Spoof Attempt",
        baselineScore: fixture.baselineScore,
        baselineDualAxis: fixture.baselineDualAxis,
        originalDocument: fixture.originalDocument,
        approvedDesign: uneditedSnapshot,
        validationReport: {
          ...fixture.validationReport,
          approvedSnapshotId: uneditedSnapshot.id,
          approvedRevision: uneditedSnapshot.revision,
          validatedScore: 99,
          resolvedIssueIds: ["fix-contrast-1"],
        },
        fixes: fixture.fixes,
      },
      { db, secret: TEST_SECRET, issuerUserId: "user-1" },
    );

    assert.equal(issued.certificate.resolvedCount, 0);
    assert.equal(issued.certificate.currentScore, issued.certificate.baselineScore);
    assert.equal(issued.certificate.scoreDelta, 0);
  });

  it("4. issues HMAC-SHA256 certificate idempotently and verifies via repository + public endpoint logic", async () => {
    const fixture = makeFixtureAudit();
    const db = getDatabase({ memory: true, forceNew: true });

    const first = await issueServerCertificate(
      {
        projectId: "proj-real-1",
        projectName: "Northstar Live",
        auditedUrl: "https://northstar.example.com",
        baselineScore: fixture.baselineScore,
        baselineDualAxis: fixture.baselineDualAxis,
        originalDocument: fixture.originalDocument,
        approvedDesign: fixture.approvedDesign,
        validationReport: fixture.validationReport,
        fixes: fixture.fixes,
      },
      { db, secret: TEST_SECRET, issuerUserId: "secret-owner-99" },
    );

    const second = await issueServerCertificate(
      {
        projectId: "proj-real-1",
        projectName: "Northstar Live",
        auditedUrl: "https://northstar.example.com",
        baselineScore: fixture.baselineScore,
        baselineDualAxis: fixture.baselineDualAxis,
        originalDocument: fixture.originalDocument,
        approvedDesign: fixture.approvedDesign,
        validationReport: fixture.validationReport,
        fixes: fixture.fixes,
      },
      { db, secret: TEST_SECRET, issuerUserId: "secret-owner-99" },
    );

    // Idempotent for identical validated snapshot
    assert.equal(second.certificate.certificateId, first.certificate.certificateId);
    assert.ok(first.certificate.isValidated);
    assert.ok(first.certificate.currentScore > first.certificate.baselineScore);
    assert.equal(first.certificate.resolvedCount, 1);
    assert.ok(first.verificationUrl.startsWith(`https://gocara-pi.vercel.app/verify/${first.certificate.certificateId}`));

    // Verify public lookup succeeds without login or token when in DB
    const verifiedFromDb = await verifyPublicCertificate({
      certificateId: first.certificate.certificateId,
      db,
      secret: TEST_SECRET,
    });
    assert.equal(verifiedFromDb.status, "VERIFIED");
    assert.equal(verifiedFromDb.verified, true);
    assert.equal(verifiedFromDb.certificate?.certificateId, first.certificate.certificateId);
    assert.equal(verifiedFromDb.certificate?.currentScore, first.certificate.currentScore);
    assert.equal(verifiedFromDb.certificate?.baselineScore, first.certificate.baselineScore);
    assert.equal(verifiedFromDb.certificate?.auditedUrl, "https://northstar.example.com");
    assert.equal(verifiedFromDb.certificate?.verificationMethod, "repository");

    // Public response never exposes issuerUserId, projectId, or secrets
    const serialized = JSON.stringify(verifiedFromDb);
    assert.equal(serialized.includes("secret-owner-99"), false);
    assert.equal(serialized.includes("proj-real-1"), false);
    assert.equal(serialized.includes(TEST_SECRET), false);
  });

  it("5. rejects tampered repository payload, invalid signature, and unvalidated stored record", async () => {
    const fixture = makeFixtureAudit();
    const db = getDatabase({ memory: true, forceNew: true });

    const issued = await issueServerCertificate(
      {
        projectId: "proj-tamper",
        projectName: "Tamper Test",
        baselineScore: fixture.baselineScore,
        baselineDualAxis: fixture.baselineDualAxis,
        originalDocument: fixture.originalDocument,
        approvedDesign: fixture.approvedDesign,
        validationReport: fixture.validationReport,
        fixes: fixture.fixes,
      },
      { db, secret: TEST_SECRET, issuerUserId: "user-1" },
    );

    const stored = await db.certificates.findById(issued.certificate.certificateId);
    assert.ok(stored);
    assert.equal(verifyCertificateRecordSignature(stored, TEST_SECRET), true);

    // Tamper score -> HMAC verification fails
    const tampered = { ...stored, currentScore: stored.currentScore === 12 ? 99 : 12 };
    assert.equal(verifyCertificateRecordSignature(tampered, TEST_SECRET), false);

    // Corrupt signature inside repository -> verifyPublicCertificate returns INVALID_SIGNATURE
    await db.adapter.update((data) => {
      const target = data.certificates?.find(
        (item) => item.certificateId === issued.certificate.certificateId,
      );
      if (target) target.currentScore = stored.currentScore === 12 ? 99 : 12;
    });

    const invalidCheck = await verifyPublicCertificate({
      certificateId: issued.certificate.certificateId,
      db,
      secret: TEST_SECRET,
    });
    assert.equal(invalidCheck.status, "INVALID_SIGNATURE");
    assert.equal(invalidCheck.verified, false);

    // Re-sign with isValidated=false -> returns UNVALIDATED
    await db.adapter.update((data) => {
      const target = data.certificates?.find(
        (item) => item.certificateId === issued.certificate.certificateId,
      );
      if (target) {
        target.currentScore = stored.currentScore;
        target.isValidated = false;
        target.signature = signCertificateRecord(target, TEST_SECRET);
      }
    });

    const unvalidatedCheck = await verifyPublicCertificate({
      certificateId: issued.certificate.certificateId,
      db,
      secret: TEST_SECRET,
    });
    assert.equal(unvalidatedCheck.status, "UNVALIDATED");
    assert.equal(unvalidatedCheck.verified, false);
  });

  it("6. verifies cross-instance via signed token fallback on cold start and rejects modified tokens / not-found IDs", async () => {
    const fixture = makeFixtureAudit();
    const db1 = getDatabase({ memory: true, forceNew: true });

    const issued = await issueServerCertificate(
      {
        projectId: "proj-serverless",
        projectName: "Serverless App",
        auditedUrl: "https://serverless.example.com",
        baselineScore: fixture.baselineScore,
        baselineDualAxis: fixture.baselineDualAxis,
        originalDocument: fixture.originalDocument,
        approvedDesign: fixture.approvedDesign,
        validationReport: fixture.validationReport,
        fixes: fixture.fixes,
      },
      { db: db1, secret: TEST_SECRET, issuerUserId: "user-1" },
    );

    // Simulate cold start on another serverless instance with empty DB
    const db2 = getDatabase({ memory: true, forceNew: true });

    // Without token -> NOT_FOUND
    const notFound = await verifyPublicCertificate({
      certificateId: issued.certificate.certificateId,
      db: db2,
      secret: TEST_SECRET,
    });
    assert.equal(notFound.status, "NOT_FOUND");
    assert.equal(notFound.verified, false);

    // With valid signed token -> VERIFIED and consistent fields
    const verifiedColdStart = await verifyPublicCertificate({
      certificateId: issued.certificate.certificateId,
      token: issued.signedToken,
      db: db2,
      secret: TEST_SECRET,
    });
    assert.equal(verifiedColdStart.status, "VERIFIED");
    assert.equal(verifiedColdStart.verified, true);
    assert.equal(verifiedColdStart.certificate?.verificationMethod, "signed-token");
    assert.equal(verifiedColdStart.certificate?.currentScore, issued.certificate.currentScore);
    assert.equal(verifiedColdStart.certificate?.auditedUrl, "https://serverless.example.com");

    // Modified token payload -> rejected
    const [encodedPayload, encodedSig] = issued.signedToken.split(".");
    const decoded = JSON.parse(Buffer.from(encodedPayload!, "base64url").toString("utf8")) as Record<string, unknown>;
    decoded.cs = issued.certificate.currentScore === 12 ? 99 : 12;
    const tamperedPayload = Buffer.from(JSON.stringify(decoded), "utf8").toString("base64url");
    const tamperedToken = `${tamperedPayload}.${encodedSig}`;

    const tamperedVerify = await verifyPublicCertificate({
      certificateId: issued.certificate.certificateId,
      token: tamperedToken,
      db: db2,
      secret: TEST_SECRET,
    });
    assert.equal(tamperedVerify.status, "INVALID_SIGNATURE");
    assert.equal(tamperedVerify.verified, false);

    // Token ID mismatch -> rejected
    const mismatchResult = verifySignedCertificateToken(
      issued.signedToken,
      "CERT-0000000000000000",
      TEST_SECRET,
    );
    assert.equal(mismatchResult.valid, false);
    if (!mismatchResult.valid) {
      assert.equal(mismatchResult.reason, "id_mismatch");
    }

    // Tampered token passed alongside an existing DB record is also rejected
    const dbPlusTamperedToken = await verifyPublicCertificate({
      certificateId: issued.certificate.certificateId,
      token: tamperedToken,
      db: db1,
      secret: TEST_SECRET,
    });
    assert.equal(dbPlusTamperedToken.status, "INVALID_SIGNATURE");
    assert.equal(dbPlusTamperedToken.verified, false);

    // QR SVG matrix points to exact verification URL offline
    const qr = buildQrSvgData(issued.verificationUrl);
    assert.ok(qr.size >= 21);
    assert.ok(qr.path.length > 50);
    assert.equal(qr.url, issued.verificationUrl);
    assert.ok(qr.url.startsWith(`https://gocara-pi.vercel.app/verify/${issued.certificate.certificateId}`));
  });
});
