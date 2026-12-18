import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ApplicationState } from "@/components/application-state";
import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { getAdminDashboardSnapshot } from "@/lib/admin/service";
import { UnauthorizedError, requireAdmin } from "@/lib/auth/server";
import type { UserSession } from "@/lib/auth/types";

export const instant = false;

export const metadata: Metadata = {
  title: "Admin Dashboard",
  description: "Private owner operational overview for Gocara.",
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
      <AppShell currentPage="Admin">
        <main className="workspace-content">
          <ApplicationState
            tone="unavailable"
            title="Admin access denied"
            description="This private console is restricted to the verified Gocara owner account."
            action={
              <Link className="button button-primary" href="/home">
                Back to workspace
              </Link>
            }
          />
        </main>
      </AppShell>
    );
  }

  const snapshot = await getAdminDashboardSnapshot();
  return <AdminDashboard snapshot={snapshot} adminEmail={session.user.email} />;
}
