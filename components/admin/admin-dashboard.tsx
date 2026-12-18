"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  buildUserActivityCsv,
  type AdminDashboardSnapshot,
  type AdminOverviewResponse,
  type AdminPeriod,
  type AdminUserActivityRow,
} from "@/lib/admin/csv";
import type { AdminAuditSummary } from "@/lib/admin/service";
import { getUserInitials } from "./admin-chart-helpers";
import { InputTypeDonutChart, TimeSeriesAreaChart } from "./admin-charts";
import "./admin-dashboard.css";

const PERIOD_OPTIONS: ReadonlyArray<{ value: AdminPeriod; label: string; hint: string }> = [
  { value: "today", label: "Today", hint: "Audits in last 24 hours" },
  { value: "week", label: "Week", hint: "Audits in last 7 days" },
  { value: "month", label: "Month", hint: "Audits in last 30 days" },
  { value: "all", label: "All", hint: "All recorded real audits" },
];

const STATUS_FILTERS: ReadonlyArray<{ value: "all" | "online" | "offline"; label: string }> = [
  { value: "all", label: "All" },
  { value: "online", label: "Online" },
  { value: "offline", label: "Offline" },
];

function formatAdminTimestamp(iso: string | null): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminDashboard({
  snapshot,
  adminEmail,
  initialAudits = [],
  initialVisitTimestamps = [],
}: {
  snapshot: AdminDashboardSnapshot;
  adminEmail: string;
  initialAudits?: AdminAuditSummary[];
  initialVisitTimestamps?: string[];
}) {
  const router = useRouter();
  const [refreshedData, setRefreshedData] = useState<{
    overview: AdminOverviewResponse;
    userActivity: AdminUserActivityRow[];
    audits: AdminAuditSummary[];
  } | null>(null);
  const [auditPeriod, setAuditPeriod] = useState<AdminPeriod>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const overview = refreshedData?.overview ?? snapshot.overview;
  const userActivity = refreshedData?.userActivity ?? snapshot.userActivity;
  const audits = refreshedData?.audits ?? initialAudits;
  const visitTimestamps = initialVisitTimestamps;

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return userActivity.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.inputsUsed.some((inp) => inp.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, statusFilter, userActivity]);

  const auditTimestamps = useMemo(
    () => audits.map((audit) => audit.createdAt).filter(Boolean),
    [audits],
  );

  const signupTimestamps = useMemo(
    () => userActivity.map((user) => user.createdAt).filter(Boolean),
    [userActivity],
  );

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const [overviewRes, usersRes, auditsRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/audits", { cache: "no-store" }),
      ]);

      if (!overviewRes.ok || !usersRes.ok || !auditsRes.ok) {
        throw new Error("Unable to refresh admin data right now.");
      }

      const [overviewData, usersData, auditsData] = (await Promise.all([
        overviewRes.json(),
        usersRes.json(),
        auditsRes.json(),
      ])) as [
        AdminOverviewResponse,
        { activity?: AdminUserActivityRow[] },
        { audits?: AdminAuditSummary[] },
      ];

      setRefreshedData({
        overview: overviewData,
        userActivity: Array.isArray(usersData.activity) ? usersData.activity : userActivity,
        audits: Array.isArray(auditsData.audits) ? auditsData.audits : audits,
      });
      router.refresh();
    } catch (err) {
      setRefreshError(err instanceof Error ? err.message : "Failed to refresh admin data.");
    } finally {
      setIsRefreshing(false);
    }
  }

  function handleExportCsv() {
    const csv = buildUserActivityCsv(filteredUsers);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gocara-user-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const split = overview.inputTypeSplit;
  const splitSegments = [
    {
      key: "website",
      label: split.websiteUrl.label,
      count: split.websiteUrl.count,
      percentage: split.websiteUrl.percentage,
      color: "#111622",
    },
    {
      key: "figma",
      label: split.figma.label,
      count: split.figma.count,
      percentage: split.figma.percentage,
      color: "#059669",
    },
    {
      key: "image",
      label: split.imageUpload.label,
      count: split.imageUpload.count,
      percentage: split.imageUpload.percentage,
      color: "#B45309",
    },
  ];

  const activePeriodMeta =
    PERIOD_OPTIONS.find((opt) => opt.value === auditPeriod) ?? PERIOD_OPTIONS[3]!;

  return (
    <div className="admin-shell">
      <main data-testid="admin-dashboard-main" className="admin-container">
        {/* Header */}
        <header className="admin-header">
          <div>
            <p className="admin-eyebrow">Gocara Console</p>
            <h1 className="admin-title">Gocara Admin</h1>
            <p className="admin-subtitle">
              Product overview &amp; user activity ·{" "}
              <span className="admin-mono">{adminEmail}</span>
            </p>
          </div>

          <div className="admin-header-actions">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredUsers.length === 0}
              className="admin-btn-secondary"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              className="admin-btn-primary"
            >
              {isRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </header>

        {refreshError && (
          <div role="alert" className="admin-alert">
            {refreshError}
          </div>
        )}

        {/* Block 1 — Equal-Height Top KPI Row */}
        <section aria-label="Key metrics" className="admin-kpi-grid">
          {/* 1. Audits Run */}
          <div className="admin-card admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Audits Run</span>
              <div
                role="group"
                aria-label="Audits Run period"
                className="admin-segmented"
              >
                {PERIOD_OPTIONS.map((opt) => {
                  const active = auditPeriod === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAuditPeriod(opt.value)}
                      aria-pressed={active}
                      className={`admin-segmented-btn ${active ? "is-active" : ""}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <strong data-testid="kpi-audits-run" className="admin-kpi-value">
              {overview.auditsRun[auditPeriod]}
            </strong>
            <p className="admin-kpi-hint">{activePeriodMeta.hint}</p>
          </div>

          {/* 2. Total Visits */}
          <div className="admin-card admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Total Visits</span>
            </div>
            <strong data-testid="kpi-total-visits" className="admin-kpi-value">
              {overview.totalVisits}
            </strong>
            <p className="admin-kpi-hint">30-minute deduplicated sessions</p>
          </div>

          {/* 3. Active Now */}
          <div className="admin-card admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">
                <span aria-hidden="true" className="admin-status-dot is-online" />
                Active Now
              </span>
            </div>
            <strong data-testid="kpi-active-now" className="admin-kpi-value">
              {overview.activeNow}
            </strong>
            <p className="admin-kpi-hint">
              Active within {overview.activeWindowMinutes}-minute window
            </p>
          </div>

          {/* 4. Total Signups */}
          <div className="admin-card admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Total Signups</span>
            </div>
            <strong data-testid="kpi-total-signups" className="admin-kpi-value">
              {overview.totalSignups}
            </strong>
            <p className="admin-kpi-hint">Registered Gocara accounts</p>
          </div>
        </section>

        {/* Block 2 — Primary Analytics Row: Audits Trend + Input Type Split Donut */}
        <section aria-label="Audit analytics" className="admin-analytics-primary">
          <TimeSeriesAreaChart
            title="Audits Over Time"
            subtitle="Completed & tracked audits"
            timestamps={auditTimestamps}
            referenceIso={overview.generatedAt}
            accentColor="#111622"
            unitLabel="audits"
            testId="chart-audits-over-time"
          />

          <InputTypeDonutChart total={split.total} segments={splitSegments} />
        </section>

        {/* Block 3 — Secondary Analytics Row: Visits + Signups Over Time */}
        <section aria-label="Traffic and signup trends" className="admin-analytics-secondary">
          <TimeSeriesAreaChart
            title="Visits Over Time"
            subtitle="Public route traffic"
            timestamps={visitTimestamps}
            referenceIso={overview.generatedAt}
            accentColor="#059669"
            unitLabel="visits"
            testId="chart-visits-over-time"
          />

          <TimeSeriesAreaChart
            title="Signups Over Time"
            subtitle="Account registrations"
            timestamps={signupTimestamps}
            referenceIso={overview.generatedAt}
            accentColor="#0F766E"
            unitLabel="signups"
            testId="chart-signups-over-time"
          />
        </section>

        {/* Block 4 — Recent User Activity & Sessions */}
        <section
          aria-labelledby="user-activity-heading"
          className="admin-card admin-activity-card"
        >
          <div className="admin-card-header">
            <div>
              <h2 id="user-activity-heading" className="admin-card-title">
                Recent User Activity &amp; Sessions
              </h2>
              <p className="admin-card-subtitle">
                {userActivity.length} registered {userActivity.length === 1 ? "account" : "accounts"}
              </p>
            </div>

            <div className="admin-activity-controls">
              <input
                type="search"
                aria-label="Search users"
                placeholder="Search users..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="admin-search-input"
              />

              <div
                role="group"
                aria-label="Filter users by status"
                className="admin-segmented"
              >
                {STATUS_FILTERS.map((opt) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatusFilter(opt.value)}
                      aria-pressed={active}
                      className={`admin-segmented-btn admin-segmented-btn-lg ${active ? "is-active" : ""}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {userActivity.length === 0 ? (
            <div className="admin-empty-users" role="status">
              <svg
                aria-hidden="true"
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#9CA3AF"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <p className="admin-empty-users-title">No registered users yet</p>
              <p className="admin-empty-users-sub">
                User profiles, live status indicators, and audit counts will appear here once accounts register.
              </p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="admin-empty-users" role="status">
              <p className="admin-empty-users-title">No users match your filter</p>
              <p className="admin-empty-users-sub">
                Clear the search box or switch the status filter to view registered accounts.
              </p>
            </div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Status</th>
                    <th>Login Time</th>
                    <th>Logout / Last Active</th>
                    <th>Audits Run</th>
                    <th>Input Used</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((row) => {
                    const isOnline = row.status === "online";
                    const initials = getUserInitials(row.name, row.email);
                    return (
                      <tr key={row.id}>
                        <td>
                          <div className="admin-user-cell">
                            <span
                              aria-hidden="true"
                              className={`admin-avatar ${isOnline ? "is-online" : ""}`}
                            >
                              {initials}
                            </span>
                            <div>
                              <div className="admin-user-name">{row.name}</div>
                              <div className="admin-user-email">{row.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`admin-status-badge ${isOnline ? "is-online" : "is-offline"}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`admin-status-dot ${isOnline ? "is-online" : "is-offline"}`}
                            />
                            {isOnline ? "Online" : "Offline"}
                          </span>
                        </td>
                        <td suppressHydrationWarning style={{ color: "#3C4453", whiteSpace: "nowrap" }}>
                          {formatAdminTimestamp(row.loginTime)}
                        </td>
                        <td
                          suppressHydrationWarning
                          style={{
                            color: isOnline ? "#065F46" : "#3C4453",
                            fontWeight: isOnline ? 500 : 400,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {isOnline ? "Active now" : formatAdminTimestamp(row.lastActiveOrLogoutTime)}
                        </td>
                        <td
                          style={{
                            color: "#111622",
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {row.auditsRun}
                        </td>
                        <td>
                          {row.inputsUsed.length > 0 ? (
                            <div className="admin-input-tags">
                              {row.inputsUsed.map((inp) => (
                                <span key={inp} className="admin-input-tag">
                                  {inp}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span style={{ color: "#9CA3AF" }}>—</span>
                          )}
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
    </div>
  );
}
