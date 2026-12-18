import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { getAdminAudits, getAdminDashboardSnapshot } from "@/lib/admin/service";
import { UnauthorizedError, requireAdmin } from "@/lib/auth/server";
import type { UserSession } from "@/lib/auth/types";
import { getDatabase } from "@/lib/db";

export const instant = false;

export const metadata: Metadata = {
  title: "Gocara Admin",
  description: "Product overview and user activity console for Gocara.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminPage() {
  let session: UserSession;
  try {
    session = await requireAdmin();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?redirect=%2Fadmin");
    }

    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#FCFBF7",
          color: "#111622",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <div
          style={{
            maxWidth: "420px",
            width: "100%",
            border: "1px solid #E6E3DA",
            borderRadius: "12px",
            padding: "28px",
            background: "#FFFFFF",
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: "20px", fontWeight: 600, color: "#111827" }}>
            Admin access denied
          </h1>
          <p style={{ margin: "0 0 20px", fontSize: "14px", color: "#6B7280", lineHeight: 1.5 }}>
            This private console is restricted to the verified Gocara owner account.
          </p>
          <Link
            href="/home"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "9px 16px",
              borderRadius: "8px",
              background: "#111827",
              color: "#FFFFFF",
              fontSize: "13.5px",
              fontWeight: 500,
              textDecoration: "none",
            }}
          >
            Back to workspace
          </Link>
        </div>
      </div>
    );
  }

  const db = getDatabase();
  const [snapshot, auditsResult, visitsRaw] = await Promise.all([
    getAdminDashboardSnapshot(db),
    getAdminAudits(db),
    db.init().then(() => db.appVisits.list()),
  ]);
  const visitTimestamps = visitsRaw.map((visit) => visit.startedAt || visit.lastSeenAt);

  return (
    <AdminDashboard
      snapshot={snapshot}
      adminEmail={session.user.email}
      initialAudits={auditsResult.audits}
      initialVisitTimestamps={visitTimestamps}
    />
  );
}
