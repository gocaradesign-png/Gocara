"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import type {
  AdminAuditSummary,
  AdminDashboardSnapshot,
  AdminOverviewResponse,
  AdminProjectSummary,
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

function getStatusPillStyle(status: string): {
  background: string;
  color: string;
  borderColor: string;
} {
  const normalized = status.toLowerCase();
  if (
    normalized === "complete" ||
    normalized === "completed" ||
    normalized === "approved" ||
    normalized === "in progress"
  ) {
    return {
      background: "#edf5ef",
      color: "#166534",
      borderColor: "#c5decb",
    };
  }
  if (normalized === "failed" || normalized === "error") {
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

export function AdminDashboard({
  snapshot,
  adminEmail,
}: {
  snapshot: AdminDashboardSnapshot;
  adminEmail: string;
}) {
  const [overview, setOverview] = useState<AdminOverviewResponse>(snapshot.overview);
  const [recentUsers, setRecentUsers] = useState<AdminUserSummary[]>(snapshot.recentUsers);
  const [recentProjects, setRecentProjects] = useState<AdminProjectSummary[]>(
    snapshot.recentProjects,
  );
  const [recentAudits, setRecentAudits] = useState<AdminAuditSummary[]>(snapshot.recentAudits);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const [overviewRes, usersRes, projectsRes, auditsRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/projects", { cache: "no-store" }),
        fetch("/api/admin/audits", { cache: "no-store" }),
      ]);

      if (!overviewRes.ok || !usersRes.ok || !projectsRes.ok || !auditsRes.ok) {
        throw new Error("Unable to refresh admin statistics right now.");
      }

      const [overviewData, usersData, projectsData, auditsData] = (await Promise.all([
        overviewRes.json(),
        usersRes.json(),
        projectsRes.json(),
        auditsRes.json(),
      ])) as [
        AdminOverviewResponse,
        { users: AdminUserSummary[] },
        { projects: AdminProjectSummary[] },
        { audits: AdminAuditSummary[] },
      ];

      setOverview(overviewData);
      setRecentUsers(usersData.users.slice(0, 10));
      setRecentProjects(projectsData.projects.slice(0, 10));
      setRecentAudits(auditsData.audits.slice(0, 10));
    } catch (err) {
      setRefreshError(err instanceof Error ? err.message : "Failed to refresh admin data.");
    } finally {
      setIsRefreshing(false);
    }
  }

  const overviewCards = [
    {
      label: "Total Users",
      value: String(overview.totals.users),
      detail: "Accounts in current store",
    },
    {
      label: "Total Projects",
      value: String(overview.totals.projects),
      detail: "Workspaces tracked",
    },
    {
      label: "Total Audits",
      value: String(overview.totals.audits),
      detail: "Recorded audit runs",
    },
    {
      label: "Total Certificates",
      value: String(overview.totals.certificates),
      detail: "Issued verification records",
    },
    {
      label: "Visitor Analytics",
      value: overview.visitorAnalytics.statusLabel,
      detail: overview.visitorAnalytics.description,
      isStatusText: true,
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
              Private operational overview signed in as{" "}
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
            Vercel; totals reflect records on the active server instance.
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

        {/* Overview KPI Cards */}
        <section
          aria-label="Admin overview statistics"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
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
                padding: "18px 20px",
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
                  fontSize: card.isStatusText ? "18px" : "28px",
                  lineHeight: 1.2,
                  fontWeight: 600,
                  color: card.isStatusText ? "#657082" : "#111622",
                  fontVariantNumeric: "tabular-nums",
                  paddingTop: card.isStatusText ? "6px" : "0",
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

        {/* Recent Users */}
        <section
          aria-labelledby="admin-recent-users"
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
              id="admin-recent-users"
              style={{ margin: 0, fontSize: "17px", fontWeight: 600, color: "#111622" }}
            >
              Recent Users
            </h2>
            <span
              style={{
                fontSize: "12.5px",
                color: "#657082",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              Showing {recentUsers.length} of {overview.totals.users}
            </span>
          </div>

          {recentUsers.length === 0 ? (
            <p style={{ margin: 0, fontSize: "14px", color: "#657082" }}>No users recorded yet.</p>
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
                    <th style={{ padding: "8px 0 8px 12px", fontWeight: 600 }}>Created</th>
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

        {/* Recent Projects */}
        <section
          aria-labelledby="admin-recent-projects"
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
              id="admin-recent-projects"
              style={{ margin: 0, fontSize: "17px", fontWeight: 600, color: "#111622" }}
            >
              Recent Projects
            </h2>
            <span
              style={{
                fontSize: "12.5px",
                color: "#657082",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              Showing {recentProjects.length} of {overview.totals.projects}
            </span>
          </div>

          {recentProjects.length === 0 ? (
            <p style={{ margin: 0, fontSize: "14px", color: "#657082" }}>No projects recorded yet.</p>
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
                    <th style={{ padding: "8px 12px 8px 0", fontWeight: 600 }}>Project</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>Type</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>Status</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>Owner</th>
                    <th style={{ padding: "8px 0 8px 12px", fontWeight: 600 }}>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {recentProjects.map((proj) => {
                    const pill = getStatusPillStyle(proj.status);
                    return (
                      <tr key={proj.id} style={{ borderBottom: "1px solid #f0ede3" }}>
                        <td style={{ padding: "10px 12px 10px 0", color: "#111622", fontWeight: 500 }}>
                          {proj.name}
                          <div
                            style={{
                              fontSize: "12px",
                              color: "#657082",
                              fontFamily: "var(--font-mono, monospace)",
                            }}
                          >
                            {proj.id}
                          </div>
                        </td>
                        <td style={{ padding: "10px 12px", color: "#3c4453" }}>{proj.type}</td>
                        <td style={{ padding: "10px 12px" }}>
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
                            {proj.status}
                          </span>
                        </td>
                        <td style={{ padding: "10px 12px", color: "#3c4453" }}>
                          {proj.ownerEmail || proj.ownerName || proj.ownerId || "Unassigned"}
                        </td>
                        <td style={{ padding: "10px 0 10px 12px", color: "#657082", whiteSpace: "nowrap" }}>
                          {formatAdminDate(proj.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Audits */}
        <section
          aria-labelledby="admin-recent-audits"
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
              id="admin-recent-audits"
              style={{ margin: 0, fontSize: "17px", fontWeight: 600, color: "#111622" }}
            >
              Recent Audits
            </h2>
            <span
              style={{
                fontSize: "12.5px",
                color: "#657082",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              Showing {recentAudits.length} of {overview.totals.audits}
            </span>
          </div>

          {recentAudits.length === 0 ? (
            <p style={{ margin: 0, fontSize: "14px", color: "#657082" }}>No audits recorded yet.</p>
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
                    <th style={{ padding: "8px 12px 8px 0", fontWeight: 600 }}>Project</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>Status</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>Overall</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>UI / UX</th>
                    <th style={{ padding: "8px 12px", fontWeight: 600 }}>Issues</th>
                    <th style={{ padding: "8px 0 8px 12px", fontWeight: 600 }}>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {recentAudits.map((audit) => {
                    const pill = getStatusPillStyle(audit.status);
                    return (
                      <tr key={audit.id} style={{ borderBottom: "1px solid #f0ede3" }}>
                        <td style={{ padding: "10px 12px 10px 0", color: "#111622", fontWeight: 500 }}>
                          {audit.projectName || audit.projectId}
                          <div
                            style={{
                              fontSize: "12px",
                              color: "#657082",
                              fontFamily: "var(--font-mono, monospace)",
                            }}
                          >
                            {audit.id}
                          </div>
                        </td>
                        <td style={{ padding: "10px 12px" }}>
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
                            {audit.status}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "10px 12px",
                            color: "#111622",
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {audit.scoreOverall !== null ? `${audit.scoreOverall}/100` : "—"}
                        </td>
                        <td
                          style={{
                            padding: "10px 12px",
                            color: "#3c4453",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {audit.uiScore !== null && audit.uxScore !== null
                            ? `${audit.uiScore} / ${audit.uxScore}`
                            : "—"}
                        </td>
                        <td
                          style={{
                            padding: "10px 12px",
                            color: "#3c4453",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {audit.issueCount}
                        </td>
                        <td style={{ padding: "10px 0 10px 12px", color: "#657082", whiteSpace: "nowrap" }}>
                          {formatAdminDate(audit.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
}
