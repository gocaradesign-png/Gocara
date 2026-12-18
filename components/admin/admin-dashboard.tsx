"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import type {
  AdminActivityItem,
  AdminDashboardSnapshot,
  AdminFeedbackSummary,
  AdminOverviewResponse,
  AdminUserSummary,
} from "@/lib/admin/service";

function formatAdminDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFeedbackTypeLabel(type: AdminFeedbackSummary["type"]): string {
  switch (type) {
    case "bug":
      return "Bug Report";
    case "ux-problem":
      return "UX Problem";
    case "feature-request":
      return "Suggestion";
    default:
      return "General";
  }
}

function formatStatusLabel(status: string): string {
  if (status === "recorded-locally") return "Recorded";
  if (status === "registered") return "Registered";
  return status;
}

function getKindPillStyle(kindOrType: string): {
  background: string;
  color: string;
  borderColor: string;
} {
  if (kindOrType === "suggestion" || kindOrType === "feature-request") {
    return {
      background: "#edf5ef",
      color: "#166534",
      borderColor: "#c5decb",
    };
  }
  if (kindOrType === "bug") {
    return {
      background: "#fef2f2",
      color: "#991b1b",
      borderColor: "#fecaca",
    };
  }
  return {
    background: "#f7f5ed",
    color: "#3c4453",
    borderColor: "#e6e3da",
  };
}

