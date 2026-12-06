import { test } from "node:test";
import assert from "node:assert/strict";
import { generateAuditCertificateData } from "./audit-certificate.ts";

test("generateAuditCertificateData computes scores, tiers, and signatures accurately", () => {
  const cert = generateAuditCertificateData({
    projectId: "proj-abc123",
    projectName: "Acme Portal Redesign",
    baselineScore: 68,
    currentScore: 86,
    improvementHistory: [
      {
        id: "imp-1",
        projectId: "proj-abc123",
        timestamp: "2026-11-10T12:00:00Z",
        title: "Contrast Fix on Hero CTA",
        scoreBefore: 68,
        scoreAfter: 78,
        scoreDelta: 10,
        issuesBefore: 5,
        issuesAfter: 4,
        resolvedIssueCount: 1,
        remainingIssueCount: 4,
        status: "validated",
      },
      {
        id: "imp-2",
        projectId: "proj-abc123",
        timestamp: "2026-11-10T12:30:00Z",
        title: "Expand Navigation Tap Targets",
        scoreBefore: 78,
        scoreAfter: 86,
        scoreDelta: 8,
        issuesBefore: 4,
        issuesAfter: 3,
        resolvedIssueCount: 1,
        remainingIssueCount: 3,
        status: "validated",
      },
    ],
  });

  assert.equal(cert.projectId, "proj-abc123");
  assert.equal(cert.projectName, "Acme Portal Redesign");
  assert.equal(cert.baselineScore, 68);
  assert.equal(cert.currentScore, 86);
  assert.equal(cert.scoreDelta, 18);
  assert.equal(cert.improvementPercentage, 26);
  assert.equal(cert.ratingTier, "Optimal");

  assert.ok(cert.certificateId.startsWith("CERT-"));
  assert.ok(cert.verificationStamp.verified);
  assert.ok(cert.verificationStamp.shaSignature.startsWith("GOCARA-VERIFIED-"));
  assert.equal(cert.verificationStamp.statement, "Audited & Verified via Gocara Intelligence Engine");

  // Top issues check
  assert.equal(cert.topResolvedIssues.length, 3);
  assert.equal(cert.topResolvedIssues[0].title, "Contrast Fix on Hero CTA");
  assert.equal(cert.topResolvedIssues[1].title, "Expand Navigation Tap Targets");
});

test("generateAuditCertificateData handles defaults when scores are null", () => {
  const cert = generateAuditCertificateData({
    projectId: "proj-new",
  });

  assert.ok(cert.baselineScore > 0);
  assert.ok(cert.currentScore >= cert.baselineScore);
  assert.ok(cert.scoreDelta >= 0);
  assert.equal(cert.topResolvedIssues.length, 3);
  assert.ok(cert.topResolvedIssues[0].category.length > 0);
});
