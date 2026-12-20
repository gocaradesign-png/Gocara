"use client";

import React, { useState } from "react";
import { GocaraLogo } from "@/components/brand/gocara-logo";
import type { RolePermissionMatrix } from "@/lib/collaboration/permissions";
import type {
  FinalLaunchApproval,
  LaunchCheckStatus,
  LaunchReadinessReport,
  ProjectRole,
} from "@/lib/domain/collaboration";
import type { HumanReviewAcknowledgementMap } from "@/lib/launch/readiness";

export interface LaunchReadinessPanelProps {
  report: LaunchReadinessReport;
  userRole: ProjectRole;
  permissions: RolePermissionMatrix;
  isDemoMode?: boolean;
  isEvaluating?: boolean;
  humanAcknowledgements: HumanReviewAcknowledgementMap;
  onToggleHumanAcknowledgement: (itemId: string) => void;
  onEvaluateReadiness: () => Promise<void>;
  onGrantFinalApproval: (params: {
    ownerOverride: boolean;
    ownerOverrideReason?: string;
  }) => Promise<void>;
  onJumpToStep: (step: "audit" | "improve" | "review" | "validate" | "launch" | "figma" | "export") => void;
}

function statusPill(status: LaunchCheckStatus): {
  label: string;
  bg: string;
  border: string;
  color: string;
} {
  switch (status) {
    case "pass":
      return { label: "PASS", bg: "#edf5ef", border: "#c5decb", color: "#166534" };
    case "warning":
      return { label: "WARNING", bg: "#fff7ed", border: "#fed7aa", color: "#b45309" };
    case "fail":
      return { label: "FAIL", bg: "#fef2f2", border: "#fecaca", color: "#b91c1c" };
    case "insufficient-evidence":
    default:
      return { label: "INSUFFICIENT", bg: "#f3f4f6", border: "#e5e7eb", color: "#4b5563" };
  }
}