function SubmissionSection({
  id,
  title,
  items,
  totalCount,
  emptyLabel,
}: {
  id: string;
  title: string;
  items: AdminFeedbackSummary[];
  totalCount: number;
  emptyLabel: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className="luxury-card"
      style={{
        background: "#ffffff",
        border: "1px solid #e6e3da",
        borderRadius: "14px",
        padding: "20px 24px",
        marginBottom: "20px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: "14px",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <h2
          id={id}
          style={{ margin: 0, fontSize: "17px", fontWeight: 600, color: "#111622" }}
        >
          {title}
        </h2>
        <span
          style={{
            fontSize: "12.5px",
            color: "#657082",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          Showing {items.length} of {totalCount}
        </span>
      </div>

      {items.length === 0 ? (
        <p style={{ margin: 0, fontSize: "14px", color: "#657082" }}>{emptyLabel}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "13.5px",
              textAlign: "left",
            }}
          >
            <thead>
              <tr style={{ borderBottom: "1px solid #e6e3da", color: "#657082", fontSize: "12px" }}>
                <th style={{ padding: "8px 12px 8px 0", fontWeight: 600 }}>User</th>
                <th style={{ padding: "8px 12px", fontWeight: 600 }}>Message</th>
                <th style={{ padding: "8px 12px", fontWeight: 600 }}>Type</th>
                <th style={{ padding: "8px 12px", fontWeight: 600 }}>Status</th>
                <th style={{ padding: "8px 0 8px 12px", fontWeight: 600 }}>Date</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const pill = getKindPillStyle(item.type);
                return (
                  <tr key={item.id} style={{ borderBottom: "1px solid #f0ede3", verticalAlign: "top" }}>
                    <td style={{ padding: "12px 12px 12px 0", minWidth: "170px" }}>
                      <div style={{ color: "#111622", fontWeight: 500 }}>
                        {item.userName || "Gocara User"}
                      </div>
                      <div
                        style={{
                          fontSize: "12px",
                          color: "#657082",
                          fontFamily: "var(--font-mono, monospace)",
                        }}
                      >
                        {item.userEmail || item.userId || "Email unavailable"}
                      </div>
                    </td>
                    <td
                      style={{
                        padding: "12px",
                        color: "#111622",
                        lineHeight: 1.5,
                        minWidth: "260px",
                      }}
                    >
                      {item.message}
                      {(item.category || item.rating !== null) && (
                        <div style={{ marginTop: "4px", fontSize: "12px", color: "#657082" }}>
                          {item.category ? `Area: ${item.category}` : ""}
                          {item.category && item.rating !== null ? " · " : ""}
                          {item.rating !== null ? `Rating: ${item.rating}/5` : ""}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "12px", whiteSpace: "nowrap" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "2px 8px",
                          borderRadius: "6px",
                          border: `1px solid ${pill.borderColor}`,
                          background: pill.background,
                          color: pill.color,
                          fontSize: "12px",
                          fontWeight: 500,
                        }}
                      >
                        {formatFeedbackTypeLabel(item.type)}
                      </span>
                    </td>
                    <td style={{ padding: "12px", color: "#3c4453", whiteSpace: "nowrap" }}>
                      {formatStatusLabel(item.status)}
                    </td>
                    <td
                      style={{
                        padding: "12px 0 12px 12px",
                        color: "#657082",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {formatAdminDate(item.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AdminDashboard({
  snapshot,
  adminEmail,
}: {
  snapshot: AdminDashboardSnapshot;
  adminEmail: string;
}) {
  const [overview, setOverview] = useState<AdminOverviewResponse>(snapshot.overview);
  const [recentUsers, setRecentUsers] = useState<AdminUserSummary[]>(snapshot.recentUsers);
  const [recentFeedback, setRecentFeedback] = useState<AdminFeedbackSummary[]>(
    snapshot.recentFeedback,
  );
  const [recentSuggestions, setRecentSuggestions] = useState<AdminFeedbackSummary[]>(
    snapshot.recentSuggestions,
  );
  const [recentActivity, setRecentActivity] = useState<AdminActivityItem[]>(
    snapshot.recentActivity,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const [overviewRes, usersRes, feedbackRes, suggestionsRes, activityRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/feedback", { cache: "no-store" }),
        fetch("/api/admin/suggestions", { cache: "no-store" }),
        fetch("/api/admin/activity", { cache: "no-store" }),
      ]);

      if (
        !overviewRes.ok ||
        !usersRes.ok ||
        !feedbackRes.ok ||
        !suggestionsRes.ok ||
        !activityRes.ok
      ) {
        throw new Error("Unable to refresh admin statistics right now.");
      }

      const [overviewData, usersData, feedbackData, suggestionsData, activityData] =
        (await Promise.all([
          overviewRes.json(),
          usersRes.json(),
          feedbackRes.json(),
          suggestionsRes.json(),
          activityRes.json(),
        ])) as [
          AdminOverviewResponse,
          { users: AdminUserSummary[] },
          { feedback: AdminFeedbackSummary[] },
          { suggestions: AdminFeedbackSummary[] },
          { activity: AdminActivityItem[] },
        ];

      setOverview(overviewData);
      setRecentUsers(usersData.users.slice(0, 10));
      setRecentFeedback(feedbackData.feedback.slice(0, 10));
      setRecentSuggestions(suggestionsData.suggestions.slice(0, 10));
      setRecentActivity(activityData.activity.slice(0, 15));
    } catch (err) {
      setRefreshError(err instanceof Error ? err.message : "Failed to refresh admin data.");
    } finally {
      setIsRefreshing(false);
    }
  }

  const overviewCards = [
    {
      label: "Total Users",
      value: overview.totals.totalUsers,
      detail: "All registered Gocara accounts",
    },
    {
      label: "New Users",
      value: overview.totals.newUsersLast30Days,
      detail: "Registered in the last 30 days",
    },
    {
      label: "Feedback",
      value: overview.totals.feedback,
      detail: "Bug reports, UX notes & general feedback",
    },
    {
      label: "Suggestions",
      value: overview.totals.suggestions,
      detail: "Feature requests submitted by users",
    },
  ];

  return (
    <AppShell currentPage="Admin" requireAuth>
      <main className="workspace-content" data-testid="admin-dashboard-main">
        <header className="page-header" style={{ gap: "16px", flexWrap: "wrap" }}>
          <div>
            <p className="eyebrow">Owner Console</p>
            <h1>Admin Dashboard</h1>
            <p className="page-description">
              User growth, product feedback, suggestions, and recent activity · Signed in as{" "}
              <span
                style={{
                  fontFamily: "var(--font-mono, monospace)",
                  color: "#111622",
                  fontSize: "13.5px",
                }}
              >
                {adminEmail}
              </span>
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
            >
              {isRefreshing ? "Refreshing…" : "Refresh"}
            </button>
            <Link href="/home" className="button button-primary">
              Back to workspace
            </Link>
          </div>
        </header>

        {overview.persistenceMode === "vercel-tmp" && (
          <div
            role="note"
            style={{
              background: "#f7f5ed",
              border: "1px solid #e6e3da",
              borderRadius: "12px",
              padding: "12px 16px",
              marginBottom: "20px",
              fontSize: "13px",
              color: "#3c4453",
              lineHeight: 1.5,
            }}
          >
            Runtime persistence is currently scoped to isolated per-instance{" "}
            <code style={{ fontFamily: "var(--font-mono, monospace)" }}>/tmp</code> storage on
            Vercel; counts and submissions reflect records saved on the active server instance.
          </div>
        )}

        {refreshError && (
          <div
            role="alert"
            style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: "12px",
              padding: "12px 16px",
              marginBottom: "20px",
              fontSize: "13.5px",
              color: "#991b1b",
            }}
          >
            {refreshError}
          </div>
        )}

        {/* Owner KPI Cards */}
        <section
          aria-label="Admin overview statistics"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "16px",
            marginBottom: "28px",
          }}
        >
          {overviewCards.map((card) => (
            <div
              key={card.label}
              className="luxury-card"
              style={{
                background: "#ffffff",
                border: "1px solid #e6e3da",
                borderRadius: "14px",
                padding: "20px 22px",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  color: "#657082",
                }}
              >
                {card.label}
              </span>
              <strong
                style={{
                  fontSize: "32px",
                  lineHeight: 1.15,
                  fontWeight: 600,
                  color: "#111622",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {card.value}
              </strong>
              <small style={{ fontSize: "12.5px", color: "#657082", lineHeight: 1.4 }}>
                {card.detail}
              </small>
            </div>
          ))}
        </section>

        {/* Recent Activity */}
        <section
          aria-labelledby="admin-recent-activity"
          className="luxury-card"
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "14px",
            padding: "20px 24px",
            marginBottom: "20px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              marginBottom: "14px",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <h2
              id="admin-recent-activity"
              style={{ margin: 0, fontSize: "17px", fontWeight: 600, color: "#111622" }}
            >
              Recent Activity
            </h2>
            <span
              style={{
                fontSize: "12.5px",
                color: "#657082",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              Latest {recentActivity.length} events
            </span>
          </div>

          {recentActivity.length === 0 ? (
            <p style={{ margin: 0, fontSize: "14px", color: "#657082" }}>No recent activity</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {recentActivity.map((event) => {
                const pill = getKindPillStyle(event.kind);
                return (
                  <div
                    key={event.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "14px",
                      padding: "12px 14px",
                      borderRadius: "10px",
                      background: "#fcfbf7",
                      border: "1px solid #f0ede3",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: "1 1 320px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "2px 8px",
                            borderRadius: "6px",
                            border: `1px solid ${pill.borderColor}`,
                            background: pill.background,
                            color: pill.color,
                            fontSize: "11.5px",
                            fontWeight: 600,
                            textTransform: "capitalize",
                          }}
                        >
                          {event.kind}
                        </span>
                        <strong style={{ fontSize: "13.5px", fontWeight: 600, color: "#111622" }}>
                          {event.title}
                        </strong>
                        {(event.actorEmail || event.actorName) && (
                          <span style={{ fontSize: "12.5px", color: "#657082" }}>
                            · {event.actorName ? `${event.actorName} ` : ""}
                            {event.actorEmail ? `(${event.actorEmail})` : ""}
                          </span>
                        )}
                      </div>
                      <p style={{ margin: 0, fontSize: "13.5px", color: "#3c4453", lineHeight: 1.45 }}>
                        {event.detail}
                      </p>
                    </div>
                    <div style={{ textAlign: "right", fontSize: "12px", color: "#657082", whiteSpace: "nowrap" }}>
                      <div>{formatAdminDate(event.createdAt)}</div>
                      <div>{formatStatusLabel(event.status)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Feedback */}
        <SubmissionSection
          id="admin-recent-feedback"
          title="Recent Feedback"
          items={recentFeedback}
          totalCount={overview.totals.feedback}
          emptyLabel="No feedback yet"
        />

        {/* Recent Suggestions */}
        <SubmissionSection
          id="admin-recent-suggestions"
          title="Recent Suggestions"
          items={recentSuggestions}
          totalCount={overview.totals.suggestions}
          emptyLabel="No suggestions yet"
        />

        {/* Registered Users */}
        <section
          aria-labelledby="admin-recent-users"
          className="luxury-card"
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "14px",
            padding: "20px 24px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              marginBottom: "14px",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <h2
              id="admin-recent-users"
              style={{ margin: 0, fontSize: "17px", fontWeight: 600, color: "#111622" }}
            >
              Registered Users
            </h2>
            <span
              style={{
                fontSize: "12.5px",
                color: "#657082",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              Showing {recentUsers.length} of {overview.totals.totalUsers}
            </span>
          </div>

          {recentUsers.length === 0 ? (
            <p style={{ margin: 0, fontSize: "14px", color: "#657082" }}>No users registered yet.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "13.5px",
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr style={{ borderBottom: "1px solid #e6e3da", color: "#657082", fontSize: "12px" }}>
                    <th style={{ padding: "8px 12px 8px 0", fontWeight: 600 }}>Name</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>Email</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>User ID</th>
                    <th style={{ padding: "8px 0 8px 12px", fontWeight: 600 }}>Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {recentUsers.map((u) => (
                    <tr key={u.id} style={{ borderBottom: "1px solid #f0ede3" }}>
                      <td style={{ padding: "10px 12px 10px 0", color: "#111622", fontWeight: 500 }}>
                        {u.name}
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          color: "#3c4453",
                          fontFamily: "var(--font-mono, monospace)",
                          fontSize: "12.5px",
                        }}
                      >
                        {u.email}
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          color: "#657082",
                          fontFamily: "var(--font-mono, monospace)",
                          fontSize: "12px",
                        }}
                      >
                        {u.id}
                      </td>
                      <td style={{ padding: "10px 0 10px 12px", color: "#657082", whiteSpace: "nowrap" }}>
                        {formatAdminDate(u.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
}
