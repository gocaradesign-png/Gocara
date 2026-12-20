import type {
  AppVisitRecord,
  AuditIssueRecord,
  AuditRecord,
  BetaFeedbackRecord,
  BetaUsageEventRecord,
  CertificateRecord,
  DesignInputRecord,
  EditorDocumentRecord,
  ProjectRecord,
  UserRecord,
  UserSessionActivityRecord,
  VersionRecord,
} from "./schema.ts";
import type { CodeGenerationRecord } from "../domain/code-generation.ts";
import type {
  ActivityEvent,
  CommentThread,
  FinalLaunchApproval,
  LaunchReadinessReport,
  ProjectComment,
  ProjectInvitation,
  ProjectInvitationStatus,
  ProjectMember,
  ReviewDecision,
  ReviewRequest,
  ShareLink,
} from "../domain/collaboration.ts";
import type { DesignSystemRecord } from "../domain/design-system.ts";
import type { FigmaSyncRecord } from "../domain/figma.ts";

export interface StorageAdapter<T> {
  read(): Promise<T>;
  write(data: T): Promise<void>;
  update(mutator: (data: T) => void | Promise<void>): Promise<T>;
}

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  create(user: UserRecord): Promise<UserRecord>;
  update(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null>;
  delete(id: string): Promise<boolean>;
  list(): Promise<UserRecord[]>;
}

export interface ProjectRepository {
  findById(id: string): Promise<ProjectRecord | null>;
  findByOwner(ownerId: string): Promise<ProjectRecord[]>;
  create(project: ProjectRecord): Promise<ProjectRecord>;
  update(id: string, updates: Partial<ProjectRecord>): Promise<ProjectRecord | null>;
  delete(id: string): Promise<boolean>;
  list(): Promise<ProjectRecord[]>;
}

export interface AuditRepository {
  findById(id: string): Promise<AuditRecord | null>;
  findByProjectId(projectId: string): Promise<AuditRecord[]>;
  create(audit: AuditRecord): Promise<AuditRecord>;
  update(id: string, updates: Partial<AuditRecord>): Promise<AuditRecord | null>;
  saveIssues(issues: AuditIssueRecord[]): Promise<void>;
  findIssuesByAuditId(auditId: string): Promise<AuditIssueRecord[]>;
  list(): Promise<AuditRecord[]>;
  delete(id: string): Promise<boolean>;
}

export interface VersionRepository {
  findById(id: string): Promise<VersionRecord | null>;
  findByProjectId(projectId: string): Promise<VersionRecord[]>;
  create(version: VersionRecord): Promise<VersionRecord>;
  update(id: string, updates: Partial<VersionRecord>): Promise<VersionRecord | null>;
  saveEditorDocument(document: EditorDocumentRecord): Promise<void>;
  findEditorDocumentByVersionId(versionId: string): Promise<EditorDocumentRecord | null>;
  findEditorDocumentByProjectId(projectId: string): Promise<EditorDocumentRecord | null>;
  delete(id: string): Promise<boolean>;
}

export interface DesignInputRepository {
  findById(id: string): Promise<DesignInputRecord | null>;
  findByProjectId(projectId: string): Promise<DesignInputRecord[]>;
  create(input: DesignInputRecord): Promise<DesignInputRecord>;
  update(id: string, updates: Partial<DesignInputRecord>): Promise<DesignInputRecord | null>;
  list(): Promise<DesignInputRecord[]>;
  delete(id: string): Promise<boolean>;
}

export interface CertificateRepository {
  findById(certificateId: string): Promise<CertificateRecord | null>;
  findByProjectId(projectId: string): Promise<CertificateRecord[]>;
  findBySnapshot(
    projectId: string,
    approvedSnapshotId: string,
    approvedRevision: number,
    originalDesignHash: string,
  ): Promise<CertificateRecord | null>;
  create(certificate: CertificateRecord): Promise<CertificateRecord>;
}

export interface SessionActivityRepository {
  recordLogin(entry: {
    sessionId: string;
    userId: string;
    userEmail?: string;
    userName?: string;
    loginAt: string;
  }): Promise<UserSessionActivityRecord>;
  touchActivity(entry: {
    sessionId: string;
    userId: string;
    userEmail?: string;
    userName?: string;
    fallbackLoginAt?: string;
    activeAt: string;
  }): Promise<UserSessionActivityRecord | null>;
  recordLogout(sessionId: string, logoutAt: string): Promise<UserSessionActivityRecord | null>;
  list(): Promise<UserSessionActivityRecord[]>;
}