export function LaunchReadinessPanel({
  report,
  userRole,
  permissions,
  isEvaluating = false,
  onToggleHumanAcknowledgement,
  onEvaluateReadiness,
  onGrantFinalApproval,
  onJumpToStep,
}: LaunchReadinessPanelProps) {
  const [overrideReason, setOverrideReason] = useState("");
  const [showReportModal, setShowReportModal] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);

  const finalApproval: FinalLaunchApproval | null = report.finalApproval ?? null;

  async function handleFinalApproval(ownerOverride: boolean) {
    setApprovalError(null);
    setApprovalBusy(true);
    try {
      await onGrantFinalApproval({
        ownerOverride,
        ...(ownerOverride ? { ownerOverrideReason: overrideReason.trim() } : {}),
      });
    } catch (err) {
      setApprovalError(
        err instanceof Error ? err.message : "Unable to grant final launch approval.",
      );
    } finally {
      setApprovalBusy(false);
    }
  }

  return (
    <section
      data-testid="launch-readiness-panel"
      style={{
        marginBottom: "18px",
        padding: "20px",
        borderRadius: "16px",
        background: "#fcfbf7",
        border: "1px solid #e6e3da",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        color: "#111622",
      }}
    >
      {/* Header + Separate Scores Strip */}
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
            Release Governance · Launch Readiness
          </span>
          <h3 style={{ margin: "4px 0 2px 0", fontSize: "19px", fontWeight: 600 }}>
            {report.projectName} · Launch Gate &amp; Checklist
          </h3>
          <p style={{ margin: 0, fontSize: "13px", color: "#657082" }}>
            Evidence-based release readiness computed from canonical validation, accessibility, design system consistency, and team review.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            data-testid="launch-refresh-btn"
            disabled={isEvaluating}
            onClick={() => void onEvaluateReadiness()}
            style={{
              padding: "7px 12px",
              borderRadius: "8px",
              background: "#ffffff",
              border: "1px solid #d5d1c5",
              fontSize: "12.5px",
              fontWeight: 600,
              cursor: isEvaluating ? "wait" : "pointer",
            }}
          >
            {isEvaluating ? "Evaluating…" : "Save Readiness Snapshot"}
          </button>
          <button
            type="button"
            data-testid="launch-open-report-btn"
            onClick={() => setShowReportModal(true)}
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
            View Launch Report
          </button>
        </div>
      </div>

      {/* Distinct Metrics: UX Score vs Consistency Score vs Launch Readiness */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "10px",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
          <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>Launch Readiness</div>
          <div
            data-testid="launch-readiness-score"
            style={{
              fontSize: "24px",
              fontWeight: 700,
              color: report.readinessScore >= 85 && report.blockers.length === 0 ? "#166534" : "#b45309",
              marginTop: "2px",
            }}
          >
            {report.readinessScore}%
          </div>
        </div>
        <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
          <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>UX / UI Audit Score</div>
          <div style={{ fontSize: "16px", fontWeight: 700, marginTop: "6px" }}>
            {report.uxScore}/100 <span style={{ fontSize: "12px", color: "#657082" }}>(UI {report.uiScore} · UX {report.uxUsabilityScore})</span>
          </div>
        </div>
        <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
          <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>Design Consistency</div>
          <div style={{ fontSize: "16px", fontWeight: 700, marginTop: "6px" }}>
            {report.designConsistencyScore !== null ? `${report.designConsistencyScore}/100` : "Single screen"}
          </div>
        </div>
        <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#ffffff", border: "1px solid #e6e3da" }}>
          <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>Canonical Validation</div>
          <div style={{ fontSize: "14px", fontWeight: 700, marginTop: "7px", color: report.validationStatus === "passed" ? "#166534" : "#b91c1c" }}>
            {report.validationStatus === "passed" ? `Passed (Rev #${report.approvedRevision ?? 0})` : "Required"}
          </div>
        </div>
      </div>

      {/* Blockers */}
      <div
        data-testid="launch-blockers-box"
        style={{
          padding: "14px",
          borderRadius: "12px",
          background: report.blockers.length > 0 ? "#fef2f2" : "#edf5ef",
          border: report.blockers.length > 0 ? "1px solid #fecaca" : "1px solid #c5decb",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        <div style={{ fontSize: "12px", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: report.blockers.length > 0 ? "#991b1b" : "#166534" }}>
          {report.blockers.length > 0 ? `Launch Blockers (${report.blockers.length})` : "No Launch Blockers"}
        </div>
        {report.blockers.length === 0 ? (
          <div style={{ fontSize: "13px", color: "#166534" }}>
            All critical quality, accessibility, and canonical validation invariants pass.
          </div>
        ) : (
          report.blockers.map((b, idx) => (
            <div
              key={b.id}
              data-testid={`launch-blocker-${idx}`}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                padding: "8px 10px",
                borderRadius: "8px",
                background: "#ffffff",
                border: "1px solid #fecaca",
                fontSize: "12.5px",
              }}
            >
              <div>
                <strong style={{ color: "#991b1b" }}>{idx + 1}. {b.title}</strong>
                <div style={{ color: "#475569", marginTop: "2px" }}>{b.description}</div>
              </div>
              <button
                type="button"
                onClick={() => onJumpToStep(b.targetStep)}
                style={{
                  padding: "5px 10px",
                  borderRadius: "7px",
                  background: "#111622",
                  border: "none",
                  color: "#ffffff",
                  fontSize: "11.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Resolve →
              </button>
            </div>
          ))
        )}
      </div>

      {/* 10 Categories Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(215px, 1fr))",
          gap: "8px",
        }}
      >
        {report.categories.map((cat) => {
          const pill = statusPill(cat.status);
          return (
            <div
              key={cat.category}
              data-testid={`launch-cat-${cat.category}`}
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                fontSize: "12px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ color: "#111622" }}>{cat.label}</strong>
                <span
                  style={{
                    fontSize: "10px",
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: "5px",
                    background: pill.bg,
                    border: `1px solid ${pill.border}`,
                    color: pill.color,
                  }}
                >
                  {pill.label}
                </span>
              </div>
              <div style={{ color: "#475569", lineHeight: 1.4 }}>{cat.evidenceSummary}</div>
            </div>
          );
        })}
      </div>

      {/* Interactive Checklist */}
      <div
        data-testid="launch-checklist-section"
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
        <strong style={{ fontSize: "14px" }}>Launch Checklist</strong>
        {report.checklist.map((item) => {
          const pill = statusPill(item.status);
          const isHuman = item.kind === "human-review" && permissions.acknowledgeHumanChecks;
          return (
            <div
              key={item.id}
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
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                {isHuman ? (
                  <input
                    type="checkbox"
                    aria-label={item.label}
                    data-testid={`launch-check-${item.id}`}
                    checked={item.acknowledged}
                    onChange={() => onToggleHumanAcknowledgement(item.id)}
                  />
                ) : (
                  <span style={{ fontSize: "12px", fontWeight: 700, color: pill.color }}>
                    {item.status === "pass" ? "✓" : "•"}
                  </span>
                )}
                <div>
                  <span style={{ fontWeight: 600 }}>{item.label}</span>
                  <span style={{ color: "#657082", marginLeft: "6px", fontSize: "11.5px" }}>
                    ({item.section} · {item.kind === "automated" ? "Automated" : "Human Review"})
                  </span>
                  <div style={{ fontSize: "11.5px", color: "#475569" }}>{item.evidence}</div>
                </div>
              </div>

              <span
                style={{
                  fontSize: "10.5px",
                  fontWeight: 700,
                  padding: "2px 7px",
                  borderRadius: "5px",
                  background: pill.bg,
                  border: `1px solid ${pill.border}`,
                  color: pill.color,
                }}
              >
                {pill.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Final Launch Approval Gate */}
      <div
        data-testid="final-launch-approval-box"
        style={{
          padding: "16px",
          borderRadius: "12px",
          background: "#ffffff",
          border: finalApproval ? "2px solid #166534" : "1px solid #d5d1c5",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <strong style={{ fontSize: "15px" }}>Final Launch Approval</strong>
            <div style={{ fontSize: "12.5px", color: "#475569", marginTop: "2px" }}>
              {finalApproval
                ? `Granted by ${finalApproval.approvedByName} at rev #${finalApproval.approvedRevision} (${new Date(finalApproval.approvedAt).toLocaleString()}).`
                : report.canApproveLaunch
                  ? "All objective checks and team review passed. Ready for Owner sign-off."
                  : report.canApproveWithOwnerOverride
                    ? "Objective validation passed, but team review / copy confirmation is pending."
                    : "Final approval is locked until all critical blockers and Step 04 validation pass."}
            </div>
          </div>

          {permissions.finalLaunchApproval && !finalApproval && (
            <button
              type="button"
              data-testid="grant-final-approval-btn"
              disabled={!report.canApproveLaunch || approvalBusy}
              onClick={() => void handleFinalApproval(false)}
              style={{
                padding: "9px 18px",
                borderRadius: "8px",
                background: report.canApproveLaunch ? "#166534" : "#94a3b8",
                border: "none",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: 600,
                cursor: report.canApproveLaunch ? "pointer" : "not-allowed",
              }}
            >
              {approvalBusy ? "Saving…" : "Grant Final Launch Approval"}
            </button>
          )}
        </div>

        {!finalApproval && userRole !== "owner" && (
          <div style={{ fontSize: "12px", color: "#657082" }}>
            Only the project owner can grant final launch approval.
          </div>
        )}

        {!finalApproval && permissions.overrideHumanReviewForLaunch && report.canApproveWithOwnerOverride && (
          <div style={{ paddingTop: "8px", borderTop: "1px solid #e6e3da", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="text"
              data-testid="owner-override-reason-input"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Owner override reason for human-review step (min 6 chars)…"
              style={{
                flex: "1 1 260px",
                padding: "7px 10px",
                borderRadius: "8px",
                border: "1px solid #d5d1c5",
                background: "#fcfbf7",
                fontSize: "12.5px",
              }}
            />
            <button
              type="button"
              data-testid="owner-override-approve-btn"
              disabled={overrideReason.trim().length < 6 || approvalBusy}
              onClick={() => void handleFinalApproval(true)}
              style={{
                padding: "7px 14px",
                borderRadius: "8px",
                background: overrideReason.trim().length >= 6 ? "#111622" : "#94a3b8",
                border: "none",
                color: "#ffffff",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: overrideReason.trim().length >= 6 ? "pointer" : "not-allowed",
              }}
            >
              Owner Override Approval
            </button>
          </div>
        )}

        {approvalError && (
          <div style={{ fontSize: "12px", color: "#b91c1c" }}>{approvalError}</div>
        )}
      </div>

      {/* REPRODUCIBLE LAUNCH READINESS REPORT DIALOG */}
      {showReportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Launch Readiness Report"
          data-testid="launch-report-modal"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(17, 22, 34, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 130,
            padding: "20px",
          }}
        >
          <div
            style={{
              maxWidth: "820px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              background: "#fcfbf7",
              border: "1px solid #e6e3da",
              borderRadius: "18px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              color: "#111622",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <GocaraLogo size="sm" variant="full" />
                <div>
                  <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "#166534", fontFamily: "var(--gc-font-mono, monospace)" }}>
                    Reproducible Launch Report
                  </span>
                  <h3 style={{ margin: "2px 0 0 0", fontSize: "19px", fontWeight: 700 }}>
                    {report.projectName}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                data-testid="close-launch-report-btn"
                onClick={() => setShowReportModal(false)}
                style={{
                  padding: "7px 12px",
                  borderRadius: "8px",
                  background: "#ffffff",
                  border: "1px solid #e6e3da",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                ✕ Close
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "8px", fontSize: "12.5px" }}>
              <div style={{ padding: "10px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px" }}>
                <div style={{ color: "#657082" }}>Launch Readiness</div>
                <strong style={{ fontSize: "18px" }}>{report.readinessScore}%</strong>
              </div>
              <div style={{ padding: "10px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px" }}>
                <div style={{ color: "#657082" }}>Overall UX</div>
                <strong style={{ fontSize: "18px" }}>{report.uxScore}/100</strong>
              </div>
              <div style={{ padding: "10px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px" }}>
                <div style={{ color: "#657082" }}>UI / UX Craft</div>
                <strong style={{ fontSize: "15px" }}>{report.uiScore} / {report.uxUsabilityScore}</strong>
              </div>
              <div style={{ padding: "10px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px" }}>
                <div style={{ color: "#657082" }}>Consistency</div>
                <strong style={{ fontSize: "15px" }}>{report.designConsistencyScore !== null ? `${report.designConsistencyScore}/100` : "Single screen"}</strong>
              </div>
            </div>

            <div style={{ padding: "12px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "10px", fontSize: "12.5px", lineHeight: 1.55 }}>
              <div><strong>Validation Status:</strong> {report.validationStatus}</div>
              <div><strong>Review Status:</strong> {report.reviewStatus}</div>
              <div><strong>Approved Revision:</strong> {report.approvedRevision !== null ? `#${report.approvedRevision} (${report.approvedSnapshotId})` : "None"}</div>
              <div><strong>Final Approval:</strong> {finalApproval ? `${finalApproval.decision} by ${finalApproval.approvedByName} at ${finalApproval.approvedAt}` : "Pending"}</div>
              <div><strong>Generated At:</strong> {report.generatedAt}</div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px", fontSize: "12px" }}>
              <div style={{ padding: "10px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px" }}>
                <strong>Passed Checks ({report.passedChecks.length})</strong>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "16px" }}>
                  {report.passedChecks.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
              <div style={{ padding: "10px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px" }}>
                <strong>Warnings ({report.warnings.length})</strong>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "16px" }}>
                  {report.warnings.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
              <div style={{ padding: "10px", background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px" }}>
                <strong>Insufficient Evidence ({report.insufficientEvidence.length})</strong>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "16px" }}>
                  {report.insufficientEvidence.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
