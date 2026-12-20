"use client";

import React, { useMemo, useState } from "react";
import type {
  ActivityEvent,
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
} from "@/lib/domain/collaboration";
import type { RolePermissionMatrix } from "@/lib/collaboration/permissions";

export type CollaborationTabId = "comments" | "review" | "team" | "activity";

export interface CollaborationPanelProps {
  projectId: string;
  projectName: string;
  isDemoMode?: boolean;
  userRole: ProjectRole;
  permissions: RolePermissionMatrix;
  members: ProjectMember[];
  invitations: ProjectInvitation[];
  threads: CommentThread[];
  comments: ProjectComment[];
  reviewRequests: ReviewRequest[];
  reviewDecisions: ReviewDecision[];
  activity: ActivityEvent[];
  shareLinks: ShareLink[];
  currentScore: number;
  uiScore: number;
  uxUsabilityScore: number;
  isValidatedCurrent: boolean;
  approvedRevision: number | null;
  approvedSnapshotId: string | null;
  defaultCommentTarget?: {
    targetType: CommentTargetType;
    targetLabel: string;
    issueId?: string;
    elementId?: string;
    pageId?: string;
  } | null;
  initialTab?: CollaborationTabId;
  onRefresh: () => Promise<void>;
  onLocalStateUpdate?: (updater: (prev: CollaborationSnapshotPayload) => CollaborationSnapshotPayload) => void;
  onClose?: () => void;
}

export interface CollaborationSnapshotPayload {
  members: ProjectMember[];
  invitations: ProjectInvitation[];
  threads: CommentThread[];
  comments: ProjectComment[];
  reviewRequests: ReviewRequest[];
  reviewDecisions: ReviewDecision[];
  activity: ActivityEvent[];
  shareLinks: ShareLink[];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "GC";
}

function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function reviewStatusPresentation(status: ReviewRequest["status"]): {
  label: string;
  bg: string;
  border: string;
  color: string;
} {
  switch (status) {
    case "approved":
      return { label: "Review Approved", bg: "#edf5ef", border: "#c5decb", color: "#166534" };
    case "changes-requested":
      return { label: "Changes Requested", bg: "#fef2f2", border: "#fecaca", color: "#b91c1c" };
    case "requested":
      return { label: "In Review", bg: "#eff6ff", border: "#bfdbfe", color: "#1d4ed8" };
    case "cancelled":
      return { label: "Withdrawn", bg: "#f3f4f6", border: "#e5e7eb", color: "#4b5563" };
    default:
      return { label: "Draft (Not Requested)", bg: "#fff7ed", border: "#fed7aa", color: "#b45309" };
  }
}

