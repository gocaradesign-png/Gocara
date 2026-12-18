"use client";

import { useMemo, useState } from "react";
import {
  buildUserActivityCsv,
  type AdminDashboardSnapshot,
  type AdminOverviewResponse,
  type AdminPeriod,
  type AdminUserActivityRow,
} from "@/lib/admin/csv";

const PERIOD_OPTIONS: ReadonlyArray<{ value: AdminPeriod; label: string }> = [
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "all", label: "All" },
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
}: {
  snapshot: AdminDashboardSnapshot;
  adminEmail: string;
}) {
  const [overview, setOverview] = useState<AdminOverviewResponse>(snapshot.overview);
  const [userActivity, setUserActivity] = useState<AdminUserActivityRow[]>(snapshot.userActivity);
  const [auditPeriod, setAuditPeriod] = useState<AdminPeriod>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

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

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const [overviewRes, usersRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
      ]);

      if (!overviewRes.ok || !usersRes.ok) {
        throw new Error("Unable to refresh admin data right now.");
      }

      const [overviewData, usersData] = (await Promise.all([
        overviewRes.json(),
        usersRes.json(),
      ])) as [
        AdminOverviewResponse,
        { activity?: AdminUserActivityRow[] },
      ];

      setOverview(overviewData);
      if (Array.isArray(usersData.activity)) {
        setUserActivity(usersData.activity);
      }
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
    { key: "website", label: split.websiteUrl.label, count: split.websiteUrl.count, pct: split.websiteUrl.percentage, color: "#111827" },
    { key: "figma", label: split.figma.label, count: split.figma.count, pct: split.figma.percentage, color: "#4B5563" },
    { key: "image", label: split.imageUpload.label, count: split.imageUpload.count, pct: split.imageUpload.percentage, color: "#9CA3AF" },
  ];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#FFFFFF",
        color: "#111827",
        fontFamily: "var(--font-sans, Inter, system-ui, -apple-system, sans-serif)",
      }}
    >
      <main
        data-testid="admin-dashboard-main"
        style={{
          maxWidth: "1180px",
          margin: "0 auto",
          padding: "32px 24px 48px",
        }}
      >
        {/* Header */}
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "16px",
            flexWrap: "wrap",
            paddingBottom: "24px",
            borderBottom: "1px solid #E5E7EB",
            marginBottom: "24px",
          }}
        >
          <div>
            <h1
              style={{
                margin: "0 0 4px",
                fontSize: "24px",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: "#111827",
              }}
            >
              Gocara Admin
            </h1>
            <p style={{ margin: 0, fontSize: "13.5px", color: "#6B7280" }}>
              Product overview &amp; user activity ·{" "}
              <span style={{ fontFamily: "var(--font-mono, monospace)", color: "#111827" }}>
                {adminEmail}
              </span>
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredUsers.length === 0}
              style={{
                padding: "8px 14px",
                borderRadius: "8px",
                border: "1px solid #E5E7EB",
                background: "#FFFFFF",
                color: filteredUsers.length === 0 ? "#9CA3AF" : "#111827",
                fontSize: "13px",
                fontWeight: 500,
                cursor: filteredUsers.length === 0 ? "not-allowed" : "pointer",
              }}
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              style={{
                padding: "8px 14px",
                borderRadius: "8px",
                border: "1px solid #111827",
                background: "#111827",
                color: "#FFFFFF",
                fontSize: "13px",
                fontWeight: 500,
                cursor: isRefreshing ? "wait" : "pointer",
              }}
            >
              {isRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </header>

        {refreshError && (
          <div
            role="alert"
            style={{
              marginBottom: "20px",
              padding: "12px 14px",
              borderRadius: "8px",
              border: "1px solid #FECACA",
              background: "#FEF2F2",
              color: "#991B1B",
              fontSize: "13px",
            }}
          >
            {refreshError}
          </div>
        )}

        {/* Block 1 — Top KPI Row */}
        <section
          aria-label="Key metrics"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "16px",
            marginBottom: "24px",
          }}
        >
          {/* 1. Audits Run */}
          <div
            style={{
              border: "1px solid #E5E7EB",
              borderRadius: "10px",
              padding: "18px 20px",
              background: "#FFFFFF",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12.5px", fontWeight: 500, color: "#6B7280" }}>
                Audits Run
              </span>
              <div
                role="group"
                aria-label="Audits Run period"
                style={{
                  display: "inline-flex",
                  border: "1px solid #E5E7EB",
                  borderRadius: "6px",
                  overflow: "hidden",
                }}
              >
                {PERIOD_OPTIONS.map((opt) => {
                  const active = auditPeriod === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAuditPeriod(opt.value)}
                      aria-pressed={active}
                      style={{
                        padding: "3px 7px",
                        border: "none",
                        borderRight: opt.value !== "all" ? "1px solid #E5E7EB" : "none",
                        background: active ? "#111827" : "#FFFFFF",
                        color: active ? "#FFFFFF" : "#6B7280",
                        fontSize: "11px",
                        fontWeight: 500,
                        cursor: "pointer",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <strong
              data-testid="kpi-audits-run"
              style={{
                fontSize: "30px",
                fontWeight: 600,
                lineHeight: 1.1,
                color: "#111827",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {overview.auditsRun[auditPeriod]}
            </strong>
          </div>

          {/* 2. Total Visits */}
          <div
            style={{
              border: "1px solid #E5E7EB",
              borderRadius: "10px",
              padding: "18px 20px",
              background: "#FFFFFF",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <span style={{ fontSize: "12.5px", fontWeight: 500, color: "#6B7280" }}>
              Total Visits
            </span>
            <strong
              data-testid="kpi-total-visits"
              style={{
                fontSize: "30px",
                fontWeight: 600,
                lineHeight: 1.1,
                color: "#111827",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {overview.totalVisits}
            </strong>
          </div>

          {/* 3. Active Now */}
          <div
            style={{
              border: "1px solid #E5E7EB",
              borderRadius: "10px",
              padding: "18px 20px",
              background: "#FFFFFF",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "12.5px",
                fontWeight: 500,
                color: "#6B7280",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  background: "#10B981",
                  display: "inline-block",
                }}
              />
              Active Now
            </span>
            <strong
              data-testid="kpi-active-now"
              style={{
                fontSize: "30px",
                fontWeight: 600,
                lineHeight: 1.1,
                color: "#111827",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {overview.activeNow}
            </strong>
          </div>

          {/* 4. Total Signups */}
          <div
            style={{
              border: "1px solid #E5E7EB",
              borderRadius: "10px",
              padding: "18px 20px",
              background: "#FFFFFF",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <span style={{ fontSize: "12.5px", fontWeight: 500, color: "#6B7280" }}>
              Total Signups
            </span>
            <strong
              data-testid="kpi-total-signups"
              style={{
                fontSize: "30px",
                fontWeight: 600,
                lineHeight: 1.1,
                color: "#111827",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {overview.totalSignups}
            </strong>
          </div>
        </section>

        {/* Block 2 — Input Type Split */}
        <section
          aria-labelledby="input-type-split-heading"
          style={{
            border: "1px solid #E5E7EB",
            borderRadius: "10px",
            padding: "18px 20px",
            background: "#FFFFFF",
            marginBottom: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: "12px",
              marginBottom: "12px",
              flexWrap: "wrap",
            }}
          >
            <h2
              id="input-type-split-heading"
              style={{ margin: 0, fontSize: "14px", fontWeight: 600, color: "#111827" }}
            >
              Input Type Split
            </h2>
            <span
              style={{
                fontSize: "12px",
                color: "#6B7280",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {split.total} total inputs
            </span>
          </div>

          {split.total === 0 ? (
            <p style={{ margin: 0, fontSize: "13.5px", color: "#6B7280" }}>No input activity yet</p>
          ) : (
            <>
              <div
                aria-label="Input distribution bar"
                style={{
                  display: "flex",
                  width: "100%",
                  height: "10px",
                  borderRadius: "999px",
                  overflow: "hidden",
                  background: "#F3F4F6",
                  marginBottom: "12px",
                }}
              >
                {splitSegments.map((seg) =>
                  seg.count > 0 ? (
                    <div
                      key={seg.key}
                      title={`${seg.label}: ${seg.pct}% (${seg.count})`}
                      style={{
                        width: `${(seg.count / split.total) * 100}%`,
                        background: seg.color,
                      }}
                    />
                  ) : null,
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "18px",
                  fontSize: "13px",
                  color: "#111827",
                }}
              >
                {splitSegments.map((seg) => (
                  <div
                    key={seg.key}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: "9px",
                        height: "9px",
                        borderRadius: "2px",
                        background: seg.color,
                        display: "inline-block",
                      }}
                    />
                    <span style={{ fontWeight: 500 }}>{seg.label}</span>
                    <span style={{ color: "#6B7280" }}>
                      {seg.pct}% ({seg.count})
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Block 3 — Recent User Activity & Sessions */}
        <section
          aria-labelledby="user-activity-heading"
          style={{
            border: "1px solid #E5E7EB",
            borderRadius: "10px",
            padding: "20px",
            background: "#FFFFFF",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
              marginBottom: "16px",
            }}
          >
            <h2
              id="user-activity-heading"
              style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "#111827" }}
            >
              Recent User Activity &amp; Sessions
            </h2>

            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <input
                type="search"
                aria-label="Search users"
                placeholder="Search users..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  padding: "7px 11px",
                  borderRadius: "8px",
                  border: "1px solid #E5E7EB",
                  background: "#FFFFFF",
                  color: "#111827",
                  fontSize: "13px",
                  minWidth: "200px",
                }}
              />

              <div
                role="group"
                aria-label="Filter users by status"
                style={{
                  display: "inline-flex",
                  border: "1px solid #E5E7EB",
                  borderRadius: "8px",
                  overflow: "hidden",
                }}
              >
                {STATUS_FILTERS.map((opt, idx) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatusFilter(opt.value)}
                      aria-pressed={active}
                      style={{
                        padding: "7px 11px",
                        border: "none",
                        borderRight: idx < STATUS_FILTERS.length - 1 ? "1px solid #E5E7EB" : "none",
                        background: active ? "#111827" : "#FFFFFF",
                        color: active ? "#FFFFFF" : "#6B7280",
                        fontSize: "12.5px",
                        fontWeight: 500,
                        cursor: "pointer",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {userActivity.length === 0 ? (
            <p style={{ margin: 0, fontSize: "13.5px", color: "#6B7280" }}>
              No registered users yet
            </p>
          ) : filteredUsers.length === 0 ? (
            <p style={{ margin: 0, fontSize: "13.5px", color: "#6B7280" }}>
              No users match your filter
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "13px",
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr style={{ borderBottom: "1px solid #E5E7EB", color: "#6B7280", fontSize: "12px" }}>
                    <th style={{ padding: "8px 12px 10px 0", fontWeight: 500 }}>User</th>
                    <th style={{ padding: "8px 12px 10px", fontWeight: 500 }}>Status</th>
                    <th style={{ padding: "8px 12px 10px", fontWeight: 500 }}>Login Time</th>
                    <th style={{ padding: "8px 12px 10px", fontWeight: 500 }}>Logout / Last Active</th>
                    <th style={{ padding: "8px 12px 10px", fontWeight: 500 }}>Audits Run</th>
                    <th style={{ padding: "8px 0 10px 12px", fontWeight: 500 }}>Input Used</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((row) => {
                    const isOnline = row.status === "online";
                    return (
                      <tr key={row.id} style={{ borderBottom: "1px solid #F3F4F6" }}>
                        <td style={{ padding: "12px 12px 12px 0" }}>
                          <div style={{ fontWeight: 500, color: "#111827" }}>{row.name}</div>
                          <div
                            style={{
                              fontSize: "12px",
                              color: "#6B7280",
                              fontFamily: "var(--font-mono, monospace)",
                            }}
                          >
                            {row.email}
                          </div>
                        </td>
                        <td style={{ padding: "12px", whiteSpace: "nowrap" }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                              color: isOnline ? "#111827" : "#6B7280",
                              fontWeight: 500,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                width: "8px",
                                height: "8px",
                                borderRadius: "50%",
                                background: isOnline ? "#10B981" : "#9CA3AF",
                                display: "inline-block",
                              }}
                            />
                            {isOnline ? "Online" : "Offline"}
                          </span>
                        </td>
                        <td style={{ padding: "12px", color: "#374151", whiteSpace: "nowrap" }}>
                          {formatAdminTimestamp(row.loginTime)}
                        </td>
                        <td
                          style={{
                            padding: "12px",
                            color: isOnline ? "#059669" : "#374151",
                            fontWeight: isOnline ? 500 : 400,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {isOnline ? "Active now" : formatAdminTimestamp(row.lastActiveOrLogoutTime)}
                        </td>
                        <td
                          style={{
                            padding: "12px",
                            color: "#111827",
                            fontWeight: 500,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {row.auditsRun}
                        </td>
                        <td style={{ padding: "12px 0 12px 12px", color: "#374151" }}>
                          {row.inputsUsed.length > 0 ? row.inputsUsed.join(", ") : "—"}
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
