export type AdminPeriod = "today" | "week" | "month" | "all";
export type AdminInputLabel = "Website URL" | "Figma" | "Image Upload";

export interface AdminInputSplitBucket {
  label: AdminInputLabel;
  count: number;
  percentage: number;
}

export interface AdminInputTypeSplit {
  total: number;
  websiteUrl: AdminInputSplitBucket;
  figma: AdminInputSplitBucket;
  imageUpload: AdminInputSplitBucket;
}

export interface AdminUserActivityRow {
  id: string;
  name: string;
  email: string;
  status: "online" | "offline";
  loginTime: string | null;
  lastActiveOrLogoutTime: string | null;
  auditsRun: number;
  inputsUsed: AdminInputLabel[];
  createdAt: string;
}

export interface AdminOverviewResponse {
  auditsRun: Record<AdminPeriod, number>;
  totalVisits: number;
  activeNow: number;
  totalSignups: number;
  inputTypeSplit: AdminInputTypeSplit;
  activeWindowMinutes: number;
  persistenceMode: "memory" | "postgres" | "vercel-tmp" | "local-json";
  generatedAt: string;
}

export interface AdminDashboardSnapshot {
  overview: AdminOverviewResponse;
  userActivity: AdminUserActivityRow[];
}

function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildUserActivityCsv(rows: AdminUserActivityRow[]): string {
  const headers = [
    "User Name",
    "User Email",
    "Status",
    "Login Time",
    "Logout / Last Active",
    "Audits Run",
    "Input Used",
  ];
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.name,
        row.email,
        row.status === "online" ? "Online" : "Offline",
        row.loginTime ?? "",
        row.status === "online" ? "Active now" : (row.lastActiveOrLogoutTime ?? ""),
        String(row.auditsRun),
        row.inputsUsed.length > 0 ? row.inputsUsed.join("; ") : "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
