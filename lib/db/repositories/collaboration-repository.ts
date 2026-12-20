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
} from "../../domain/collaboration.ts";
import type { CollaborationRepository, StorageAdapter } from "../interfaces.ts";
import type { DatabaseSchema } from "../schema.ts";

export class StorageCollaborationRepository implements CollaborationRepository {
  private readonly adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async upsertMember(member: ProjectMember): Promise<ProjectMember> {
    const saved = structuredClone(member);
    await this.adapter.update((db) => {
      const list = db.projectMembers ?? [];
      const normalizedEmail = saved.email.trim().toLowerCase();
      saved.email = normalizedEmail;
      const idx = list.findIndex(
        (m) =>
          m.id === saved.id ||
          (m.projectId === saved.projectId && m.email.toLowerCase() === normalizedEmail),
      );
      if (idx >= 0) {
        list[idx] = saved;
      } else {
        list.push(saved);
      }
      db.projectMembers = list;
    });
    return structuredClone(saved);
  }

  async findMemberById(projectId: string, memberId: string): Promise<ProjectMember | null> {
    const db = await this.adapter.read();
    const match = (db.projectMembers ?? []).find(
      (m) => m.projectId === projectId && m.id === memberId,
    );
    return match ? structuredClone(match) : null;
  }

  async findMemberByUser(projectId: string, userId: string): Promise<ProjectMember | null> {
    const db = await this.adapter.read();
    const match = (db.projectMembers ?? []).find(
      (m) => m.projectId === projectId && m.userId === userId && m.status !== "removed",
    );
    return match ? structuredClone(match) : null;
  }

  async findMemberByEmail(projectId: string, email: string): Promise<ProjectMember | null> {
    const db = await this.adapter.read();
    const normalized = email.trim().toLowerCase();
    const match = (db.projectMembers ?? []).find(
      (m) =>
        m.projectId === projectId &&
        m.email.trim().toLowerCase() === normalized &&
        m.status !== "removed",
    );
    return match ? structuredClone(match) : null;
  }

