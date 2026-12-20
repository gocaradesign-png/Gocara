import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDatabase } from "../db/database.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  createSampleDemoBundle,
  validateApprovedDesign,
} from "../workspace/dual-pane-helpers.ts";
import {
  canPerformAction,
  extractMentions,
  getRolePermissions,
  hashOpaqueToken,
  resolveProjectAccess,
} from "./permissions.ts";
import {
  acceptProjectInvitation,
  createCommentThreadWithPost,
  createProjectShareLink,
  decideProjectReviewRequest,
  inviteProjectMember,
  replyToCommentThread,
  submitProjectReviewRequest,
  validateShareTokenAccess,
} from "./service.ts";
import { evaluateLaunchReadiness } from "../launch/readiness.ts";

describe("Phase 12 — Collaboration & Launch Readiness", () => {
  it("1. enforces explicit role permissions for owner, editor, reviewer, and viewer", () => {
    const owner = getRolePermissions("owner");
    const editor = getRolePermissions("editor");
    const reviewer = getRolePermissions("reviewer");
    const viewer = getRolePermissions("viewer");

    assert.equal(owner.finalLaunchApproval, true);
    assert.equal(owner.manageMembers, true);

    assert.equal(editor.editDesign, true);
    assert.equal(editor.requestReview, true);
    assert.equal(editor.manageMembers, false);
    assert.equal(editor.submitReviewDecision, false);
    assert.equal(editor.finalLaunchApproval, false);

    assert.equal(reviewer.viewProject, true);
    assert.equal(reviewer.addComment, true);
    assert.equal(reviewer.resolveComment, true);
    assert.equal(reviewer.submitReviewDecision, true);
    assert.equal(reviewer.editDesign, false);
    assert.equal(reviewer.approveDesign, false);
    assert.equal(reviewer.finalLaunchApproval, false);

    assert.equal(viewer.viewProject, true);
    assert.equal(viewer.editDesign, false);
    assert.equal(viewer.addComment, false);
    assert.equal(viewer.resolveComment, false);
    assert.equal(canPerformAction("viewer", "requestReview"), false);
  });

  it("2. enforces membership authorization, single-use email-bound invitations, and member removal", async () => {
    const db = getDatabase({ memory: true, forceNew: true });
    await db.init();

    const now = new Date().toISOString();
    await db.projects.create({
      id: "proj-collab-1",
      name: "Team Project",
      initial: "T",
      type: "WEBSITE",
      status: "In progress",
      updated: "now",
      tone: "mint",
      ownerId: "user-owner",
      createdAt: now,
      updatedAt: now,
    });

    // Stranger denied
    const strangerAccess = await resolveProjectAccess(db, "proj-collab-1", {
      id: "user-stranger",
      email: "stranger@example.com",
    });
    assert.equal(strangerAccess.allowed, false);

    // Owner invites reviewer
    const inviteRes = await inviteProjectMember(db, {
      projectId: "proj-collab-1",
      email: "reviewer@example.com",
      name: "Sam Reviewer",
      role: "reviewer",
      actor: { id: "user-owner", name: "Alex Owner", role: "owner" },
    });

    // Wrong email cannot accept
    const wrongAccept = await acceptProjectInvitation(db, {
      rawToken: inviteRes.rawToken,
      user: {
        id: "user-other",
        email: "wrong@example.com",
        name: "Wrong User",
      },
    });
    assert.equal(wrongAccept.ok, false);
    assert.equal(wrongAccept.statusCode, 403);

    // Matching email accepts once
    const goodAccept = await acceptProjectInvitation(db, {
      rawToken: inviteRes.rawToken,
      user: {
        id: "user-reviewer-1",
        email: "reviewer@example.com",
        name: "Sam Reviewer",
      },
    });
    assert.equal(goodAccept.ok, true);
    assert.equal(goodAccept.member?.role, "reviewer");

    const revAccess = await resolveProjectAccess(db, "proj-collab-1", {
      id: "user-reviewer-1",
      email: "reviewer@example.com",
    });
    assert.equal(revAccess.allowed, true);
    assert.equal(revAccess.role, "reviewer");

    // Token cannot be reused (single-use)
    const replayAccept = await acceptProjectInvitation(db, {
      rawToken: inviteRes.rawToken,
      user: {
        id: "user-reviewer-1",
        email: "reviewer@example.com",
        name: "Sam Reviewer",
      },
    });
    assert.equal(replayAccept.ok, false);
    assert.equal(replayAccept.statusCode, 410);

    // Removed member immediately loses access
    await db.collaboration.upsertMember({
      ...goodAccept.member!,
      status: "removed",
      updatedAt: new Date().toISOString(),
    });
    const afterRemoval = await resolveProjectAccess(db, "proj-collab-1", {
      id: "user-reviewer-1",
      email: "reviewer@example.com",
    });
    assert.equal(afterRemoval.allowed, false);
  });

  it("3. handles comment lifecycle, @mentions, replies, resolution history, and activity events", async () => {
    const db = getDatabase({ memory: true, forceNew: true });
    await db.init();

    const now = new Date().toISOString();
    await db.collaboration.upsertMember({
      id: "m-owner",
      projectId: "proj-cmt",
      userId: "u-owner",
      email: "alex@gocara.design",
      name: "Alex Designer",
      role: "owner",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    const mentions = extractMentions(
      "Hey @alex please verify the CTA contrast.",
      await db.collaboration.listMembersByProject("proj-cmt"),
    );
    assert.equal(mentions.length, 1);
    assert.equal(mentions[0]?.userId, "u-owner");

    const created = await createCommentThreadWithPost(db, {
      projectId: "proj-cmt",
      targetType: "issue",
      targetLabel: "Issue #1 · CTA Contrast",
      issueId: "fix-1",
      elementId: "cta-btn",
      isBlocking: true,
      body: "@alex Please verify the contrast ratio.",
      actor: { id: "u-rev", name: "Dana Reviewer", role: "reviewer" },
    });

    assert.equal(created.thread.status, "open");
    assert.equal(created.thread.isBlocking, true);
    assert.equal(created.comment.mentions.length, 1);

    const reply = await replyToCommentThread(db, {
      projectId: "proj-cmt",
      threadId: created.thread.id,
      body: "Updated fill to #10B981.",
      actor: { id: "u-owner", name: "Alex Designer", role: "owner" },
    });
    assert.ok(reply);

    const resolved = await db.collaboration.updateThread({
      ...created.thread,
      status: "resolved",
      resolvedAt: new Date().toISOString(),
      resolvedByUserId: "u-rev",
      resolvedByName: "Dana Reviewer",
      updatedAt: new Date().toISOString(),
    });
    assert.equal(resolved.status, "resolved");

    // Resolved comments remain preserved in history
    const allComments = await db.collaboration.listCommentsByProject("proj-cmt");
    assert.equal(allComments.length, 2);

    const activity = await db.collaboration.listActivityByProject("proj-cmt");
    assert.ok(activity.some((a) => a.eventType === "comment_added"));
    assert.ok(activity.some((a) => a.eventType === "mention_created"));
  });

  it("4. manages review request transitions without mutating design UX score", async () => {
    const db = getDatabase({ memory: true, forceNew: true });
    await db.init();

    const bundle = createSampleDemoBundle("northstar");
    const snap = createDesignSnapshot(bundle.document, "Northstar");
    const drafted = applyFixesToDesignSnapshot(
      snap,
      bundle.fixes,
      bundle.fixes.map((f) => f.id),
    );
    const validated = validateApprovedDesign(
      drafted.snapshot,
      bundle.baselineScore,
      drafted.fixes,
      bundle.document,
    );
    const scoreBefore = validated.report.validatedScore;

    const req = await submitProjectReviewRequest(db, {
      projectId: "proj-rev",
      title: "Rev #1 Review",
      targetSnapshotId: drafted.snapshot.id,
      targetRevision: drafted.snapshot.revision,
      validatedScoreAtRequest: scoreBefore,
      actor: { id: "u-ed", name: "Editor", role: "editor" },
    });
    assert.equal(req.status, "requested");

    const changesReq = await decideProjectReviewRequest(db, {
      projectId: "proj-rev",
      reviewRequestId: req.id,
      decision: "changes-requested",
      rationale: "Tighten footer link spacing.",
      actor: { id: "u-rev", name: "Reviewer", role: "reviewer" },
    });
    assert.equal(changesReq?.review.status, "changes-requested");

    const req2 = await submitProjectReviewRequest(db, {
      projectId: "proj-rev",
      title: "Rev #2 Review",
      targetSnapshotId: drafted.snapshot.id,
      targetRevision: drafted.snapshot.revision,
      validatedScoreAtRequest: scoreBefore,
      actor: { id: "u-ed", name: "Editor", role: "editor" },
    });
    const approved = await decideProjectReviewRequest(db, {
      projectId: "proj-rev",
      reviewRequestId: req2.id,
      decision: "approved",
      rationale: "Looks consistent.",
      actor: { id: "u-rev", name: "Reviewer", role: "reviewer" },
    });
    assert.equal(approved?.review.status, "approved");

    // UX score remains completely unmodified by collaboration review state
    assert.equal(validated.report.validatedScore, scoreBefore);
  });

  it("5. creates opaque share links and rejects revoked or expired links", async () => {
    const db = getDatabase({ memory: true, forceNew: true });
    await db.init();

    const created = await createProjectShareLink(db, {
      projectId: "proj-share",
      scope: "launch-report",
      includeComments: false,
      expiresInHours: 48,
      actor: { id: "u-owner", name: "Owner", role: "owner" },
    });

    assert.ok(created.rawToken.length >= 32);
    assert.notEqual(created.shareLink.tokenHash, created.rawToken);
    assert.equal(
      created.shareLink.tokenHash,
      await hashOpaqueToken(created.rawToken),
    );

    const activeCheck = await validateShareTokenAccess(db, created.rawToken);
    assert.equal(activeCheck.valid, true);

    // Revoke link -> rejected 410
    await db.collaboration.revokeShareLink(
      created.shareLink.id,
      "u-owner",
      new Date().toISOString(),
    );
    const revokedCheck = await validateShareTokenAccess(db, created.rawToken);
    assert.equal(revokedCheck.valid, false);
    assert.equal(revokedCheck.statusCode, 410);

    // Expired link -> rejected 410
    const expired = await createProjectShareLink(db, {
      projectId: "proj-share",
      scope: "project-view",
      includeComments: true,
      expiresInHours: 24,
      actor: { id: "u-owner", name: "Owner", role: "owner" },
    });
    await db.adapter.update((schema) => {
      const target = (schema.shareLinks ?? []).find((l) => l.id === expired.shareLink.id);
      if (target) target.expiresAt = new Date(Date.now() - 60_000).toISOString();
    });
    const expiredCheck = await validateShareTokenAccess(db, expired.rawToken);
    assert.equal(expiredCheck.valid, false);
    assert.equal(expiredCheck.statusCode, 410);
  });

  it("6. calculates Launch Readiness, blockers, insufficient evidence, and final approval gates strictly", () => {
    const bundle = createSampleDemoBundle("northstar");
    const origSnap = createDesignSnapshot(bundle.document, "Northstar");
    const dualAxis = {
      overall: bundle.baselineScore,
      uiScore: 72,
      uxScore: 68,
      uiSubcategories: {
        "color-balance": 70,
        "visual-hierarchy": 74,
        typography: 74,
        "spacing-alignment": 70,
        "grouping-gestalt": 72,
      },
      uxSubcategories: {
        "accessibility-contrast": 50,
        "interaction-targets": 55,
        "cta-clarity": 70,
        "cognitive-load": 80,
        usability: 78,
      },
    } as const;

    // Case A: Unapproved / unvalidated baseline with critical/high issues
    const baselineReport = evaluateLaunchReadiness({
      projectId: "proj-launch",
      projectName: "Northstar",
      currentScore: bundle.baselineScore,
      currentDualAxis: dualAxis,
      fixes: bundle.fixes,
      updatedDesign: origSnap,
      approvedDesign: null,
      validationReport: null,
    });
    assert.equal(baselineReport.canApproveLaunch, false);
    assert.equal(baselineReport.canApproveWithOwnerOverride, false);
    assert.ok(baselineReport.blockers.length >= 2);
    // Single screen without multi-page design system must explicitly mark insufficient-evidence
    const dsCat = baselineReport.categories.find((c) => c.category === "design-consistency");
    assert.equal(dsCat?.status, "insufficient-evidence");

    // Case B: Apply fixes, approve, validate -> objective invariants pass
    const drafted = applyFixesToDesignSnapshot(
      origSnap,
      bundle.fixes,
      bundle.fixes.map((f) => f.id),
    );
    const validated = validateApprovedDesign(
      drafted.snapshot,
      bundle.baselineScore,
      drafted.fixes,
      bundle.document,
      { ...dualAxis },
    );

    const validatedPendingReview = evaluateLaunchReadiness({
      projectId: "proj-launch",
      projectName: "Northstar",
      currentScore: validated.report.validatedScore,
      currentDualAxis: validated.report.validatedDualAxis,
      fixes: validated.verifiedFixes,
      updatedDesign: drafted.snapshot,
      approvedDesign: drafted.snapshot,
      validationReport: validated.report,
      latestReview: null,
    });
    assert.equal(validatedPendingReview.blockers.length, 0);
    assert.equal(validatedPendingReview.canApproveLaunch, false);
    assert.equal(validatedPendingReview.canApproveWithOwnerOverride, true);

    // Case C: Team Review approved -> canApproveLaunch becomes true
    const readyForLaunch = evaluateLaunchReadiness({
      projectId: "proj-launch",
      projectName: "Northstar",
      currentScore: validated.report.validatedScore,
      currentDualAxis: validated.report.validatedDualAxis,
      fixes: validated.verifiedFixes,
      updatedDesign: drafted.snapshot,
      approvedDesign: drafted.snapshot,
      validationReport: validated.report,
      latestReview: {
        id: "rev-ok",
        projectId: "proj-launch",
        status: "approved",
        title: "Final Review",
        requestedByUserId: "u-ed",
        requestedByName: "Editor",
        requestedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      hasGeneratedCode: true,
    });
    assert.equal(readyForLaunch.canApproveLaunch, true);
    assert.ok(readyForLaunch.readinessScore > baselineReport.readinessScore);
    assert.ok(readyForLaunch.readinessScore >= 75);

    const readyWithCopyAck = evaluateLaunchReadiness({
      projectId: "proj-launch",
      projectName: "Northstar",
      currentScore: validated.report.validatedScore,
      currentDualAxis: validated.report.validatedDualAxis,
      fixes: validated.verifiedFixes,
      updatedDesign: drafted.snapshot,
      approvedDesign: drafted.snapshot,
      validationReport: validated.report,
      latestReview: {
        id: "rev-ok",
        projectId: "proj-launch",
        status: "approved",
        title: "Final Review",
        requestedByUserId: "u-ed",
        requestedByName: "Editor",
        requestedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      hasGeneratedCode: true,
      humanAcknowledgements: {
        "check-content-copy": { acknowledged: true, acknowledgedByName: "Owner" },
      },
    });
    assert.ok(readyWithCopyAck.readinessScore >= readyForLaunch.readinessScore);

    // Case D: New unapproved edits in updatedDesign immediately block launch approval
    const editedAfterValidation = {
      ...drafted.snapshot,
      revision: drafted.snapshot.revision + 1,
    };
    const staleLaunch = evaluateLaunchReadiness({
      projectId: "proj-launch",
      projectName: "Northstar",
      currentScore: validated.report.validatedScore,
      currentDualAxis: validated.report.validatedDualAxis,
      fixes: validated.verifiedFixes,
      updatedDesign: editedAfterValidation,
      approvedDesign: drafted.snapshot,
      validationReport: validated.report,
    });
    assert.equal(staleLaunch.canApproveLaunch, false);
    assert.equal(staleLaunch.canApproveWithOwnerOverride, false);
    assert.ok(staleLaunch.blockers.some((b) => b.id === "blocker-unapproved-changes"));
  });
});
