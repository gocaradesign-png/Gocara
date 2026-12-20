import Link from "next/link";
import { GocaraLogo } from "@/components/brand/gocara-logo";
import { getDatabase } from "@/lib/db";
import { validateShareTokenAccess } from "@/lib/collaboration/service";

export const instant = false;

export default async function SharedReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const db = getDatabase();
  await db.init();

  const check = await validateShareTokenAccess(db, token);
  if (!check.valid || !check.link) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: "#fcfbf7",
          color: "#111622",
          padding: "48px 20px",
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-start",
        }}
      >
        <div
          data-testid="share-link-invalid"
          style={{
            maxWidth: "580px",
            width: "100%",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "16px",
            padding: "28px",
          }}
        >
          <GocaraLogo size="sm" variant="full" />
          <h1 style={{ margin: "20px 0 8px 0", fontSize: "22px", fontWeight: 700 }}>
            Share link unavailable
          </h1>
          <p style={{ margin: "0 0 18px 0", fontSize: "14.5px", color: "#475569", lineHeight: 1.55 }}>
            {check.error ?? "This share link is invalid, revoked, or expired."}
          </p>
          <Link
            href="/"
            style={{
              display: "inline-block",
              padding: "9px 16px",
              borderRadius: "8px",
              background: "#111622",
              color: "#ffffff",
              textDecoration: "none",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            Return to Gocara
          </Link>
        </div>
      </main>
    );
  }

  const link = check.link;
  const project = await db.projects.findById(link.projectId);
  if (!project) {
    return (
      <main style={{ minHeight: "100vh", background: "#fcfbf7", padding: "48px 20px" }}>
        <div style={{ maxWidth: "580px", margin: "0 auto", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "16px", padding: "28px" }}>
          <GocaraLogo size="sm" variant="full" />
          <h1 style={{ marginTop: "18px", fontSize: "20px" }}>Shared project not found</h1>
        </div>
      </main>
    );
  }

  const [reviews, threads, comments, launchReport, finalApproval, audits] = await Promise.all([
    db.collaboration.listReviewRequestsByProject(project.id),
    link.includeComments ? db.collaboration.listThreadsByProject(project.id) : Promise.resolve([]),
    link.includeComments ? db.collaboration.listCommentsByProject(project.id) : Promise.resolve([]),
    db.collaboration.getLatestLaunchReportByProject(project.id),
    db.collaboration.getFinalApprovalByProject(project.id),
    db.audits.findByProjectId(project.id),
  ]);

  const latestReview = reviews[0] ?? null;
  const latestAudit = audits[audits.length - 1] ?? null;
  const score =
    launchReport?.uxScore ??
    latestAudit?.score?.overall ??
    latestReview?.validatedScoreAtRequest ??
    null;

  return (
    <main
      data-testid="shared-review-page"
      style={{
        minHeight: "100vh",
        background: "#fcfbf7",
        color: "#111622",
        padding: "36px 20px",
      }}
    >
      <div
        style={{
          maxWidth: "880px",
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: "18px",
        }}
      >
        <header
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "16px",
            padding: "20px 24px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <GocaraLogo size="sm" variant="full" />
            <div>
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
                Shared {link.scope}
              </span>
              <h1 style={{ margin: "2px 0 0 0", fontSize: "20px", fontWeight: 700 }}>
                {project.name}
              </h1>
            </div>
          </div>

          <div style={{ fontSize: "12px", color: "#657082" }}>
            Expires {new Date(link.expiresAt).toLocaleDateString()}
          </div>
        </header>

        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "12px",
          }}
        >
          <div style={{ background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "12px", padding: "14px 16px" }}>
            <div style={{ fontSize: "11.5px", color: "#657082" }}>UX Audit Score</div>
            <div data-testid="shared-ux-score" style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px" }}>
              {score !== null ? `${score}/100` : "Pending audit"}
            </div>
          </div>
          <div style={{ background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "12px", padding: "14px 16px" }}>
            <div style={{ fontSize: "11.5px", color: "#657082" }}>Canonical Validation</div>
            <div style={{ fontSize: "15px", fontWeight: 700, marginTop: "6px", color: launchReport?.validationStatus === "passed" ? "#166534" : "#b45309" }}>
              {launchReport?.validationStatus === "passed" ? "Design Validated" : "Not Yet Validated"}
            </div>
          </div>
          <div style={{ background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "12px", padding: "14px 16px" }}>
            <div style={{ fontSize: "11.5px", color: "#657082" }}>Team Review Status</div>
            <div style={{ fontSize: "15px", fontWeight: 700, marginTop: "6px", textTransform: "capitalize" }}>
              {latestReview?.status ?? "draft"}
            </div>
          </div>
          {link.scope === "launch-report" && launchReport && (
            <div style={{ background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "12px", padding: "14px 16px" }}>
              <div style={{ fontSize: "11.5px", color: "#657082" }}>Launch Readiness</div>
              <div data-testid="shared-launch-score" style={{ fontSize: "22px", fontWeight: 700, marginTop: "4px", color: launchReport.readinessScore >= 85 ? "#166534" : "#b45309" }}>
                {launchReport.readinessScore}%
              </div>
            </div>
          )}
        </section>

        {link.scope === "launch-report" && launchReport && (
          <section
            style={{
              background: "#ffffff",
              border: "1px solid #e6e3da",
              borderRadius: "14px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                Launch Readiness Assessment
              </h2>
              {finalApproval && (
                <span
                  style={{
                    padding: "4px 10px",
                    borderRadius: "999px",
                    background: "#edf5ef",
                    border: "1px solid #c5decb",
                    color: "#166534",
                    fontSize: "12px",
                    fontWeight: 600,
                  }}
                >
                  Final Approval Granted (Rev #{finalApproval.approvedRevision})
                </span>
              )}
            </div>

            {launchReport.blockers.length > 0 && (
              <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca", fontSize: "13px", color: "#991b1b" }}>
                <strong>Blockers ({launchReport.blockers.length}):</strong>{" "}
                {launchReport.blockers.map((b) => b.title).join(" · ")}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px" }}>
              {launchReport.categories.map((cat) => (
                <div
                  key={cat.category}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "#fcfbf7",
                    border: "1px solid #e6e3da",
                    fontSize: "12.5px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
                    <span>{cat.label}</span>
                    <span style={{ textTransform: "uppercase", fontSize: "11px" }}>{cat.status}</span>
                  </div>
                  <div style={{ color: "#475569", marginTop: "3px" }}>{cat.evidenceSummary}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {link.includeComments && (
          <section
            data-testid="shared-comments-section"
            style={{
              background: "#ffffff",
              border: "1px solid #e6e3da",
              borderRadius: "14px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
              Review Discussion ({threads.length})
            </h2>
            {threads.length === 0 ? (
              <p style={{ margin: 0, fontSize: "13px", color: "#657082" }}>No comments recorded.</p>
            ) : (
              threads.map((t) => {
                const threadEntries = comments.filter((c) => c.threadId === t.id);
                return (
                  <div
                    key={t.id}
                    style={{
                      padding: "12px",
                      borderRadius: "10px",
                      background: "#fcfbf7",
                      border: "1px solid #e6e3da",
                      fontSize: "13px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                      <strong>{t.targetLabel}</strong>
                      <span style={{ fontSize: "11.5px", color: t.status === "resolved" ? "#166534" : "#b45309" }}>
                        {t.status}
                      </span>
                    </div>
                    {threadEntries.map((c) => (
                      <div key={c.id} style={{ marginTop: "4px", color: "#3c4453" }}>
                        <strong>{c.authorName}:</strong> {c.body}
                      </div>
                    ))}
                  </div>
                );
              })
            )}
          </section>
        )}
      </div>
    </main>
  );
}
