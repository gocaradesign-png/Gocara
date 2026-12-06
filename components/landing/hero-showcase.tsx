"use client";

import React, { useState } from "react";
import { GocaraIcon } from "@/components/brand/gocara-logo";

interface IssueDef {
  id: number;
  title: string;
  category: string;
  severity: "critical" | "warning";
  coords: { x: number; y: number };
  evidence: string;
  explanation: string;
  suggestion: string;
}

const ISSUES: IssueDef[] = [
  {
    id: 1,
    title: "Primary CTA Contrast Failure",
    category: "ACCESSIBILITY",
    severity: "critical",
    coords: { x: 24, y: 84 },
    evidence: "Measured 2.8:1 against canvas. Fails WCAG 4.5:1 minimum.",
    explanation: "Low contrast on conversion actions causes 34% of first-time users to miss the primary action.",
    suggestion: "Upgrade fill to deep charcoal #111622 (16.4:1 contrast) and expand touch envelope to 48px.",
  },
  {
    id: 2,
    title: "Cramped Mobile Tap Target",
    category: "USABILITY",
    severity: "warning",
    coords: { x: 52, y: 84 },
    evidence: "Interactive link target measures 28x22px (< 44px standard).",
    explanation: "Undersized targets create touch friction and accidental mis-clicks on mobile and tablet displays.",
    suggestion: "Expand hit target to 44x44px with 12px outer tap padding.",
  },
  {
    id: 3,
    title: "Weak Heading Visual Dominance",
    category: "HIERARCHY",
    severity: "warning",
    coords: { x: 76, y: 45 },
    evidence: "Headline scale ratio is only 1.2x relative to body copy.",
    explanation: "Flat typography hierarchy forces users to scan the entire screen rather than locking onto the core value proposition.",
    suggestion: "Increase headline to 30px / 700 weight with tight -0.03em tracking.",
  },
];

