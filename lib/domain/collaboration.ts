export type ProjectRole = "owner" | "editor" | "reviewer" | "viewer";

export type ProjectMemberStatus = "active" | "invited" | "removed";

export interface ProjectMember {
  id: string;
  projectId: string;
  userId?: string;
  email: string;
  name: string;
  avatarUrl?: string;
  role: ProjectRole;
  status: ProjectMemberStatus;
  invitedByUserId?: string;
  joinedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProjectInvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export interface ProjectInvitation {
  id: string;
  projectId: string;
  email: string;
  role: Exclude<ProjectRole, "owner">;
  tokenHash: string;
  status: ProjectInvitationStatus;
  invitedByUserId: string;
  invitedByName: string;
  expiresAt: string;
  acceptedAt?: string;
  acceptedByUserId?: string;
  createdAt: string;
}

export type CommentTargetType =
  | "issue"
  | "page"
  | "element"
  | "audit"
  | "recommendation"
  | "design-system-issue"
  | "review";

export interface CommentMention {
  userId: string;
  handle: string;
  name: string;
}

export interface CommentThread {
  id: string;
  projectId: string;
  targetType: CommentTargetType;
  targetLabel: string;
  issueId?: string;
  elementId?: string;
  pageId?: string;
  versionId?: string;
  isBlocking?: boolean;
  status: "open" | "resolved";
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  resolvedByUserId?: string;
  resolvedByName?: string;
}

export interface ProjectComment {
  id: string;
  threadId: string;
  projectId: string;
  authorUserId: string;
  authorName: string;
  authorEmail?: string;
  authorRole: ProjectRole;
  body: string;
  mentions: CommentMention[];
  createdAt: string;
  updatedAt: string;
}

export type ReviewRequestStatus =
  | "draft"
  | "requested"
  | "changes-requested"
  | "approved"
  | "cancelled";

export interface ReviewRequest {
  id: string;
  projectId: string;
  status: ReviewRequestStatus;
  title: string;
  notes?: string;
  requestedByUserId: string;
  requestedByName: string;
  reviewerUserId?: string;
  reviewerName?: string;
  reviewerEmail?: string;
  targetSnapshotId?: string;
  targetRevision?: number;
  validatedScoreAtRequest?: number;
  requestedAt: string;
  updatedAt: string;
  latestDecisionId?: string;
}

export interface ReviewDecision {
  id: string;
  reviewRequestId: string;
  projectId: string;
  decision: "approved" | "changes-requested";
  reviewerUserId: string;
  reviewerName: string;
  rationale: string;
  decidedAt: string;
}

export type ActivityEventType =
  | "project_created"
  | "member_invited"
  | "member_joined"
  | "role_changed"
  | "member_removed"
  | "audit_completed"
  | "issue_fixed"
  | "manual_fix_applied"
  | "ai_fix_applied"
  | "design_recommendation_applied"
  | "ai_redesign_applied"
  | "design_system_fix_staged"
  | "design_approved"
  | "validation_passed"
  | "validation_failed"
  | "re_audit_completed"
  | "comment_added"
  | "comment_resolved"
  | "comment_reopened"
  | "mention_created"
  | "review_requested"
  | "review_withdrawn"
  | "review_approved"
  | "review_rejected"
  | "share_link_created"
  | "share_link_revoked"
  | "launch_readiness_completed"
  | "final_approval_completed"
  | "export_generated"
  | "figma_synced";

export interface ActivityEvent {
  id: string;
  projectId: string;
  actorUserId: string;
  actorName: string;
  actorRole?: ProjectRole;
  eventType: ActivityEventType;
  summary: string;
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}

export type ShareLinkScope = "project-view" | "review-view" | "launch-report";

export interface ShareLink {
  id: string;
  projectId: string;
  tokenHash: string;
  tokenPreview: string;
  scope: ShareLinkScope;
  includeComments: boolean;
  label?: string;
  createdByUserId: string;
  createdByName: string;
  expiresAt: string;
  revokedAt?: string;
  revokedByUserId?: string;
  createdAt: string;
}

export type LaunchCategoryId =
  | "ux-quality"
  | "visual-quality"
  | "accessibility"
  | "design-consistency"
  | "responsive-readiness"
  | "content-readiness"
  | "interaction-readiness"
  | "validation"
  | "review-approval"
  | "handoff-readiness";

export type LaunchCheckStatus =
  | "pass"
  | "warning"
  | "fail"
  | "insufficient-evidence";

export interface LaunchCategoryEvaluation {
  category: LaunchCategoryId;
  label: string;
  status: LaunchCheckStatus;
  scoreContribution: number;
  maxWeight: number;
  evidenceSummary: string;
  details: string[];
}

export interface LaunchChecklistItem {
  id: string;
  category: LaunchCategoryId;
  section:
    | "UX"
    | "Visual"
    | "Accessibility"
    | "Consistency"
    | "Responsive"
    | "Content"
    | "Review"
    | "Validation"
    | "Handoff";
  label: string;
  status: LaunchCheckStatus;
  kind: "automated" | "human-review";
  acknowledged: boolean;
  acknowledgedByName?: string;
  acknowledgedAt?: string;
  evidence: string;
  targetStep?: "audit" | "improve" | "review" | "validate" | "launch" | "figma" | "export";
}

export interface LaunchBlocker {
  id: string;
  severity: "critical" | "high" | "medium";
  title: string;
  description: string;
  category: LaunchCategoryId;
  targetStep: "audit" | "improve" | "review" | "validate" | "launch" | "figma" | "export";
}

export interface FinalLaunchApproval {
  id: string;
  projectId: string;
  readinessReportId: string;
  approvedByUserId: string;
  approvedByName: string;
  approvedAt: string;
  approvedRevision: number;
  approvedSnapshotId: string;
  decision: "approved" | "approved-with-owner-override";
  ownerOverrideReason?: string;
}

export interface LaunchReadinessReport {
  id: string;
  projectId: string;
  projectName: string;
  readinessScore: number;
  uxScore: number;
  uiScore: number;
  uxUsabilityScore: number;
  designConsistencyScore: number | null;
  validationStatus: "passed" | "failed" | "not-validated";
  reviewStatus: ReviewRequestStatus;
  approvedRevision: number | null;
  approvedSnapshotId: string | null;
  categories: LaunchCategoryEvaluation[];
  checklist: LaunchChecklistItem[];
  blockers: LaunchBlocker[];
  warnings: string[];
  passedChecks: string[];
  insufficientEvidence: string[];
  canApproveLaunch: boolean;
  canApproveWithOwnerOverride: boolean;
  finalApproval?: FinalLaunchApproval | null;
  generatedAt: string;
}