export function CollaborationPanel({
  projectId,
  projectName,
  isDemoMode = false,
  userRole,
  permissions,
  members,
  invitations,
  threads,
  comments,
  reviewRequests,
  reviewDecisions,
  activity,
  shareLinks,
  currentScore,
  uiScore,
  uxUsabilityScore,
  isValidatedCurrent,
  approvedRevision,
  approvedSnapshotId,
  defaultCommentTarget,
  initialTab = "comments",
  onRefresh,
  onLocalStateUpdate,
  onClose,
}: CollaborationPanelProps) {
  const [activeTab, setActiveTab] = useState<CollaborationTabId>(initialTab);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Comment state
  const [threadFilter, setThreadFilter] = useState<"all" | "open" | "resolved">("all");
  const [newTargetType, setNewTargetType] = useState<CommentTargetType>(
    defaultCommentTarget?.targetType ?? "review",
  );
  const [newTargetLabel, setNewTargetLabel] = useState<string>(
    defaultCommentTarget?.targetLabel ?? "General Design Review",
  );
  const [newCommentBody, setNewCommentBody] = useState("");
  const [newIsBlocking, setNewIsBlocking] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Review state
  const [reviewTitle, setReviewTitle] = useState(
    `${projectName} · Revision #${approvedRevision ?? 0} Review`,
  );
  const [reviewNotes, setReviewNotes] = useState("");
  const [selectedReviewerId, setSelectedReviewerId] = useState<string>("");
  const [decisionRationale, setDecisionRationale] = useState("");

  // Team / Invite state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<Exclude<ProjectRole, "owner">>("reviewer");
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);

  // Share Links state
  const [shareScope, setShareScope] = useState<ShareLinkScope>("review-view");
  const [shareIncludeComments, setShareIncludeComments] = useState(true);
  const [shareLabel, setShareLabel] = useState("");
  const [shareHours, setShareHours] = useState(72);
  const [latestShareUrl, setLatestShareUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const latestReview = reviewRequests[0] ?? null;
  const openThreadsCount = threads.filter((t) => t.status === "open").length;
  const blockingThreadsCount = threads.filter((t) => t.status === "open" && t.isBlocking).length;
  const filteredThreads = useMemo(() => {
    if (threadFilter === "all") return threads;
    return threads.filter((t) => t.status === threadFilter);
  }, [threads, threadFilter]);

  const reviewersList = members.filter(
    (m) => m.status !== "removed" && (m.role === "reviewer" || m.role === "owner"),
  );

  async function handleCopy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      setCopiedUrl(null);
    }
  }

  async function handleCreateThread(e: React.FormEvent) {
    e.preventDefault();
    if (!permissions.addComment || !newCommentBody.trim()) return;
    setErrorMsg(null);
    setBusyMessage("Posting comment…");
    try {
      if (isDemoMode) {
        const now = new Date().toISOString();
        const tid = `thr-demo-${Date.now()}`;
        const cid = `cmt-demo-${Date.now()}`;
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          threads: [
            {
              id: tid,
              projectId,
              targetType: newTargetType,
              targetLabel: newTargetLabel.trim() || "Design Review",
              ...(defaultCommentTarget?.issueId ? { issueId: defaultCommentTarget.issueId } : {}),
              ...(defaultCommentTarget?.elementId ? { elementId: defaultCommentTarget.elementId } : {}),
              ...(defaultCommentTarget?.pageId ? { pageId: defaultCommentTarget.pageId } : {}),
              isBlocking: newIsBlocking,
              status: "open",
              createdByUserId: "demo-user",
              createdByName: "Demo Designer",
              createdAt: now,
              updatedAt: now,
            },
            ...prev.threads,
          ],
          comments: [
            ...prev.comments,
            {
              id: cid,
              threadId: tid,
              projectId,
              authorUserId: "demo-user",
              authorName: "Demo Designer",
              authorRole: userRole,
              body: newCommentBody.trim(),
              mentions: [],
              createdAt: now,
              updatedAt: now,
            },
          ],
          activity: [
            {
              id: `act-demo-${Date.now()}`,
              projectId,
              actorUserId: "demo-user",
              actorName: "Demo Designer",
              actorRole: userRole,
              eventType: "comment_added",
              summary: `Commented on ${newTargetLabel.trim() || "Design Review"}.`,
              createdAt: now,
            },
            ...prev.activity,
          ],
        }));
      } else {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetType: newTargetType,
            targetLabel: newTargetLabel,
            ...(defaultCommentTarget?.issueId ? { issueId: defaultCommentTarget.issueId } : {}),
            ...(defaultCommentTarget?.elementId ? { elementId: defaultCommentTarget.elementId } : {}),
            ...(defaultCommentTarget?.pageId ? { pageId: defaultCommentTarget.pageId } : {}),
            isBlocking: newIsBlocking,
            body: newCommentBody,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to post comment.");
        }
        await onRefresh();
      }
      setNewCommentBody("");
      setNewIsBlocking(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to add comment.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleReply(threadId: string) {
    const body = replyDrafts[threadId]?.trim();
    if (!permissions.addComment || !body) return;
    setErrorMsg(null);
    setBusyMessage("Posting reply…");
    try {
      if (isDemoMode) {
        const now = new Date().toISOString();
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          comments: [
            ...prev.comments,
            {
              id: `cmt-demo-${Date.now()}`,
              threadId,
              projectId,
              authorUserId: "demo-user",
              authorName: "Demo Designer",
              authorRole: userRole,
              body,
              mentions: [],
              createdAt: now,
              updatedAt: now,
            },
          ],
          threads: prev.threads.map((t) =>
            t.id === threadId ? { ...t, updatedAt: now } : t,
          ),
        }));
      } else {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ threadId, body }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to post reply.");
        }
        await onRefresh();
      }
      setReplyDrafts((prev) => ({ ...prev, [threadId]: "" }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to post reply.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleToggleThreadStatus(thread: CommentThread) {
    if (!permissions.resolveComment) return;
    const action = thread.status === "open" ? "resolve" : "reopen";
    setErrorMsg(null);
    setBusyMessage(action === "resolve" ? "Resolving thread…" : "Reopening thread…");
    try {
      if (isDemoMode) {
        const now = new Date().toISOString();
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          threads: prev.threads.map((t) =>
            t.id === thread.id
              ? {
                  ...t,
                  status: action === "resolve" ? "resolved" : "open",
                  updatedAt: now,
                  ...(action === "resolve"
                    ? { resolvedAt: now, resolvedByUserId: "demo-user", resolvedByName: "Demo Designer" }
                    : {}),
                }
              : t,
          ),
          activity: [
            {
              id: `act-demo-${Date.now()}`,
              projectId,
              actorUserId: "demo-user",
              actorName: "Demo Designer",
              actorRole: userRole,
              eventType: action === "resolve" ? "comment_resolved" : "comment_reopened",
              summary: `${action === "resolve" ? "Resolved" : "Reopened"} "${thread.targetLabel}".`,
              createdAt: now,
            },
            ...prev.activity,
          ],
        }));
      } else {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/comments`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ threadId: thread.id, action }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to update comment thread.");
        }
        await onRefresh();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update thread.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleRequestReview(e: React.FormEvent) {
    e.preventDefault();
    if (!permissions.requestReview) return;
    setErrorMsg(null);
    setBusyMessage("Requesting review…");
    const chosenReviewer = members.find((m) => m.id === selectedReviewerId);
    try {
      if (isDemoMode) {
        const now = new Date().toISOString();
        const revReq: ReviewRequest = {
          id: `revreq-demo-${Date.now()}`,
          projectId,
          status: "requested",
          title: reviewTitle.trim() || "Design Review Request",
          ...(reviewNotes.trim() ? { notes: reviewNotes.trim() } : {}),
          requestedByUserId: "demo-user",
          requestedByName: "Demo Designer",
          ...(chosenReviewer ? { reviewerUserId: chosenReviewer.userId, reviewerName: chosenReviewer.name, reviewerEmail: chosenReviewer.email } : {}),
          ...(approvedSnapshotId ? { targetSnapshotId: approvedSnapshotId } : {}),
          ...(approvedRevision !== null ? { targetRevision: approvedRevision } : {}),
          validatedScoreAtRequest: currentScore,
          requestedAt: now,
          updatedAt: now,
        };
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          reviewRequests: [revReq, ...prev.reviewRequests],
          activity: [
            {
              id: `act-demo-${Date.now()}`,
              projectId,
              actorUserId: "demo-user",
              actorName: "Demo Designer",
              actorRole: userRole,
              eventType: "review_requested",
              summary: `Requested review: ${revReq.title}.`,
              createdAt: now,
            },
            ...prev.activity,
          ],
        }));
      } else {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/reviews`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: reviewTitle,
            notes: reviewNotes,
            ...(chosenReviewer
              ? {
                  reviewerUserId: chosenReviewer.userId,
                  reviewerName: chosenReviewer.name,
                  reviewerEmail: chosenReviewer.email,
                }
              : {}),
            ...(approvedSnapshotId ? { targetSnapshotId: approvedSnapshotId } : {}),
            ...(approvedRevision !== null ? { targetRevision: approvedRevision } : {}),
            validatedScoreAtRequest: currentScore,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to request review.");
        }
        await onRefresh();
      }
      setReviewNotes("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to request review.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleReviewAction(
    reviewRequestId: string,
    action: "approved" | "changes-requested" | "withdraw",
  ) {
    setErrorMsg(null);
    setBusyMessage("Updating review decision…");
    try {
      if (isDemoMode) {
        const now = new Date().toISOString();
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          reviewRequests: prev.reviewRequests.map((r) =>
            r.id === reviewRequestId
              ? {
                  ...r,
                  status: action === "withdraw" ? "cancelled" : action,
                  updatedAt: now,
                }
              : r,
          ),
          ...(action !== "withdraw"
            ? {
                reviewDecisions: [
                  {
                    id: `revdec-demo-${Date.now()}`,
                    reviewRequestId,
                    projectId,
                    decision: action,
                    reviewerUserId: "demo-user",
                    reviewerName: "Demo Reviewer",
                    rationale:
                      decisionRationale.trim() ||
                      (action === "approved" ? "Approved in review." : "Changes requested."),
                    decidedAt: now,
                  },
                  ...prev.reviewDecisions,
                ],
              }
            : {}),
          activity: [
            {
              id: `act-demo-${Date.now()}`,
              projectId,
              actorUserId: "demo-user",
              actorName: "Demo Reviewer",
              actorRole: userRole,
              eventType:
                action === "withdraw"
                  ? "review_withdrawn"
                  : action === "approved"
                    ? "review_approved"
                    : "review_rejected",
              summary:
                action === "withdraw"
                  ? "Withdrew review request."
                  : action === "approved"
                    ? "Approved team review."
                    : `Requested changes: ${decisionRationale.trim() || "Review feedback"}`,
              createdAt: now,
            },
            ...prev.activity,
          ],
        }));
      } else {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/reviews`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reviewRequestId,
            action,
            rationale: decisionRationale,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to update review.");
        }
        await onRefresh();
      }
      setDecisionRationale("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update review.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    if (!permissions.manageMembers || !inviteEmail.trim()) return;
    setErrorMsg(null);
    setBusyMessage("Creating secure invitation…");
    try {
      if (isDemoMode) {
        const now = new Date().toISOString();
        const emailLower = inviteEmail.trim().toLowerCase();
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          members: [
            ...prev.members,
            {
              id: `member-demo-${Date.now()}`,
              projectId,
              email: emailLower,
              name: inviteName.trim() || emailLower.split("@")[0] || "Collaborator",
              role: inviteRole,
              status: "invited",
              createdAt: now,
              updatedAt: now,
            },
          ],
          activity: [
            {
              id: `act-demo-${Date.now()}`,
              projectId,
              actorUserId: "demo-user",
              actorName: "Demo Owner",
              actorRole: "owner",
              eventType: "member_invited",
              summary: `Invited ${emailLower} as ${inviteRole}.`,
              createdAt: now,
            },
            ...prev.activity,
          ],
        }));
      } else {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: inviteEmail,
            name: inviteName,
            role: inviteRole,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          invitePath?: string;
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to create invitation.");
        }
        if (data.invitePath && typeof window !== "undefined") {
          setLatestInviteUrl(`${window.location.origin}${data.invitePath}`);
        }
        await onRefresh();
      }
      setInviteEmail("");
      setInviteName("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to invite member.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleChangeMemberRole(memberId: string, role: Exclude<ProjectRole, "owner">) {
    if (!permissions.manageMembers) return;
    setErrorMsg(null);
    setBusyMessage("Updating member role…");
    try {
      if (isDemoMode) {
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          members: prev.members.map((m) => (m.id === memberId ? { ...m, role } : m)),
        }));
      } else {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/members`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId, role }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to update role.");
        }
        await onRefresh();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update role.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!permissions.manageMembers) return;
    setErrorMsg(null);
    setBusyMessage("Removing member…");
    try {
      if (isDemoMode) {
        onLocalStateUpdate?.((prev) => ({
          ...prev,
          members: prev.members.filter((m) => m.id !== memberId),
        }));
      } else {
        const res = await fetch(
          `/api/projects/${encodeURIComponent(projectId)}/members?memberId=${encodeURIComponent(memberId)}`,
          { method: "DELETE" },
        );
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          throw new Error(data.error ?? "Failed to remove member.");
        }
        await onRefresh();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to remove member.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleCreateShareLink(e: React.FormEvent) {
    e.preventDefault();
    if (!permissions.manageShareLinks || isDemoMode) return;
    setErrorMsg(null);
    setBusyMessage("Creating scoped share link…");
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/share-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: shareScope,
          includeComments: shareIncludeComments,
          label: shareLabel,
          expiresInHours: shareHours,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; sharePath?: string };
      if (!res.ok || !data.ok || !data.sharePath) {
        throw new Error(data.error ?? "Failed to create share link.");
      }
      if (typeof window !== "undefined") {
        setLatestShareUrl(`${window.location.origin}${data.sharePath}`);
      }
      setShareLabel("");
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create share link.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleRevokeShareLink(linkId: string) {
    if (!permissions.manageShareLinks || isDemoMode) return;
    setErrorMsg(null);
    setBusyMessage("Revoking share link…");
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/share-links?linkId=${encodeURIComponent(linkId)}`,
        { method: "DELETE" },
      );
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Failed to revoke share link.");
      }
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to revoke share link.");
    } finally {
      setBusyMessage(null);
    }
  }

  const tabs: Array<{ id: CollaborationTabId; label: string }> = [
    { id: "comments", label: `Comments (${openThreadsCount} open)` },
    { id: "review", label: "Review Center" },
    { id: "team", label: `Team & Share (${members.length})` },
    { id: "activity", label: `Activity (${activity.length})` },
  ];

  const reviewBadge = reviewStatusPresentation(latestReview?.status ?? "draft");

  return (
    <section
      data-testid="collaboration-panel"
      style={{
        background: "#fcfbf7",
        border: "1px solid #e6e3da",
        borderRadius: "16px",
        padding: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        color: "#111622",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
          paddingBottom: "14px",
          borderBottom: "1px solid #e6e3da",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "#166534",
                fontFamily: "var(--gc-font-mono, monospace)",
              }}
            >
              Collaboration &amp; Governance
            </span>
            <span
              data-testid="collab-role-badge"
              style={{
                fontSize: "11px",
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: "999px",
                background: "#ffffff",
                border: "1px solid #d5d1c5",
                color: "#111622",
                textTransform: "capitalize",
              }}
            >
              Role: {userRole}
            </span>
          </div>
          <h3 style={{ margin: "4px 0 2px 0", fontSize: "19px", fontWeight: 600 }}>
            {projectName} · Review, Discussion &amp; Team
          </h3>
          <p style={{ margin: 0, fontSize: "13px", color: "#657082" }}>
            Team discussion and review approval sit alongside canonical design validation without altering UX audit scores.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {busyMessage && <span style={{ fontSize: "12px", color: "#657082" }}>{busyMessage}</span>}
          {onClose && (
            <button
              type="button"
              data-testid="collab-close-btn"
              onClick={onClose}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                color: "#111622",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              ✕ Close
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          data-testid="collab-error-banner"
          style={{
            padding: "10px 12px",
            borderRadius: "8px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            fontSize: "12.5px",
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* Sub-tabs */}
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }} role="tablist" aria-label="Collaboration sections">
        {tabs.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`collab-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: active ? "1px solid #111622" : "1px solid #e6e3da",
                background: active ? "#111622" : "#ffffff",
                color: active ? "#ffffff" : "#3c4453",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: COMMENTS */}
      {activeTab === "comments" && (
        <div data-testid="collab-comments-view" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {permissions.addComment ? (
            <form
              onSubmit={(e) => void handleCreateThread(e)}
              style={{
                padding: "14px",
                borderRadius: "12px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <select
                  aria-label="Comment target type"
                  value={newTargetType}
                  onChange={(e) => setNewTargetType(e.target.value as CommentTargetType)}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid #d5d1c5",
                    background: "#fcfbf7",
                    fontSize: "12.5px",
                  }}
                >
                  <option value="review">Review State</option>
                  <option value="issue">Audit Issue</option>
                  <option value="element">Design Element</option>
                  <option value="page">Page</option>
                  <option value="recommendation">Recommendation</option>
                  <option value="design-system-issue">Design System Issue</option>
                </select>
                <input
                  type="text"
                  aria-label="Comment target label"
                  value={newTargetLabel}
                  onChange={(e) => setNewTargetLabel(e.target.value)}
                  placeholder="Target label (e.g. Primary CTA contrast)"
                  style={{
                    flex: "1 1 220px",
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid #d5d1c5",
                    background: "#fcfbf7",
                    fontSize: "12.5px",
                  }}
                />
              </div>
              <textarea
                rows={2}
                data-testid="collab-new-comment-input"
                value={newCommentBody}
                onChange={(e) => setNewCommentBody(e.target.value)}
                placeholder="Add feedback or @mention a teammate (e.g. @reviewer Please check button contrast)…"
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  padding: "9px 11px",
                  borderRadius: "8px",
                  border: "1px solid #d5d1c5",
                  background: "#fcfbf7",
                  fontSize: "13px",
                  resize: "vertical",
                }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#475569" }}>
                  <input
                    type="checkbox"
                    checked={newIsBlocking}
                    onChange={(e) => setNewIsBlocking(e.target.checked)}
                  />
                  Mark thread as blocking for launch
                </label>
                <button
                  type="submit"
                  data-testid="collab-post-comment-btn"
                  disabled={!newCommentBody.trim()}
                  style={{
                    padding: "7px 14px",
                    borderRadius: "8px",
                    background: newCommentBody.trim() ? "#111622" : "#94a3b8",
                    border: "none",
                    color: "#ffffff",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: newCommentBody.trim() ? "pointer" : "not-allowed",
                  }}
                >
                  Post Comment
                </button>
              </div>
            </form>
          ) : (
            <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#ffffff", border: "1px solid #e6e3da", fontSize: "12.5px", color: "#657082" }}>
              Your role ({userRole}) is read-only and cannot create or resolve comments.
            </div>
          )}

          {/* Filter */}
          <div style={{ display: "flex", gap: "6px" }}>
            {(["all", "open", "resolved"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setThreadFilter(f)}
                style={{
                  padding: "4px 10px",
                  borderRadius: "7px",
                  border: threadFilter === f ? "1px solid #111622" : "1px solid #e6e3da",
                  background: threadFilter === f ? "#f7f5ed" : "#ffffff",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  textTransform: "capitalize",
                }}
              >
                {f}
              </button>
            ))}
          </div>

          {filteredThreads.length === 0 ? (
            <div style={{ padding: "16px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da", fontSize: "13px", color: "#657082" }}>
              No comment threads in this view yet.
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const threadComments = comments.filter((c) => c.threadId === thread.id);
              return (
                <article
                  key={thread.id}
                  data-testid={`collab-thread-${thread.id}`}
                  style={{
                    padding: "14px",
                    borderRadius: "12px",
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
                      <span
                        style={{
                          fontSize: "10.5px",
                          fontWeight: 700,
                          padding: "2px 7px",
                          borderRadius: "6px",
                          background: "#f7f5ed",
                          border: "1px solid #d5d1c5",
                          textTransform: "uppercase",
                        }}
                      >
                        {thread.targetType}
                      </span>
                      <strong style={{ fontSize: "13.5px" }}>{thread.targetLabel}</strong>
                      {thread.isBlocking && (
                        <span style={{ fontSize: "11px", fontWeight: 700, color: "#b91c1c" }}>
                          • Blocking
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 600,
                          padding: "2px 7px",
                          borderRadius: "999px",
                          background: thread.status === "resolved" ? "#edf5ef" : "#fff7ed",
                          color: thread.status === "resolved" ? "#166534" : "#b45309",
                        }}
                      >
                        {thread.status === "resolved" ? "Resolved" : "Open"}
                      </span>
                    </div>

                    {permissions.resolveComment && (
                      <button
                        type="button"
                        data-testid={`collab-resolve-thread-${thread.id}`}
                        onClick={() => void handleToggleThreadStatus(thread)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: "7px",
                          background: "#fcfbf7",
                          border: "1px solid #d5d1c5",
                          fontSize: "11.5px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {thread.status === "open" ? "Resolve" : "Reopen"}
                      </button>
                    )}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {threadComments.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: "8px 10px",
                          borderRadius: "8px",
                          background: "#fcfbf7",
                          border: "1px solid #e6e3da",
                          fontSize: "12.5px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11.5px", color: "#657082", marginBottom: "3px" }}>
                          <span>
                            <strong style={{ color: "#111622" }}>{c.authorName}</strong> ({c.authorRole})
                          </span>
                          <span>{formatDate(c.createdAt)}</span>
                        </div>
                        <div style={{ color: "#111622", lineHeight: 1.45 }}>{c.body}</div>
                        {c.mentions.length > 0 && (
                          <div style={{ marginTop: "4px", fontSize: "11px", color: "#1d4ed8" }}>
                            Mentions: {c.mentions.map((m) => `@${m.handle}`).join(", ")}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {permissions.addComment && (
                    <div style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="text"
                        data-testid={`collab-reply-input-${thread.id}`}
                        value={replyDrafts[thread.id] ?? ""}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [thread.id]: e.target.value }))
                        }
                        placeholder="Write a reply…"
                        style={{
                          flex: 1,
                          padding: "6px 10px",
                          borderRadius: "7px",
                          border: "1px solid #d5d1c5",
                          background: "#fcfbf7",
                          fontSize: "12.5px",
                        }}
                      />
                      <button
                        type="button"
                        data-testid={`collab-reply-btn-${thread.id}`}
                        onClick={() => void handleReply(thread.id)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "7px",
                          background: "#111622",
                          border: "none",
                          color: "#ffffff",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Reply
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: REVIEW CENTER */}
      {activeTab === "review" && (
        <div data-testid="collab-review-center" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
              gap: "10px",
            }}
          >
            <div style={{ padding: "12px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
              <div style={{ fontSize: "11px", color: "#657082" }}>Team Review Status</div>
              <div
                data-testid="review-center-status-badge"
                style={{
                  display: "inline-block",
                  marginTop: "5px",
                  padding: "3px 9px",
                  borderRadius: "999px",
                  background: reviewBadge.bg,
                  border: `1px solid ${reviewBadge.border}`,
                  color: reviewBadge.color,
                  fontSize: "12px",
                  fontWeight: 700,
                }}
              >
                {reviewBadge.label}
              </div>
            </div>
            <div style={{ padding: "12px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
              <div style={{ fontSize: "11px", color: "#657082" }}>Canonical Design Status</div>
              <div
                data-testid="review-center-validation-badge"
                style={{
                  display: "inline-block",
                  marginTop: "5px",
                  padding: "3px 9px",
                  borderRadius: "999px",
                  background: isValidatedCurrent ? "#edf5ef" : "#fff7ed",
                  border: isValidatedCurrent ? "1px solid #c5decb" : "1px solid #fed7aa",
                  color: isValidatedCurrent ? "#166534" : "#b45309",
                  fontSize: "12px",
                  fontWeight: 700,
                }}
              >
                {isValidatedCurrent
                  ? `Design Validated (Rev #${approvedRevision ?? 0})`
                  : "Not Yet Validated"}
              </div>
            </div>
            <div style={{ padding: "12px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
              <div style={{ fontSize: "11px", color: "#657082" }}>UX / UI Scores</div>
              <div style={{ fontSize: "14px", fontWeight: 700, marginTop: "6px" }}>
                {currentScore}/100 (UI {uiScore} · UX {uxUsabilityScore})
              </div>
            </div>
            <div style={{ padding: "12px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
              <div style={{ fontSize: "11px", color: "#657082" }}>Open Threads</div>
              <div style={{ fontSize: "14px", fontWeight: 700, marginTop: "6px" }}>
                {openThreadsCount} open ({blockingThreadsCount} blocking)
              </div>
            </div>
          </div>

          <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#f7f5ed", border: "1px solid #e6e3da", fontSize: "12px", color: "#3c4453" }}>
            <strong>Governance Rule:</strong> <em>Review Approved</em> confirms team sign-off only. It does not change UX scores or substitute for <em>Design Validated</em> (Step 04 re-audit).
          </div>

          {permissions.requestReview && (
            <form
              onSubmit={(e) => void handleRequestReview(e)}
              style={{
                padding: "14px",
                borderRadius: "12px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <strong style={{ fontSize: "14px" }}>Request Team Review</strong>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <input
                  type="text"
                  data-testid="review-request-title-input"
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Review title"
                  style={{
                    flex: "1 1 240px",
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid #d5d1c5",
                    background: "#fcfbf7",
                    fontSize: "12.5px",
                  }}
                />
                <select
                  aria-label="Assign reviewer"
                  value={selectedReviewerId}
                  onChange={(e) => setSelectedReviewerId(e.target.value)}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid #d5d1c5",
                    background: "#fcfbf7",
                    fontSize: "12.5px",
                  }}
                >
                  <option value="">Any Reviewer / Owner</option>
                  {reviewersList.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.role})
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Context for reviewer (optional)…"
                style={{
                  padding: "7px 10px",
                  borderRadius: "8px",
                  border: "1px solid #d5d1c5",
                  background: "#fcfbf7",
                  fontSize: "12.5px",
                }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  data-testid="request-review-submit-btn"
                  style={{
                    padding: "8px 16px",
                    borderRadius: "8px",
                    background: "#111622",
                    border: "none",
                    color: "#ffffff",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {latestReview?.status === "changes-requested" ? "Request Review Again" : "Request Review"}
                </button>
              </div>
            </form>
          )}

          {latestReview && (
            <div
              style={{
                padding: "14px",
                borderRadius: "12px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                <div>
                  <strong style={{ fontSize: "14.5px" }}>{latestReview.title}</strong>
                  <div style={{ fontSize: "12px", color: "#657082", marginTop: "2px" }}>
                    Requested by {latestReview.requestedByName} on {formatDate(latestReview.requestedAt)}
                    {latestReview.reviewerName ? ` · Reviewer: ${latestReview.reviewerName}` : ""}
                  </div>
                </div>
                {latestReview.status === "requested" && permissions.requestReview && (
                  <button
                    type="button"
                    data-testid="withdraw-review-btn"
                    onClick={() => void handleReviewAction(latestReview.id, "withdraw")}
                    style={{
                      padding: "5px 10px",
                      borderRadius: "7px",
                      background: "#fcfbf7",
                      border: "1px solid #d5d1c5",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Withdraw Review
                  </button>
                )}
              </div>

              {permissions.submitReviewDecision && latestReview.status === "requested" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "8px", borderTop: "1px solid #e6e3da" }}>
                  <input
                    type="text"
                    data-testid="review-decision-rationale-input"
                    value={decisionRationale}
                    onChange={(e) => setDecisionRationale(e.target.value)}
                    placeholder="Decision rationale or change request details…"
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid #d5d1c5",
                      background: "#fcfbf7",
                      fontSize: "12.5px",
                    }}
                  />
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      data-testid="approve-review-btn"
                      onClick={() => void handleReviewAction(latestReview.id, "approved")}
                      style={{
                        padding: "7px 14px",
                        borderRadius: "8px",
                        background: "#166534",
                        border: "none",
                        color: "#ffffff",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Approve Review
                    </button>
                    <button
                      type="button"
                      data-testid="reject-review-btn"
                      onClick={() => void handleReviewAction(latestReview.id, "changes-requested")}
                      style={{
                        padding: "7px 14px",
                        borderRadius: "8px",
                        background: "#ffffff",
                        border: "1px solid #fecaca",
                        color: "#b91c1c",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Request Changes
                    </button>
                  </div>
                </div>
              )}

              {reviewDecisions.length > 0 && (
                <div style={{ fontSize: "12px", color: "#475569" }}>
                  <strong>Last Decision:</strong> {reviewDecisions[0]!.decision} by{" "}
                  {reviewDecisions[0]!.reviewerName} — &ldquo;{reviewDecisions[0]!.rationale}&rdquo; (
                  {formatDate(reviewDecisions[0]!.decidedAt)})
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TEAM & SHARE LINKS */}
      {activeTab === "team" && (
        <div data-testid="collab-team-view" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ padding: "14px", borderRadius: "12px", background: "#ffffff", border: "1px solid #e6e3da", display: "flex", flexDirection: "column", gap: "12px" }}>
            <strong style={{ fontSize: "14.5px" }}>Project Members ({members.length})</strong>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {members.map((member) => (
                <div
                  key={member.id}
                  data-testid={`team-member-${member.id}`}
                  style={{
                    padding: "9px 11px",
                    borderRadius: "9px",
                    background: "#fcfbf7",
                    border: "1px solid #e6e3da",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "10px",
                    fontSize: "12.5px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span
                      style={{
                        width: "30px",
                        height: "30px",
                        borderRadius: "999px",
                        background: "#111622",
                        color: "#ffffff",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "11px",
                        fontWeight: 700,
                      }}
                    >
                      {getInitials(member.name)}
                    </span>
                    <div>
                      <div style={{ fontWeight: 600 }}>{member.name}</div>
                      <div style={{ fontSize: "11.5px", color: "#657082" }}>
                        {member.email} · {member.status} · Joined {formatDate(member.joinedAt ?? member.createdAt)}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {permissions.manageMembers && member.role !== "owner" ? (
                      <>
                        <select
                          aria-label={`Role for ${member.name}`}
                          value={member.role}
                          onChange={(e) =>
                            void handleChangeMemberRole(
                              member.id,
                              e.target.value as Exclude<ProjectRole, "owner">,
                            )
                          }
                          style={{
                            padding: "5px 8px",
                            borderRadius: "7px",
                            border: "1px solid #d5d1c5",
                            background: "#ffffff",
                            fontSize: "12px",
                          }}
                        >
                          <option value="editor">editor</option>
                          <option value="reviewer">reviewer</option>
                          <option value="viewer">viewer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(member.id)}
                          style={{
                            padding: "5px 9px",
                            borderRadius: "7px",
                            border: "1px solid #fecaca",
                            background: "#fef2f2",
                            color: "#b91c1c",
                            fontSize: "11.5px",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: "999px",
                          background: "#ffffff",
                          border: "1px solid #d5d1c5",
                          fontSize: "11.5px",
                          fontWeight: 600,
                          textTransform: "capitalize",
                        }}
                      >
                        {member.role}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {permissions.manageMembers && (
              <form
                onSubmit={(e) => void handleInviteMember(e)}
                style={{
                  marginTop: "6px",
                  paddingTop: "12px",
                  borderTop: "1px solid #e6e3da",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                <div style={{ fontSize: "12.5px", fontWeight: 600 }}>Invite Team Member</div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <input
                    type="email"
                    required
                    data-testid="invite-email-input"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    style={{
                      flex: "1 1 200px",
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid #d5d1c5",
                      background: "#fcfbf7",
                      fontSize: "12.5px",
                    }}
                  />
                  <input
                    type="text"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Name (optional)"
                    style={{
                      flex: "1 1 140px",
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid #d5d1c5",
                      background: "#fcfbf7",
                      fontSize: "12.5px",
                    }}
                  />
                  <select
                    aria-label="Invite role"
                    data-testid="invite-role-select"
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as Exclude<ProjectRole, "owner">)
                    }
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid #d5d1c5",
                      background: "#fcfbf7",
                      fontSize: "12.5px",
                    }}
                  >
                    <option value="editor">Editor</option>
                    <option value="reviewer">Reviewer</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    type="submit"
                    data-testid="invite-submit-btn"
                    style={{
                      padding: "7px 14px",
                      borderRadius: "8px",
                      background: "#111622",
                      border: "none",
                      color: "#ffffff",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Invite Member
                  </button>
                </div>

                {latestInviteUrl && (
                  <div
                    data-testid="latest-invite-link-box"
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      background: "#edf5ef",
                      border: "1px solid #c5decb",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "12px",
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      Invite link (single-use): <code>{latestInviteUrl}</code>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(latestInviteUrl)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: "6px",
                        background: "#ffffff",
                        border: "1px solid #c5decb",
                        fontSize: "11.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {copiedUrl === latestInviteUrl ? "Copied" : "Copy"}
                    </button>
                  </div>
                )}

                {invitations.length > 0 && (
                  <div style={{ fontSize: "11.5px", color: "#657082" }}>
                    Pending / recent invites: {invitations.slice(0, 4).map((i) => `${i.email} (${i.status})`).join(" · ")}
                  </div>
                )}
              </form>
            )}
          </div>

          {/* Share Links */}
          <div style={{ padding: "14px", borderRadius: "12px", background: "#ffffff", border: "1px solid #e6e3da", display: "flex", flexDirection: "column", gap: "10px" }}>
            <strong style={{ fontSize: "14.5px" }}>Scoped Share Links</strong>
            {isDemoMode && (
              <div style={{ fontSize: "12px", color: "#657082" }}>
                Sign in on a persisted project to create server-verified shareable links.
              </div>
            )}
            {permissions.manageShareLinks && !isDemoMode && (
              <form
                onSubmit={(e) => void handleCreateShareLink(e)}
                style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}
              >
                <select
                  aria-label="Share link scope"
                  data-testid="share-scope-select"
                  value={shareScope}
                  onChange={(e) => setShareScope(e.target.value as ShareLinkScope)}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid #d5d1c5",
                    background: "#fcfbf7",
                    fontSize: "12.5px",
                  }}
                >
                  <option value="project-view">Project View</option>
                  <option value="review-view">Review View</option>
                  <option value="launch-report">Launch Report</option>
                </select>
                <input
                  type="text"
                  value={shareLabel}
                  onChange={(e) => setShareLabel(e.target.value)}
                  placeholder="Label (optional)"
                  style={{
                    flex: "1 1 160px",
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid #d5d1c5",
                    background: "#fcfbf7",
                    fontSize: "12.5px",
                  }}
                />
                <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "12px" }}>
                  <input
                    type="checkbox"
                    checked={shareIncludeComments}
                    onChange={(e) => setShareIncludeComments(e.target.checked)}
                  />
                  Include comments
                </label>
                <select
                  aria-label="Share link expiration"
                  value={shareHours}
                  onChange={(e) => setShareHours(Number(e.target.value))}
                  style={{
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid #d5d1c5",
                    background: "#fcfbf7",
                    fontSize: "12px",
                  }}
                >
                  <option value={24}>24 hours</option>
                  <option value={72}>3 days</option>
                  <option value={168}>7 days</option>
                </select>
                <button
                  type="submit"
                  data-testid="create-share-link-btn"
                  style={{
                    padding: "7px 14px",
                    borderRadius: "8px",
                    background: "#111622",
                    border: "none",
                    color: "#ffffff",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Create Share Link
                </button>
              </form>
            )}

            {latestShareUrl && (
              <div
                data-testid="latest-share-link-box"
                style={{
                  padding: "8px 10px",
                  borderRadius: "8px",
                  background: "#edf5ef",
                  border: "1px solid #c5decb",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "12px",
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  Share URL: <code>{latestShareUrl}</code>
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(latestShareUrl)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: "6px",
                    background: "#ffffff",
                    border: "1px solid #c5decb",
                    fontSize: "11.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {copiedUrl === latestShareUrl ? "Copied" : "Copy"}
                </button>
              </div>
            )}

            {shareLinks.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {shareLinks.map((sl) => (
                  <div
                    key={sl.id}
                    data-testid={`share-link-row-${sl.id}`}
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      background: "#fcfbf7",
                      border: "1px solid #e6e3da",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "8px",
                      fontSize: "12px",
                    }}
                  >
                    <span>
                      <strong>{sl.scope}</strong> ({sl.tokenPreview}) ·{" "}
                      {sl.revokedAt ? (
                        <span style={{ color: "#b91c1c" }}>Revoked</span>
                      ) : (
                        <span>Expires {formatDate(sl.expiresAt)}</span>
                      )}
                    </span>
                    {!sl.revokedAt && permissions.manageShareLinks && (
                      <button
                        type="button"
                        data-testid={`revoke-share-link-${sl.id}`}
                        onClick={() => void handleRevokeShareLink(sl.id)}
                        style={{
                          padding: "4px 9px",
                          borderRadius: "6px",
                          border: "1px solid #fecaca",
                          background: "#fef2f2",
                          color: "#b91c1c",
                          fontSize: "11.5px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ACTIVITY TIMELINE */}
      {activeTab === "activity" && (
        <div
          data-testid="collab-activity-view"
          style={{
            padding: "14px",
            borderRadius: "12px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          {activity.length === 0 ? (
            <div style={{ fontSize: "13px", color: "#657082" }}>
              No collaboration or audit activity recorded yet.
            </div>
          ) : (
            activity.map((ev) => (
              <div
                key={ev.id}
                style={{
                  padding: "8px 10px",
                  borderRadius: "8px",
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  fontSize: "12.5px",
                }}
              >
                <div>
                  <strong>{ev.actorName}</strong>{" "}
                  <span style={{ color: "#3c4453" }}>{ev.summary}</span>
                </div>
                <span style={{ fontSize: "11px", color: "#657082" }}>
                  {ev.eventType.replace(/_/g, " ")} · {formatDate(ev.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