export function HeroShowcase() {
  const [viewState, setViewState] = useState<"original" | "audit" | "improved">("audit");
  const [activeIssueId, setActiveIssueId] = useState<number>(1);

  const activeIssue = ISSUES.find((i) => i.id === activeIssueId) || ISSUES[0];

  const currentScore = viewState === "original" ? 62 : viewState === "audit" ? 78 : 86;
  const scoreDelta = viewState === "improved" ? "+24" : viewState === "audit" ? "+16" : "0";

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        maxWidth: "1060px",
        margin: "0 auto",
        background: "var(--gc-warm-surface, #ffffff)",
        border: "1px solid var(--gc-warm-border, #e6e3da)",
        borderRadius: "18px",
        overflow: "hidden",
        boxShadow: "0 20px 50px -12px rgba(17, 22, 34, 0.08)",
        color: "var(--gc-warm-ink, #111622)",
        fontFamily: "var(--gc-font-sans, Inter, system-ui, sans-serif)",
      }}
      aria-label="Interactive Gocara Product Workspace Preview"
    >
      {/* WORKSPACE TITLEBAR */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 18px",
          background: "var(--gc-warm-bg, #fcfbf7)",
          borderBottom: "1px solid var(--gc-warm-border, #e6e3da)",
          fontSize: "13px",
          color: "var(--gc-warm-muted, #657082)",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ display: "inline-flex", gap: "6px" }}>
            <i style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#e6e3da", display: "inline-block" }} />
            <i style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#d5d1c5", display: "inline-block" }} />
            <i style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#c7c2b4", display: "inline-block" }} />
          </span>
          <span style={{ fontWeight: 600, color: "var(--gc-warm-ink, #111622)", marginLeft: "6px" }}>
            gocara-workspace / northstar-checkout.png
          </span>
          <span
            style={{
              background: "var(--gc-warm-card, #f7f5ed)",
              border: "1px solid var(--gc-warm-border, #e6e3da)",
              padding: "2px 8px",
              borderRadius: "6px",
              fontSize: "11px",
              fontWeight: 500,
              color: "var(--gc-warm-body, #3c4453)",
            }}
          >
            Desktop 1440px
          </span>
        </div>

        {/* View State Switcher */}
        <div
          role="tablist"
          aria-label="Hero workspace view modes"
          style={{
            display: "inline-flex",
            background: "var(--gc-warm-card, #f7f5ed)",
            border: "1px solid var(--gc-warm-border, #e6e3da)",
            borderRadius: "9px",
            padding: "3px",
            gap: "4px",
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewState === "original"}
            onClick={() => setViewState("original")}
            style={{
              padding: "5px 12px",
              borderRadius: "6px",
              border: viewState === "original" ? "1px solid var(--gc-warm-border, #e6e3da)" : "1px solid transparent",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 600,
              background: viewState === "original" ? "#ffffff" : "transparent",
              color: viewState === "original" ? "#111622" : "#657082",
              boxShadow: viewState === "original" ? "0 1px 3px rgba(17, 22, 34, 0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            Original (62)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewState === "audit"}
            onClick={() => setViewState("audit")}
            style={{
              padding: "5px 12px",
              borderRadius: "6px",
              border: viewState === "audit" ? "1px solid var(--gc-warm-border, #e6e3da)" : "1px solid transparent",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 600,
              background: viewState === "audit" ? "#ffffff" : "transparent",
              color: viewState === "audit" ? "#111622" : "#657082",
              boxShadow: viewState === "audit" ? "0 1px 3px rgba(17, 22, 34, 0.06)" : "none",
              transition: "all 0.15s ease",
            }}
          >
            Audit Mode (78)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewState === "improved"}
            onClick={() => setViewState("improved")}
            style={{
              padding: "5px 12px",
              borderRadius: "6px",
              border: "none",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 600,
              background: viewState === "improved" ? "#111622" : "transparent",
              color: viewState === "improved" ? "#ffffff" : "#657082",
              transition: "all 0.15s ease",
            }}
          >
            AI Fixed (86)
          </button>
        </div>
      </div>

      {/* WORKSPACE DUAL-PANE BODY */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "48px 1fr 340px",
          minHeight: "440px",
          background: "var(--gc-warm-bg, #fcfbf7)",
        }}
        className="hero-workspace-body"
      >
        {/* Minimal Left Tool Rail */}
        <div
          className="hero-workspace-rail"
          style={{
            borderRight: "1px solid var(--gc-warm-border, #e6e3da)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "16px 0",
            gap: "16px",
            color: "#657082",
            fontSize: "15px",
            background: "#ffffff",
          }}
          aria-hidden="true"
        >
          <GocaraIcon size={20} idSuffix="hero-rail" />
          <span
            style={{
              color: "#111622",
              background: "#f7f5ed",
              border: "1px solid #e6e3da",
              padding: "5px 7px",
              borderRadius: "7px",
              fontSize: "14px",
            }}
          >
            ⌂
          </span>
          <span>◈</span>
          <span>◫</span>
          <span>✎</span>
          <span>⚡</span>
          <span>⇄</span>
        </div>

        {/* Center Design Canvas Preview */}
        <div
          className="hero-workspace-canvas"
          style={{
            position: "relative",
            padding: "24px",
            background: "var(--gc-warm-card, #f7f5ed)",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          {/* Simulated Design Under Audit */}
          <div
            style={{
              background: "#ffffff",
              border: "1px solid var(--gc-warm-border, #e6e3da)",
              borderRadius: "14px",
              padding: "28px",
              position: "relative",
              boxShadow: "0 10px 28px -8px rgba(17, 22, 34, 0.08)",
            }}
          >
            {/* Nav mockup inside canvas */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid var(--gc-warm-border, #e6e3da)",
                paddingBottom: "14px",
                marginBottom: "24px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ width: "22px", height: "22px", borderRadius: "6px", background: "#111622", display: "inline-block" }} />
                <strong style={{ fontSize: "15px", letterSpacing: "-0.02em", color: "#111622" }}>NovaPay Cloud</strong>
              </div>
              <div style={{ display: "flex", gap: "16px", fontSize: "13px", color: "#657082" }}>
                <span>Features</span>
                <span>Security</span>
                <span>Docs</span>
              </div>
            </div>

            {/* Hero content inside canvas */}
            <div style={{ maxWidth: "460px" }}>
              <div
                style={{
                  display: "inline-block",
                  padding: "3px 10px",
                  borderRadius: "999px",
                  background: viewState === "improved" ? "#f0fdf4" : "#f7f5ed",
                  color: viewState === "improved" ? "#166534" : "#657082",
                  fontSize: "12px",
                  fontWeight: 600,
                  marginBottom: "12px",
                  border: viewState === "improved" ? "1px solid #bbf7d0" : "1px solid #e6e3da",
                }}
              >
                {viewState === "improved" ? "✓ Verified Enterprise Security" : "Enterprise Security"}
              </div>

              <h3
                style={{
                  fontSize: viewState === "improved" ? "28px" : "24px",
                  fontWeight: viewState === "improved" ? 700 : 600,
                  letterSpacing: "-0.03em",
                  color: "#111622",
                  lineHeight: 1.15,
                  margin: "0 0 12px 0",
                  transition: "all 0.25s ease",
                }}
              >
                Programmable Treasury Infrastructure.
              </h3>

              <p
                style={{
                  fontSize: "14px",
                  color: "#3c4453",
                  lineHeight: 1.55,
                  margin: "0 0 24px 0",
                }}
              >
                Automate cash sweeps, multi-currency escrow, and real-time ledger settlement with zero latency.
              </p>

              {/* Action Buttons */}
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  style={{
                    height: viewState === "improved" ? "48px" : "36px",
                    padding: viewState === "improved" ? "0 24px" : "0 16px",
                    borderRadius: "10px",
                    border: viewState === "improved" ? "1px solid #111622" : "1px solid #e6e3da",
                    background:
                      viewState === "improved"
                        ? "#111622"
                        : viewState === "original"
                        ? "#eae7dd"
                        : "#f7f5ed",
                    color: viewState === "improved" ? "#ffffff" : "#657082",
                    fontSize: "14px",
                    fontWeight: 600,
                    cursor: "pointer",
                    boxShadow: viewState === "improved" ? "0 4px 14px rgba(17, 22, 34, 0.16)" : "none",
                    transition: "all 0.25s ease",
                  }}
                >
                  Start Integration →
                </button>

                <span
                  style={{
                    fontSize: "13px",
                    fontWeight: 500,
                    color: "#3c4453",
                    padding: viewState === "improved" ? "12px 16px" : "6px 10px",
                    borderRadius: "8px",
                    border: "1px solid #e6e3da",
                    background: "#ffffff",
                  }}
                >
                  API Reference
                </span>
              </div>
            </div>

            {/* Interactive Issue Pins placed directly over the UI */}
            {viewState !== "original" && (
              <>
                {ISSUES.map((issue) => {
                  const isSelected = activeIssueId === issue.id;
                  const isResolved = viewState === "improved";
                  return (
                    <button
                      key={issue.id}
                      type="button"
                      onClick={() => setActiveIssueId(issue.id)}
                      aria-label={`Inspect ${issue.title}`}
                      style={{
                        position: "absolute",
                        left: `${issue.coords.x}%`,
                        top: `${issue.coords.y}%`,
                        transform: isResolved ? "translate(6px, -110%)" : "translate(-50%, -50%)",
                        width: "26px",
                        height: "26px",
                        borderRadius: "50%",
                        background: isResolved ? "#166534" : isSelected ? "#dc2626" : "#ea580c",
                        color: "#ffffff",
                        border: "2px solid #ffffff",
                        boxShadow: isSelected
                          ? "0 0 0 3px rgba(17, 22, 34, 0.18), 0 4px 10px rgba(17, 22, 34, 0.2)"
                          : "0 2px 8px rgba(17, 22, 34, 0.16)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "11px",
                        fontWeight: 700,
                        cursor: "pointer",
                        zIndex: 20,
                        transition: "all 0.2s ease",
                      }}
                    >
                      {isResolved ? "✓" : issue.id}
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Right Inspector Panel */}
        <div
          className="hero-workspace-panel"
          style={{
            borderLeft: "1px solid var(--gc-warm-border, #e6e3da)",
            padding: "20px",
            background: "#ffffff",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          {/* Top Score Box */}
          <div
            style={{
              padding: "16px",
              background: "var(--gc-warm-bg, #fcfbf7)",
              border: "1px solid var(--gc-warm-border, #e6e3da)",
              borderRadius: "12px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#657082" }}>
                UX Quality Score
              </span>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "4px" }}>
                <strong style={{ fontSize: "32px", fontWeight: 700, color: currentScore >= 80 ? "#166534" : "#111622" }}>
                  {currentScore}
                </strong>
                <span style={{ fontSize: "14px", color: "#657082" }}>/ 100</span>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "4px 8px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                  background: viewState === "improved" ? "#f0fdf4" : "#f7f5ed",
                  color: viewState === "improved" ? "#166534" : "#b45309",
                  border: viewState === "improved" ? "1px solid #bbf7d0" : "1px solid #e6e3da",
                }}
              >
                {viewState === "improved" ? "Optimal Fidelity" : `${scoreDelta} pts potential`}
              </span>
            </div>
          </div>

          {/* Mini Category Gauges */}
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {[
              { label: "Visual Hierarchy", score: viewState === "improved" ? 92 : 74 },
              { label: "Color & Contrast", score: viewState === "improved" ? 95 : 62 },
              { label: "Tap Targets", score: viewState === "improved" ? 96 : 71 },
              { label: "Layout & Spacing", score: 84 },
            ].map((cat) => (
              <div key={cat.label} style={{ fontSize: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#3c4453", marginBottom: "3px" }}>
                  <span>{cat.label}</span>
                  <span style={{ fontWeight: 600, color: cat.score >= 80 ? "#166534" : "#b45309" }}>{cat.score}%</span>
                </div>
                <div style={{ height: "5px", background: "#eae7dd", borderRadius: "99px", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${cat.score}%`,
                      background: cat.score >= 80 ? "#111622" : "#d97706",
                      borderRadius: "99px",
                      transition: "width 0.3s ease",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Selected Issue Detail Card */}
          <div
            style={{
              padding: "14px",
              background: "var(--gc-warm-bg, #fcfbf7)",
              border: "1px solid var(--gc-warm-border, #e6e3da)",
              borderRadius: "12px",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: activeIssue.severity === "critical" ? "#b91c1c" : "#c2410c",
                }}
              >
                ● ISSUE #{activeIssue.id} · {activeIssue.category}
              </span>
              <span style={{ fontSize: "11px", color: "#657082" }}>Evidence Pin</span>
            </div>

            <strong style={{ fontSize: "14px", fontWeight: 600, color: "#111622", lineHeight: 1.3 }}>
              {activeIssue.title}
            </strong>

            <p style={{ fontSize: "12px", color: "#3c4453", margin: 0, lineHeight: 1.45 }}>
              {activeIssue.explanation}
            </p>

            <div
              style={{
                background: "#ffffff",
                border: "1px solid var(--gc-warm-border, #e6e3da)",
                borderRadius: "8px",
                padding: "8px 10px",
                fontSize: "12px",
                color: "#3c4453",
                lineHeight: 1.4,
              }}
            >
              <strong style={{ display: "block", color: "#166534", marginBottom: "2px", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Suggested Fix:
              </strong>
              {activeIssue.suggestion}
            </div>

            <button
              type="button"
              onClick={() => setViewState(viewState === "improved" ? "audit" : "improved")}
              style={{
                marginTop: "4px",
                padding: "9px 12px",
                borderRadius: "8px",
                border: viewState === "improved" ? "1px solid #d5d1c5" : "none",
                background: viewState === "improved" ? "#ffffff" : "#111622",
                color: viewState === "improved" ? "#111622" : "#ffffff",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              {viewState === "improved" ? "← Revert to Audit" : "Apply 1-Click Fix (+8 pts) →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
