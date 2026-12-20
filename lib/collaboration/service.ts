import type { GocaraDatabase } from "../db/database.ts";
import type {
  ActivityEvent,
  ActivityEventType,
  CommentTargetType,
  CommentThread,
  ProjectComment,
  ProjectInvitation,
  ProjectMember,
  ProjectRole,
  ReviewDecision,
  ReviewRequest,
  ShareLink,
  ShareLinkScope,
} from "../domain/collaboration.ts";
import {
  extractMentions,
  generateOpaqueToken,
  hashOpaqueToken,
} from "./permissions.ts";

export async function ensureOwnerMemberRecord(
  db: GocaraDatabase,
  projectId: string,
  ownerUser: { id: string; email: string; name: string; avatarUrl?: string },
): Promise<ProjectMember> {
  const existing = await db.collaboration.findMemberByUser(projectId, ownerUser.id);
  if (existing && existing.status === "active") {
    return existing;
  }
  const now = new Date().toISOString();
  return db.collaboration.upsertMember({
    id: `member-owner-${projectId}-${ownerUser.id}`,
    projectId,
    userId: ownerUser.id,
    email: ownerUser.email.trim().toLowerCase(),
    name: ownerUser.name,
    ...(ownerUser.avatarUrl ? { avatarUrl: ownerUser.avatarUrl } : {}),
    role: "owner",
    status: "active",
    joinedAt: now,
    createdAt: now,
    updatedAt: now,
  });
}

export async function appendProjectActivity(
  db: GocaraDatabase,
  params: {
    projectId: string;
    actorUserId: string;
    actorName: string;
    actorRole?: ProjectRole;
    eventType: ActivityEventType;
    summary: string;
    metadata?: Record<string, string | number | boolean>;
  },
): Promise<ActivityEvent> {
  return db.collaboration.appendActivity({
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    projectId: params.projectId,
    actorUserId: params.actorUserId,
    actorName: params.actorName,
    ...(params.actorRole ? { actorRole: params.actorRole } : {}),
    eventType: params.eventType,
    summary: params.summary,
    ...(params.metadata ? { metadata: params.metadata } : {}),
    createdAt: new Date().toISOString(),
  });
}

export async function getCollaborationOverview(
  db: GocaraDatabase,
  projectId: string,
) {
  const [
    members,
    invitations,
    threads,
    comments,
    reviewRequests,
    reviewDecisions,
    activity,
    shareLinks,
    launchReport,
    finalApproval,
  ] = await Promise.all([
    db.collaboration.listMembersByProject(projectId),
    db.collaboration.listInvitationsByProject(projectId),
    db.collaboration.listThreadsByProject(projectId),
    db.collaboration.listCommentsByProject(projectId),
    db.collaboration.listReviewRequestsByProject(projectId),
    db.collaboration.listReviewDecisionsByProject(projectId),
    db.collaboration.listActivityByProject(projectId),
    db.collaboration.listShareLinksByProject(projectId),
    db.collaboration.getLatestLaunchReportByProject(projectId),
    db.collaboration.getFinalApprovalByProject(projectId),
  ]);

  return {
    members,
    invitations,
    threads,
    comments,
    reviewRequests,
    reviewDecisions,
    activity,
    shareLinks,
    launchReport,
    finalApproval,
  };
}