export interface VisitRepository {
  recordVisit(entry: {
    id: string;
    visitorKey: string;
    path: string;
    userId?: string;
    seenAt: string;
    bucketKey: string;
  }): Promise<AppVisitRecord>;
  list(): Promise<AppVisitRecord[]>;
}

export interface BetaRepository {
  createFeedback(record: BetaFeedbackRecord): Promise<BetaFeedbackRecord>;
  listFeedback(): Promise<BetaFeedbackRecord[]>;
  recordEvent(record: BetaUsageEventRecord): Promise<BetaUsageEventRecord>;
  listEvents(): Promise<BetaUsageEventRecord[]>;
}

export interface FigmaSyncRepository {
  recordSync(record: FigmaSyncRecord): Promise<FigmaSyncRecord>;
  listByProject(projectId: string): Promise<FigmaSyncRecord[]>;
  findByIdempotencyKey(projectId: string, idempotencyKey: string): Promise<FigmaSyncRecord | null>;
  findBySyncCode(syncCode: string): Promise<FigmaSyncRecord | null>;
}

export interface CodeGenerationRepository {
  recordGeneration(record: CodeGenerationRecord): Promise<CodeGenerationRecord>;
  listByProject(projectId: string): Promise<CodeGenerationRecord[]>;
}

export interface DesignSystemRepository {
  saveSnapshot(record: DesignSystemRecord): Promise<DesignSystemRecord>;
  getLatestByProject(projectId: string): Promise<DesignSystemRecord | null>;
  listByProject(projectId: string): Promise<DesignSystemRecord[]>;
}

export interface CollaborationRepository {
  // Members
  upsertMember(member: ProjectMember): Promise<ProjectMember>;
  findMemberById(projectId: string, memberId: string): Promise<ProjectMember | null>;
  findMemberByUser(projectId: string, userId: string): Promise<ProjectMember | null>;
  findMemberByEmail(projectId: string, email: string): Promise<ProjectMember | null>;
  listMembersByProject(projectId: string): Promise<ProjectMember[]>;
  listProjectsForMemberUser(userId: string): Promise<ProjectMember[]>;

  // Invitations
  createInvitation(invite: ProjectInvitation): Promise<ProjectInvitation>;
  findInvitationByTokenHash(tokenHash: string): Promise<ProjectInvitation | null>;
  listInvitationsByProject(projectId: string): Promise<ProjectInvitation[]>;
  updateInvitationStatus(
    inviteId: string,
    updates: {
      status: ProjectInvitationStatus;
      acceptedAt?: string;
      acceptedByUserId?: string;
    },
  ): Promise<ProjectInvitation | null>;

  // Comment Threads & Comments
  createThread(thread: CommentThread): Promise<CommentThread>;
  findThreadById(threadId: string): Promise<CommentThread | null>;
  listThreadsByProject(projectId: string): Promise<CommentThread[]>;
  updateThread(thread: CommentThread): Promise<CommentThread>;
  addComment(comment: ProjectComment): Promise<ProjectComment>;
  listCommentsByProject(projectId: string): Promise<ProjectComment[]>;

  // Review Requests & Decisions
  saveReviewRequest(review: ReviewRequest): Promise<ReviewRequest>;
  findReviewRequestById(reviewId: string): Promise<ReviewRequest | null>;
  listReviewRequestsByProject(projectId: string): Promise<ReviewRequest[]>;
  recordReviewDecision(decision: ReviewDecision): Promise<ReviewDecision>;
  listReviewDecisionsByProject(projectId: string): Promise<ReviewDecision[]>;

  // Activity Timeline (append-only)
  appendActivity(event: ActivityEvent): Promise<ActivityEvent>;
  listActivityByProject(projectId: string): Promise<ActivityEvent[]>;

  // Share Links
  createShareLink(link: ShareLink): Promise<ShareLink>;
  findShareLinkByTokenHash(tokenHash: string): Promise<ShareLink | null>;
  listShareLinksByProject(projectId: string): Promise<ShareLink[]>;
  revokeShareLink(linkId: string, revokedByUserId: string, revokedAt: string): Promise<ShareLink | null>;

  // Launch Readiness & Final Approval
  saveLaunchReport(report: LaunchReadinessReport): Promise<LaunchReadinessReport>;
  getLatestLaunchReportByProject(projectId: string): Promise<LaunchReadinessReport | null>;
  listLaunchReportsByProject(projectId: string): Promise<LaunchReadinessReport[]>;
  saveFinalApproval(approval: FinalLaunchApproval): Promise<FinalLaunchApproval>;
  getFinalApprovalByProject(projectId: string): Promise<FinalLaunchApproval | null>;
}
