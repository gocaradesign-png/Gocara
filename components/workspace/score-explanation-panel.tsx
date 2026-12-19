"use client";

import React from "react";
import type { ScoreExplanation } from "@/lib/domain/audit";

export interface ScoreExplanationPanelProps {
  explanation?: ScoreExplanation | null;
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetryReaudit?: () => void;
}

function formatDeltaBadge(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return `${delta}`;
}

export function ScoreExplanationPanel({
  explanation,
  isLoading = false,
  errorMessage = null,
  onRetryReaudit,
}: ScoreExplanationPanelProps) {
  if (isLoading) {
    return (
      <div
        data-testid="score-explanation-loading"
        style={{
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "12px",
          padding: "16px",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        <div style={{ fontSize: "13px", fontWeight: 700, color: "#111622" }}>
          Running objective re-audit comparison…
        </div>
        <div style={{ fontSize: "12px", color: "#657082" }}>
          Verifying before/after DOM measurements, category deltas, and issue resolution evidence.
        </div>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        data-testid="score-explanation-error"
        style={{
          background: "#fef2f2",
          border: "1px solid #fecaca",
          borderRadius: "12px",
          padding: "14px 16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontSize: "13px", fontWeight: 700, color: "#b91c1c" }}>
            Re-audit did not complete
          </div>
          <div style={{ fontSize: "12px", color: "#7f1d1d", marginTop: "2px" }}>
            {errorMessage} Score remains unchanged until re-audit succeeds.
          </div>
        </div>
        {onRetryReaudit && (
          <button
            type="button"
            data-testid="retry-reaudit-btn"
            onClick={onRetryReaudit}
            style={{
              padding: "6px 12px",
              borderRadius: "8px",
              background: "#111622",
              border: "none",
              color: "#ffffff",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Retry Re-audit
          </button>
        )}
      </div>
    );
  }

  if (!explanation) return null;

  const isImproved = explanation.validationStatus === "improved";
  const isRegressed = explanation.validationStatus === "regressed";
  const isValidationFailed = explanation.validationStatus === "validation-failed";
  const isIncomplete = explanation.validationStatus === "incomplete-evidence";

  const statusTone = isRegressed || isValidationFailed
    ? { bg: "#fef2f2", border: "#fecaca", text: "#b91c1c", label: isRegressed ? "Score Regression Detected" : "Validation Failed" }
    : isIncomplete
      ? { bg: "#fff7ed", border: "#fed7aa", text: "#9a3412", label: "Incomplete Evidence" }
      : isImproved
        ? { bg: "#f0fdf4", border: "#bbf7d0", text: "#166534", label: "Verified Improvement" }
        : { bg: "#fcfbf7", border: "#d5d1c5", text: "#3c4453", label: "No Score Change" };

  return (
    <div
      data-testid="score-explanation-panel"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        background: "#fcfbf7",
        border: "1px solid #e6e3da",
        borderRadius: "12px",
        padding: "14px",
      }}
    >
      {/* Header & Before -> After Summary */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "10px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <span
            style={{
              fontSize: "10.5px",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "#657082",
              display: "block",
            }}
          >
            Re-audit Score Explanation
          </span>
          <h4
            data-testid="score-explanation-headline"
            style={{ margin: "2px 0 0 0", fontSize: "14.5px", fontWeight: 700, color: "#111622" }}
          >
            {explanation.summaryHeadline}
          </h4>
        </div>

        <span
          data-testid="score-explanation-status-badge"
          style={{
            fontSize: "11px",
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: "999px",
            background: statusTone.bg,
            border: `1px solid ${statusTone.border}`,
            color: statusTone.text,
          }}
        >
          {statusTone.label}
        </span>
      </div>

      {/* BEFORE -> AFTER Score Grid (Overall + UI Visual Craft + UX Usability) */}
      <div
        data-testid="score-before-after-summary"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "8px",
        }}
      >
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "10px",
            padding: "10px 12px",
          }}
        >
          <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>Overall UX Score</div>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: "6px",
              marginTop: "4px",
              fontFamily: "var(--gc-font-mono, monospace)",
            }}
          >
            <span data-testid="score-before-overall" style={{ fontSize: "15px", color: "#657082", fontWeight: 600 }}>
              {explanation.beforeOverallScore}
            </span>
            <span style={{ color: "#94a3b8" }}>→</span>
            <span data-testid="score-after-overall" style={{ fontSize: "18px", color: "#111622", fontWeight: 700 }}>
              {explanation.afterOverallScore}
            </span>
            <span
              data-testid="score-delta-overall"
              style={{
                fontSize: "12px",
                fontWeight: 700,
                color:
                  explanation.overallDelta > 0
                    ? "#166534"
                    : explanation.overallDelta < 0
                      ? "#b91c1c"
                      : "#657082",
              }}
            >
              ({formatDeltaBadge(explanation.overallDelta)})
            </span>
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "10px",
            padding: "10px 12px",
          }}
        >
          <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>UI Visual Craft</div>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: "6px",
              marginTop: "4px",
              fontFamily: "var(--gc-font-mono, monospace)",
            }}
          >
            <span data-testid="score-before-ui" style={{ fontSize: "15px", color: "#657082", fontWeight: 600 }}>
              {explanation.ui.before}
            </span>
            <span style={{ color: "#94a3b8" }}>→</span>
            <span data-testid="score-after-ui" style={{ fontSize: "18px", color: "#111622", fontWeight: 700 }}>
              {explanation.ui.after}
            </span>
            <span
              data-testid="score-delta-ui"
              style={{
                fontSize: "12px",
                fontWeight: 700,
                color:
                  explanation.ui.delta > 0
                    ? "#166534"
                    : explanation.ui.delta < 0
                      ? "#b91c1c"
                      : "#657082",
              }}
            >
              ({formatDeltaBadge(explanation.ui.delta)})
            </span>
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "10px",
            padding: "10px 12px",
          }}
        >
          <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>UX Usability</div>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: "6px",
              marginTop: "4px",
              fontFamily: "var(--gc-font-mono, monospace)",
            }}
          >
            <span data-testid="score-before-ux" style={{ fontSize: "15px", color: "#657082", fontWeight: 600 }}>
              {explanation.ux.before}
            </span>
            <span style={{ color: "#94a3b8" }}>→</span>
            <span data-testid="score-after-ux" style={{ fontSize: "18px", color: "#111622", fontWeight: 700 }}>
              {explanation.ux.after}
            </span>
            <span
              data-testid="score-delta-ux"
              style={{
                fontSize: "12px",
                fontWeight: 700,
                color:
                  explanation.ux.delta > 0
                    ? "#166534"
                    : explanation.ux.delta < 0
                      ? "#b91c1c"
                      : "#657082",
              }}
            >
              ({formatDeltaBadge(explanation.ux.delta)})
            </span>
          </div>
        </div>
      </div>

      {explanation.regressionWarning && (
        <div
          data-testid="score-regression-warning"
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: "8px",
            padding: "8px 12px",
            fontSize: "12px",
            color: "#b91c1c",
            fontWeight: 600,
          }}
        >
          {explanation.regressionWarning}
        </div>
      )}

      {/* Why did your score change? */}
      <div
        data-testid="why-score-changed"
        style={{
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "10px",
          padding: "10px 12px",
        }}
      >
        <div style={{ fontSize: "12px", fontWeight: 700, color: "#111622", marginBottom: "6px" }}>
          Why did your score change?
        </div>
        <ul style={{ margin: 0, paddingLeft: "18px", display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#3c4453", lineHeight: 1.45 }}>
          {explanation.scoreImpactReasons.map((reason, idx) => (
            <li key={`impact-reason-${idx}`}>{reason}</li>
          ))}
        </ul>
      </div>

      {/* Category Score Deltas */}
      {explanation.categories.length > 0 && (
        <div
          data-testid="category-score-deltas"
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "10px",
            padding: "10px 12px",
          }}
        >
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#111622", marginBottom: "8px" }}>
            Category Impact
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "8px" }}>
            {explanation.categories.map((cat) => (
              <div
                key={`cat-delta-${cat.category}`}
                data-testid={`category-delta-${cat.category}`}
                style={{
                  border: "1px solid #e6e3da",
                  background: "#fcfbf7",
                  borderRadius: "8px",
                  padding: "8px 10px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "12px", fontWeight: 600, color: "#111622" }}>{cat.label}</span>
                  <span
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 700,
                      fontFamily: "var(--gc-font-mono, monospace)",
                      color: cat.delta > 0 ? "#166534" : cat.delta < 0 ? "#b91c1c" : "#657082",
                    }}
                  >
                    {cat.beforeScore} → {cat.afterScore} ({formatDeltaBadge(cat.delta)})
                  </span>
                </div>
                <div style={{ fontSize: "11px", color: "#657082", marginTop: "3px" }}>
                  {cat.resolvedCount} resolved · {cat.remainingCount} remaining
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Severity Changes */}
      {explanation.severityChanges.length > 0 && (
        <div
          data-testid="severity-changes-strip"
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "10px",
            padding: "10px 12px",
          }}
        >
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#111622", marginBottom: "6px" }}>
            Severity Transitions
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {explanation.severityChanges.map((sc) => (
              <span
                key={`sev-${sc.issueId}`}
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  padding: "3px 8px",
                  borderRadius: "999px",
                  background: sc.afterSeverity === "resolved" ? "#f0fdf4" : "#fff7ed",
                  color: sc.afterSeverity === "resolved" ? "#166534" : "#9a3412",
                  border: sc.afterSeverity === "resolved" ? "1px solid #bbf7d0" : "1px solid #fed7aa",
                }}
              >
                Issue #{sc.issueNumber}: {sc.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Resolved vs Remaining Issues */}
      <div
        data-testid="resolved-vs-remaining-breakdown"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "8px",
        }}
      >
        <div
          data-testid="resolved-issues-list"
          style={{
            background: "#ffffff",
            border: "1px solid #bbf7d0",
            borderRadius: "10px",
            padding: "10px 12px",
          }}
        >
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#166534", marginBottom: "6px" }}>
            Resolved Issues ({explanation.resolvedIssues.length})
          </div>
          {explanation.resolvedIssues.length === 0 ? (
            <div style={{ fontSize: "11.5px", color: "#657082" }}>No baseline issues verified resolved yet.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {explanation.resolvedIssues.map((item) => (
                <div
                  key={`res-issue-${item.issueId}`}
                  style={{
                    padding: "6px 8px",
                    borderRadius: "7px",
                    background: "#f0fdf4",
                    border: "1px solid #dcfce7",
                    fontSize: "11.5px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <strong style={{ color: "#111622" }}>
                      Issue #{item.issueNumber}: {item.title}
                    </strong>
                    {item.provenanceLabel && (
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: "999px",
                          background: "#ffffff",
                          color: "#166534",
                          border: "1px solid #bbf7d0",
                        }}
                      >
                        {item.provenanceLabel}
                      </span>
                    )}
                  </div>
                  <div style={{ color: "#3c4453", marginTop: "2px" }}>{item.evidenceStatement}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          data-testid="remaining-issues-list"
          style={{
            background: "#ffffff",
            border: "1px solid #fed7aa",
            borderRadius: "10px",
            padding: "10px 12px",
          }}
        >
          <div style={{ fontSize: "12px", fontWeight: 700, color: "#9a3412", marginBottom: "6px" }}>
            Remaining Issues ({explanation.remainingIssues.length + explanation.partiallyImprovedIssues.length})
          </div>
          {explanation.remainingIssues.length + explanation.partiallyImprovedIssues.length === 0 ? (
            <div style={{ fontSize: "11.5px", color: "#166534" }}>All baseline issues have been resolved.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {[...explanation.partiallyImprovedIssues, ...explanation.remainingIssues].map((item) => (
                <div
                  key={`rem-issue-${item.issueId}`}
                  style={{
                    padding: "6px 8px",
                    borderRadius: "7px",
                    background: item.status === "partially-improved" ? "#fffbeb" : "#fff7ed",
                    border: "1px solid #fed7aa",
                    fontSize: "11.5px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <strong style={{ color: "#111622" }}>
                      Issue #{item.issueNumber}: {item.title}
                    </strong>
                    <span style={{ fontSize: "10.5px", fontWeight: 700, color: "#9a3412", textTransform: "capitalize" }}>
                      {item.status === "partially-improved" ? "Partially improved" : item.beforeSeverity} · {item.categoryLabel}
                    </span>
                  </div>
                  <div style={{ color: "#3c4453", marginTop: "2px" }}>{item.evidenceStatement}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Audit Comparison Snapshot IDs */}
      <div style={{ fontSize: "10.5px", color: "#657082", fontFamily: "var(--gc-font-mono, monospace)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "6px" }}>
        <span>
          {explanation.baselineAuditId ? `Baseline: ${explanation.baselineAuditId} → ` : ""}
          Re-audit: {explanation.reAuditId}
        </span>
        <span>{new Date(explanation.reAuditedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      </div>
    </div>
  );
}