export async function inviteProjectMember(
  db: GocaraDatabase,
  params: {
    projectId: string;
    email: string;
    name?: string;
    role: Exclude<ProjectRole, "owner">;
    actor: { id: string; name: string; role: ProjectRole };
    expiresInHours?: number;
  },
): Promise<{
  member: ProjectMember;
  invitation: ProjectInvitation;
  rawToken: string;
}> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const existingUser = await db.users.findByEmail(normalizedEmail);
  const existingMember = await db.collaboration.findMemberByEmail(
    params.projectId,
    normalizedEmail,
  );

  const member = await db.collaboration.upsertMember({
    id: existingMember?.id ?? `member-${params.projectId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    projectId: params.projectId,
    ...(existingUser ? { userId: existingUser.id, avatarUrl: existingUser.avatarUrl } : {}),
    email: normalizedEmail,
    name:
      params.name?.trim() ||
      existingUser?.name ||
      normalizedEmail.split("@")[0] ||
      "Collaborator",
    role: params.role,
    status: existingUser && existingMember?.status === "active" ? "active" : "invited",
    invitedByUserId: params.actor.id,
    ...(existingUser && existingMember?.joinedAt ? { joinedAt: existingMember.joinedAt } : {}),
    createdAt: existingMember?.createdAt ?? now,
    updatedAt: now,
  });

  const rawToken = await generateOpaqueToken(24);
  const tokenHash = await hashOpaqueToken(rawToken);
  const ttlHours = Math.min(Math.max(params.expiresInHours ?? 72, 1), 24 * 14);
  const expiresAt = new Date(Date.now() + ttlHours * 3600_000).toISOString();

  const invitation = await db.collaboration.createInvitation({
    id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    projectId: params.projectId,
    email: normalizedEmail,
    role: params.role,
    tokenHash,
    status: "pending",
    invitedByUserId: params.actor.id,
    invitedByName: params.actor.name,
    expiresAt,
    createdAt: now,
  });

  await appendProjectActivity(db, {
    projectId: params.projectId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    eventType: "member_invited",
    summary: `Invited ${normalizedEmail} as ${params.role}.`,
    metadata: { role: params.role },
  });

  return { member, invitation, rawToken };
}

export async function acceptProjectInvitation(
  db: GocaraDatabase,
  params: {
    rawToken: string;
    user: { id: string; email: string; name: string; avatarUrl?: string };
  },
): Promise<{
  ok: boolean;
  error?: string;
  statusCode?: number;
  projectId?: string;
  member?: ProjectMember;
}> {
  const tokenHash = await hashOpaqueToken(params.rawToken);
  const invite = await db.collaboration.findInvitationByTokenHash(tokenHash);
  if (!invite) {
    return { ok: false, error: "Invitation token is invalid.", statusCode: 404 };
  }
  if (invite.status !== "pending") {
    return {
      ok: false,
      error: `Invitation has already been ${invite.status}.`,
      statusCode: 410,
    };
  }
  if (new Date(invite.expiresAt).getTime() <= Date.now()) {
    await db.collaboration.updateInvitationStatus(invite.id, { status: "expired" });
    return { ok: false, error: "Invitation link has expired.", statusCode: 410 };
  }
  if (invite.email.trim().toLowerCase() !== params.user.email.trim().toLowerCase()) {
    return {
      ok: false,
      error: "This invitation is bound to a different email address.",
      statusCode: 403,
    };
  }

  const now = new Date().toISOString();
  const existing = await db.collaboration.findMemberByEmail(invite.projectId, invite.email);
  const member = await db.collaboration.upsertMember({
    id: existing?.id ?? `member-${invite.projectId}-${params.user.id}`,
    projectId: invite.projectId,
    userId: params.user.id,
    email: params.user.email.trim().toLowerCase(),
    name: params.user.name,
    ...(params.user.avatarUrl ? { avatarUrl: params.user.avatarUrl } : {}),
    role: invite.role,
    status: "active",
    invitedByUserId: invite.invitedByUserId,
    joinedAt: now,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });

  await db.collaboration.updateInvitationStatus(invite.id, {
    status: "accepted",
    acceptedAt: now,
    acceptedByUserId: params.user.id,
  });

  await appendProjectActivity(db, {
    projectId: invite.projectId,
    actorUserId: params.user.id,
    actorName: params.user.name,
    actorRole: member.role,
    eventType: "member_joined",
    summary: `${params.user.name} joined as ${member.role}.`,
    metadata: { role: member.role },
  });

  return { ok: true, projectId: invite.projectId, member };
}

export async function createCommentThreadWithPost(
  db: GocaraDatabase,
  params: {
    projectId: string;
    targetType: CommentTargetType;
    targetLabel: string;
    issueId?: string;
    elementId?: string;
    pageId?: string;
    versionId?: string;
    isBlocking?: boolean;
    body: string;
    actor: { id: string; name: string; email?: string; role: ProjectRole };
  },
): Promise<{ thread: CommentThread; comment: ProjectComment }> {
  const now = new Date().toISOString();
  const threadId = `thr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const thread = await db.collaboration.createThread({
    id: threadId,
    projectId: params.projectId,
    targetType: params.targetType,
    targetLabel: params.targetLabel.trim() || "General Feedback",
    ...(params.issueId ? { issueId: params.issueId } : {}),
    ...(params.elementId ? { elementId: params.elementId } : {}),
    ...(params.pageId ? { pageId: params.pageId } : {}),
    ...(params.versionId ? { versionId: params.versionId } : {}),
    isBlocking: Boolean(params.isBlocking),
    status: "open",
    createdByUserId: params.actor.id,
    createdByName: params.actor.name,
    createdAt: now,
    updatedAt: now,
  });

  const members = await db.collaboration.listMembersByProject(params.projectId);
  const mentions = extractMentions(params.body, members);

  const comment = await db.collaboration.addComment({
    id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    threadId: thread.id,
    projectId: params.projectId,
    authorUserId: params.actor.id,
    authorName: params.actor.name,
    ...(params.actor.email ? { authorEmail: params.actor.email } : {}),
    authorRole: params.actor.role,
    body: params.body.trim(),
    mentions,
    createdAt: now,
    updatedAt: now,
  });

  await appendProjectActivity(db, {
    projectId: params.projectId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    eventType: "comment_added",
    summary: `Commented on ${thread.targetLabel}.`,
    metadata: { threadId: thread.id, targetType: thread.targetType },
  });

  if (mentions.length > 0) {
    await appendProjectActivity(db, {
      projectId: params.projectId,
      actorUserId: params.actor.id,
      actorName: params.actor.name,
      actorRole: params.actor.role,
      eventType: "mention_created",
      summary: `Mentioned ${mentions.map((m) => `@${m.handle}`).join(", ")} in ${thread.targetLabel}.`,
      metadata: { mentionCount: mentions.length },
    });
  }

  return { thread, comment };
}

export async function replyToCommentThread(
  db: GocaraDatabase,
  params: {
    projectId: string;
    threadId: string;
    body: string;
    actor: { id: string; name: string; email?: string; role: ProjectRole };
  },
): Promise<{ thread: CommentThread; comment: ProjectComment } | null> {
  const thread = await db.collaboration.findThreadById(params.threadId);
  if (!thread || thread.projectId !== params.projectId) return null;

  const now = new Date().toISOString();
  const members = await db.collaboration.listMembersByProject(params.projectId);
  const mentions = extractMentions(params.body, members);

  const comment = await db.collaboration.addComment({
    id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    threadId: thread.id,
    projectId: params.projectId,
    authorUserId: params.actor.id,
    authorName: params.actor.name,
    ...(params.actor.email ? { authorEmail: params.actor.email } : {}),
    authorRole: params.actor.role,
    body: params.body.trim(),
    mentions,
    createdAt: now,
    updatedAt: now,
  });

  const updatedThread = await db.collaboration.updateThread({
    ...thread,
    updatedAt: now,
  });

  await appendProjectActivity(db, {
    projectId: params.projectId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    eventType: "comment_added",
    summary: `Replied on ${thread.targetLabel}.`,
    metadata: { threadId: thread.id },
  });

  if (mentions.length > 0) {
    await appendProjectActivity(db, {
      projectId: params.projectId,
      actorUserId: params.actor.id,
      actorName: params.actor.name,
      actorRole: params.actor.role,
      eventType: "mention_created",
      summary: `Mentioned ${mentions.map((m) => `@${m.handle}`).join(", ")} in ${thread.targetLabel}.`,
      metadata: { mentionCount: mentions.length },
    });
  }

  return { thread: updatedThread, comment };
}

export async function createProjectShareLink(
  db: GocaraDatabase,
  params: {
    projectId: string;
    scope: ShareLinkScope;
    includeComments: boolean;
    label?: string;
    expiresInHours?: number;
    actor: { id: string; name: string; role: ProjectRole };
  },
): Promise<{ shareLink: ShareLink; rawToken: string }> {
  const rawToken = await generateOpaqueToken(32);
  const tokenHash = await hashOpaqueToken(rawToken);
  const now = new Date().toISOString();
  const hours = Math.min(Math.max(params.expiresInHours ?? 72, 1), 24 * 30);
  const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();

  const shareLink = await db.collaboration.createShareLink({
    id: `share-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    projectId: params.projectId,
    tokenHash,
    tokenPreview: `${rawToken.slice(0, 6)}…${rawToken.slice(-4)}`,
    scope: params.scope,
    includeComments: Boolean(params.includeComments),
    ...(params.label?.trim() ? { label: params.label.trim().slice(0, 80) } : {}),
    createdByUserId: params.actor.id,
    createdByName: params.actor.name,
    expiresAt,
    createdAt: now,
  });

  await appendProjectActivity(db, {
    projectId: params.projectId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    eventType: "share_link_created",
    summary: `Created ${params.scope} share link (${shareLink.tokenPreview}).`,
    metadata: { scope: params.scope, includeComments: Boolean(params.includeComments) },
  });

  return { shareLink, rawToken };
}

export async function validateShareTokenAccess(
  db: GocaraDatabase,
  rawToken: string,
): Promise<{
  valid: boolean;
  error?: string;
  statusCode?: number;
  link?: ShareLink;
}> {
  if (!rawToken || rawToken.trim().length < 16) {
    return { valid: false, error: "Invalid share link.", statusCode: 404 };
  }
  const tokenHash = await hashOpaqueToken(rawToken);
  const link = await db.collaboration.findShareLinkByTokenHash(tokenHash);
  if (!link) {
    return { valid: false, error: "Share link not found.", statusCode: 404 };
  }
  if (link.revokedAt) {
    return { valid: false, error: "This share link has been revoked.", statusCode: 410 };
  }
  if (new Date(link.expiresAt).getTime() <= Date.now()) {
    return { valid: false, error: "This share link has expired.", statusCode: 410 };
  }
  return { valid: true, link };
}

export async function submitProjectReviewRequest(
  db: GocaraDatabase,
  params: {
    projectId: string;
    title: string;
    notes?: string;
    reviewerUserId?: string;
    reviewerName?: string;
    reviewerEmail?: string;
    targetSnapshotId?: string;
    targetRevision?: number;
    validatedScoreAtRequest?: number;
    actor: { id: string; name: string; role: ProjectRole };
  },
): Promise<ReviewRequest> {
  const now = new Date().toISOString();
  const review = await db.collaboration.saveReviewRequest({
    id: `revreq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    projectId: params.projectId,
    status: "requested",
    title: params.title.trim() || "Design Review Request",
    ...(params.notes?.trim() ? { notes: params.notes.trim() } : {}),
    requestedByUserId: params.actor.id,
    requestedByName: params.actor.name,
    ...(params.reviewerUserId ? { reviewerUserId: params.reviewerUserId } : {}),
    ...(params.reviewerName ? { reviewerName: params.reviewerName } : {}),
    ...(params.reviewerEmail ? { reviewerEmail: params.reviewerEmail } : {}),
    ...(params.targetSnapshotId ? { targetSnapshotId: params.targetSnapshotId } : {}),
    ...(params.targetRevision !== undefined ? { targetRevision: params.targetRevision } : {}),
    ...(params.validatedScoreAtRequest !== undefined
      ? { validatedScoreAtRequest: params.validatedScoreAtRequest }
      : {}),
    requestedAt: now,
    updatedAt: now,
  });

  await appendProjectActivity(db, {
    projectId: params.projectId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    eventType: "review_requested",
    summary: `Requested review${params.reviewerName ? ` from ${params.reviewerName}` : ""}: ${review.title}.`,
    metadata: { reviewRequestId: review.id },
  });

  return review;
}

export async function decideProjectReviewRequest(
  db: GocaraDatabase,
  params: {
    projectId: string;
    reviewRequestId: string;
    decision: "approved" | "changes-requested";
    rationale: string;
    actor: { id: string; name: string; role: ProjectRole };
  },
): Promise<{ review: ReviewRequest; decision: ReviewDecision } | null> {
  const existing = await db.collaboration.findReviewRequestById(params.reviewRequestId);
  if (!existing || existing.projectId !== params.projectId) return null;

  const now = new Date().toISOString();
  const decisionRecord = await db.collaboration.recordReviewDecision({
    id: `revdec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    reviewRequestId: existing.id,
    projectId: params.projectId,
    decision: params.decision,
    reviewerUserId: params.actor.id,
    reviewerName: params.actor.name,
    rationale: params.rationale.trim() || (params.decision === "approved" ? "Approved in review." : "Changes requested."),
    decidedAt: now,
  });

  const updatedReview = await db.collaboration.saveReviewRequest({
    ...existing,
    status: params.decision === "approved" ? "approved" : "changes-requested",
    reviewerUserId: params.actor.id,
    reviewerName: params.actor.name,
    updatedAt: now,
    latestDecisionId: decisionRecord.id,
  });

  await appendProjectActivity(db, {
    projectId: params.projectId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    eventType: params.decision === "approved" ? "review_approved" : "review_rejected",
    summary:
      params.decision === "approved"
        ? `Approved review "${existing.title}".`
        : `Requested changes on "${existing.title}": ${decisionRecord.rationale}`,
    metadata: { reviewRequestId: existing.id, decision: params.decision },
  });

  return { review: updatedReview, decision: decisionRecord };
}