  async listMembersByProject(projectId: string): Promise<ProjectMember[]> {
    const db = await this.adapter.read();
    return (db.projectMembers ?? [])
      .filter((m) => m.projectId === projectId && m.status !== "removed")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => structuredClone(m));
  }

  async listProjectsForMemberUser(userId: string): Promise<ProjectMember[]> {
    const db = await this.adapter.read();
    return (db.projectMembers ?? [])
      .filter((m) => m.userId === userId && m.status === "active")
      .map((m) => structuredClone(m));
  }

  async createInvitation(invite: ProjectInvitation): Promise<ProjectInvitation> {
    const saved = structuredClone(invite);
    saved.email = saved.email.trim().toLowerCase();
    await this.adapter.update((db) => {
      const list = db.projectInvitations ?? [];
      list.unshift(saved);
      db.projectInvitations = list;
    });
    return structuredClone(saved);
  }

  async findInvitationByTokenHash(tokenHash: string): Promise<ProjectInvitation | null> {
    const db = await this.adapter.read();
    const match = (db.projectInvitations ?? []).find((inv) => inv.tokenHash === tokenHash);
    return match ? structuredClone(match) : null;
  }

  async listInvitationsByProject(projectId: string): Promise<ProjectInvitation[]> {
    const db = await this.adapter.read();
    return (db.projectInvitations ?? [])
      .filter((inv) => inv.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((inv) => structuredClone(inv));
  }

  async updateInvitationStatus(
    inviteId: string,
    updates: {
      status: ProjectInvitationStatus;
      acceptedAt?: string;
      acceptedByUserId?: string;
    },
  ): Promise<ProjectInvitation | null> {
    let result: ProjectInvitation | null = null;
    await this.adapter.update((db) => {
      const list = db.projectInvitations ?? [];
      const idx = list.findIndex((inv) => inv.id === inviteId);
      if (idx < 0) return;
      list[idx] = {
        ...list[idx]!,
        status: updates.status,
        ...(updates.acceptedAt ? { acceptedAt: updates.acceptedAt } : {}),
        ...(updates.acceptedByUserId ? { acceptedByUserId: updates.acceptedByUserId } : {}),
      };
      db.projectInvitations = list;
      result = structuredClone(list[idx]!);
    });
    return result;
  }

  async createThread(thread: CommentThread): Promise<CommentThread> {
    const saved = structuredClone(thread);
    await this.adapter.update((db) => {
      const list = db.commentThreads ?? [];
      list.unshift(saved);
      db.commentThreads = list;
    });
    return structuredClone(saved);
  }

  async findThreadById(threadId: string): Promise<CommentThread | null> {
    const db = await this.adapter.read();
    const match = (db.commentThreads ?? []).find((t) => t.id === threadId);
    return match ? structuredClone(match) : null;
  }

  async listThreadsByProject(projectId: string): Promise<CommentThread[]> {
    const db = await this.adapter.read();
    return (db.commentThreads ?? [])
      .filter((t) => t.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((t) => structuredClone(t));
  }

  async updateThread(thread: CommentThread): Promise<CommentThread> {
    const saved = structuredClone(thread);
    await this.adapter.update((db) => {
      const list = db.commentThreads ?? [];
      const idx = list.findIndex((t) => t.id === saved.id);
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      db.commentThreads = list;
    });
    return structuredClone(saved);
  }

  async addComment(comment: ProjectComment): Promise<ProjectComment> {
    const saved = structuredClone(comment);
    await this.adapter.update((db) => {
      const list = db.comments ?? [];
      list.push(saved);
      db.comments = list;
    });
    return structuredClone(saved);
  }

  async listCommentsByProject(projectId: string): Promise<ProjectComment[]> {
    const db = await this.adapter.read();
    return (db.comments ?? [])
      .filter((c) => c.projectId === projectId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((c) => structuredClone(c));
  }

  async saveReviewRequest(review: ReviewRequest): Promise<ReviewRequest> {
    const saved = structuredClone(review);
    await this.adapter.update((db) => {
      const list = db.reviewRequests ?? [];
      const idx = list.findIndex((r) => r.id === saved.id);
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      db.reviewRequests = list;
    });
    return structuredClone(saved);
  }

  async findReviewRequestById(reviewId: string): Promise<ReviewRequest | null> {
    const db = await this.adapter.read();
    const match = (db.reviewRequests ?? []).find((r) => r.id === reviewId);
    return match ? structuredClone(match) : null;
  }

  async listReviewRequestsByProject(projectId: string): Promise<ReviewRequest[]> {
    const db = await this.adapter.read();
    return (db.reviewRequests ?? [])
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => structuredClone(r));
  }

  async recordReviewDecision(decision: ReviewDecision): Promise<ReviewDecision> {
    const saved = structuredClone(decision);
    await this.adapter.update((db) => {
      const list = db.reviewDecisions ?? [];
      list.unshift(saved);
      db.reviewDecisions = list;
    });
    return structuredClone(saved);
  }

  async listReviewDecisionsByProject(projectId: string): Promise<ReviewDecision[]> {
    const db = await this.adapter.read();
    return (db.reviewDecisions ?? [])
      .filter((d) => d.projectId === projectId)
      .sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))
      .map((d) => structuredClone(d));
  }

  async appendActivity(event: ActivityEvent): Promise<ActivityEvent> {
    const saved = structuredClone(event);
    await this.adapter.update((db) => {
      const list = db.activityEvents ?? [];
      list.unshift(saved);
      db.activityEvents = list.slice(0, 1500);
    });
    return structuredClone(saved);
  }

  async listActivityByProject(projectId: string): Promise<ActivityEvent[]> {
    const db = await this.adapter.read();
    return (db.activityEvents ?? [])
      .filter((ev) => ev.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((ev) => structuredClone(ev));
  }

  async createShareLink(link: ShareLink): Promise<ShareLink> {
    const saved = structuredClone(link);
    await this.adapter.update((db) => {
      const list = db.shareLinks ?? [];
      list.unshift(saved);
      db.shareLinks = list;
    });
    return structuredClone(saved);
  }

  async findShareLinkByTokenHash(tokenHash: string): Promise<ShareLink | null> {
    const db = await this.adapter.read();
    const match = (db.shareLinks ?? []).find((l) => l.tokenHash === tokenHash);
    return match ? structuredClone(match) : null;
  }

  async listShareLinksByProject(projectId: string): Promise<ShareLink[]> {
    const db = await this.adapter.read();
    return (db.shareLinks ?? [])
      .filter((l) => l.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((l) => structuredClone(l));
  }

  async revokeShareLink(
    linkId: string,
    revokedByUserId: string,
    revokedAt: string,
  ): Promise<ShareLink | null> {
    let result: ShareLink | null = null;
    await this.adapter.update((db) => {
      const list = db.shareLinks ?? [];
      const idx = list.findIndex((l) => l.id === linkId);
      if (idx < 0) return;
      list[idx] = {
        ...list[idx]!,
        revokedAt,
        revokedByUserId,
      };
      db.shareLinks = list;
      result = structuredClone(list[idx]!);
    });
    return result;
  }

  async saveLaunchReport(report: LaunchReadinessReport): Promise<LaunchReadinessReport> {
    const saved = structuredClone(report);
    await this.adapter.update((db) => {
      const list = db.launchReadinessReports ?? [];
      const idx = list.findIndex((r) => r.id === saved.id);
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      db.launchReadinessReports = list.slice(0, 200);
    });
    return structuredClone(saved);
  }

  async getLatestLaunchReportByProject(projectId: string): Promise<LaunchReadinessReport | null> {
    const list = await this.listLaunchReportsByProject(projectId);
    return list[0] ?? null;
  }

  async listLaunchReportsByProject(projectId: string): Promise<LaunchReadinessReport[]> {
    const db = await this.adapter.read();
    return (db.launchReadinessReports ?? [])
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
      .map((r) => structuredClone(r));
  }

  async saveFinalApproval(approval: FinalLaunchApproval): Promise<FinalLaunchApproval> {
    const saved = structuredClone(approval);
    await this.adapter.update((db) => {
      const list = db.finalLaunchApprovals ?? [];
      const idx = list.findIndex(
        (a) => a.projectId === saved.projectId || a.id === saved.id,
      );
      if (idx >= 0) list[idx] = saved;
      else list.unshift(saved);
      db.finalLaunchApprovals = list;
    });
    return structuredClone(saved);
  }

  async getFinalApprovalByProject(projectId: string): Promise<FinalLaunchApproval | null> {
    const db = await this.adapter.read();
    const match = (db.finalLaunchApprovals ?? []).find((a) => a.projectId === projectId);
    return match ? structuredClone(match) : null;
  }
}
