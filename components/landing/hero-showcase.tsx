"use client";

import React, { useState } from "react";
import { GocaraIcon } from "@/components/brand/gocara-logo";
import {
  CheckIcon,
  DashboardIcon,
  HomeIcon,
  LayersIcon,
  SlidersIcon,
  SyncIcon,
} from "@/components/ui/icons";

interface IssueDef {
  id: number;
  title: string;
  category: string;
  severity: "critical" | "warning";
  coords: { x: number; y: number };
  tabletCoords: { x: number; y: number };
  mobileCoords: { x: number; y: number };
  evidence: string;
  explanation: string;
  suggestion: string;
}

const ISSUES: IssueDef[] = [
  {
    id: 1,
    title: "Primary CTA contrast failure",
    category: "Accessibility",
    severity: "critical",
    coords: { x: 24, y: 84 },
    tabletCoords: { x: 35, y: 76 },
    mobileCoords: { x: 52, y: 74 },
    evidence: "Measured 2.8:1 against canvas. Below WCAG 4.5:1 minimum.",
    explanation: "Low contrast on the main call to action reduces visibility against light surfaces.",
    suggestion: "Update fill to deep charcoal #111622 (16.4:1) and expand touch target to 48px.",
  },
  {
    id: 2,
    title: "Undersized secondary tap target",
    category: "Usability",
    severity: "warning",
    coords: { x: 52, y: 84 },
    tabletCoords: { x: 56, y: 76 },
    mobileCoords: { x: 82, y: 76 },
    evidence: "Interactive link measures 28x22px (< 44px minimum).",
    explanation: "Undersized targets increase accidental mis-taps on touchscreens.",
    suggestion: "Expand hit target to 44x44px with balanced outer padding.",
  },
  {
    id: 3,
    title: "Weak heading scale contrast",
    category: "Hierarchy",
    severity: "warning",
    coords: { x: 76, y: 45 },
    tabletCoords: { x: 79, y: 46 },
    mobileCoords: { x: 87, y: 46 },
    evidence: "Headline scale ratio is 1.2x relative to body copy.",
    explanation: "Minimal scale separation makes it harder for visitors to anchor on the headline first.",
    suggestion: "Increase headline size to 28px with weight 500 and -0.02em tracking.",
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
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span style={{ fontWeight: 500, color: "var(--gc-warm-ink, #111622)", fontFamily: "var(--gc-font-mono)", fontSize: "12px" }}>
            northstar-checkout.png
          </span>
          <span
            className="gc-hs-vp-badge"
            style={{
              background: "var(--gc-warm-card, #f7f5ed)",
              border: "1px solid var(--gc-warm-border, #e6e3da)",
              padding: "2px 8px",
              borderRadius: "6px",
              fontSize: "12px",
              fontWeight: 500,
              color: "var(--gc-warm-body, #3c4453)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <span className="gc-hs-vp-desktop">Desktop 1440px</span>
            <span className="gc-hs-vp-tablet">Tablet 820px</span>
            <span className="gc-hs-vp-mobile">Mobile 390px</span>
          </span>
        </div>

        {/* View State Switcher */}
        <div
          role="tablist"
          aria-label="Hero workspace view modes"
          className="gc-hs-tablist"
          style={{
            display: "inline-flex",
            background: "var(--gc-warm-card, #f7f5ed)",
            border: "1px solid var(--gc-warm-border, #e6e3da)",
            borderRadius: "8px",
            padding: "4px",
            gap: "4px",
            fontVariantNumeric: "tabular-nums",
            maxWidth: "100%",
            boxSizing: "border-box",
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewState === "original"}
            onClick={() => setViewState("original")}
            className="gc-hs-tab"
            style={{
              borderRadius: "6px",
              border: viewState === "original" ? "1px solid var(--gc-warm-border, #e6e3da)" : "1px solid transparent",
              cursor: "pointer",
              fontWeight: 500,
              background: viewState === "original" ? "#ffffff" : "transparent",
              color: viewState === "original" ? "#111622" : "#657082",
              boxShadow: viewState === "original" ? "0 1px 2px rgba(17, 22, 34, 0.05)" : "none",
              transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            Original (62)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewState === "audit"}
            onClick={() => setViewState("audit")}
            className="gc-hs-tab"
            style={{
              borderRadius: "6px",
              border: viewState === "audit" ? "1px solid var(--gc-warm-border, #e6e3da)" : "1px solid transparent",
              cursor: "pointer",
              fontWeight: 500,
              background: viewState === "audit" ? "#ffffff" : "transparent",
              color: viewState === "audit" ? "#111622" : "#657082",
              boxShadow: viewState === "audit" ? "0 1px 2px rgba(17, 22, 34, 0.05)" : "none",
              transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            Audit Mode (78)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewState === "improved"}
            onClick={() => setViewState("improved")}
            className="gc-hs-tab"
            style={{
              borderRadius: "6px",
              border: "none",
              cursor: "pointer",
              fontWeight: 500,
              background: viewState === "improved" ? "#111622" : "transparent",
              color: viewState === "improved" ? "#ffffff" : "#657082",
              transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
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
              padding: "6px",
              borderRadius: "8px",
              display: "inline-flex",
            }}
          >
            <HomeIcon size={16} />
          </span>
          <DashboardIcon size={16} />
          <LayersIcon size={16} />
          <SlidersIcon size={16} />
          <CheckIcon size={16} />
          <SyncIcon size={16} />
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
            className="gc-hs-mock-card"
            style={{
              background: "#ffffff",
              border: "1px solid var(--gc-warm-border, #e6e3da)",
              borderRadius: "14px",
              position: "relative",
              boxShadow: "0 10px 28px -8px rgba(17, 22, 34, 0.08)",
            }}
          >
            {/* Nav mockup inside canvas */}
            <div
              className="gc-hs-mock-nav"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid var(--gc-warm-border, #e6e3da)",
                paddingBottom: "14px",
                marginBottom: "24px",
                gap: "8px",
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ width: "22px", height: "22px", borderRadius: "6px", background: "#111622", display: "inline-block", flexShrink: 0 }} />
                <strong style={{ fontSize: "15px", letterSpacing: "-0.02em", color: "#111622", whiteSpace: "nowrap" }}>NovaPay Cloud</strong>
              </div>
              <div className="gc-hs-mock-nav-links" style={{ display: "flex", gap: "14px", fontSize: "13px", color: "#657082" }}>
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
                  fontWeight: 500,
                  letterSpacing: "-0.02em",
                  color: "#111622",
                  lineHeight: 1.15,
                  margin: "0 0 12px 0",
                  transition: "color 200ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                Programmable Treasury Infrastructure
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
                    borderRadius: "8px",
                    border: viewState === "improved" ? "1px solid #111622" : "1px solid #e6e3da",
                    background:
                      viewState === "improved"
                        ? "#111622"
                        : viewState === "original"
                        ? "#eae7dd"
                        : "#f7f5ed",
                    color: viewState === "improved" ? "#ffffff" : "#657082",
                    fontSize: "14px",
                    fontWeight: 500,
                    cursor: "pointer",
                    transition: "background-color 200ms cubic-bezier(0.22, 1, 0.36, 1), color 200ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms cubic-bezier(0.22, 1, 0.36, 1)",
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
                      className="gc-hs-pin"
                      style={{
                        position: "absolute",
                        ["--gc-px-d" as string]: `${issue.coords.x}%`,
                        ["--gc-py-d" as string]: `${issue.coords.y}%`,
                        ["--gc-px-t" as string]: `${issue.tabletCoords.x}%`,
                        ["--gc-py-t" as string]: `${issue.tabletCoords.y}%`,
                        ["--gc-px-m" as string]: `${issue.mobileCoords.x}%`,
                        ["--gc-py-m" as string]: `${issue.mobileCoords.y}%`,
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
                        fontSize: "12px",
                        fontWeight: 600,
                        fontVariantNumeric: "tabular-nums",
                        cursor: "pointer",
                        zIndex: 20,
                        transition: "transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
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
            fontVariantNumeric: "tabular-nums",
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
              <span style={{ fontSize: "12px", fontWeight: 500, color: "#657082" }}>
                UX quality score
              </span>
              <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "4px" }}>
                <strong style={{ fontSize: "32px", fontWeight: 500, color: currentScore >= 80 ? "#166534" : "#111622" }}>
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
                  fontWeight: 500,
                  background: viewState === "improved" ? "#f0fdf4" : "#f7f5ed",
                  color: viewState === "improved" ? "#166534" : "#b45309",
                  border: viewState === "improved" ? "1px solid #bbf7d0" : "1px solid #e6e3da",
                }}
              >
                {viewState === "improved" ? "Validated" : `${scoreDelta} pts potential`}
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
                <div style={{ display: "flex", justifyContent: "space-between", color: "#3c4453", marginBottom: "4px" }}>
                  <span>{cat.label}</span>
                  <span style={{ fontWeight: 500, color: cat.score >= 80 ? "#166534" : "#b45309" }}>{cat.score}%</span>
                </div>
                <div style={{ height: "4px", background: "#eae7dd", borderRadius: "4px", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${cat.score}%`,
                      background: cat.score >= 80 ? "#111622" : "#d97706",
                      borderRadius: "4px",
                      transition: "transform 250ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Selected Issue Detail Card */}
          <div
            style={{
              padding: "16px",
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
                  fontSize: "12px",
                  fontWeight: 500,
                  color: activeIssue.severity === "critical" ? "#b91c1c" : "#c2410c",
                }}
              >
                Issue #{activeIssue.id} · {activeIssue.category}
              </span>
              <span style={{ fontSize: "12px", color: "#657082" }}>Evidence pin</span>
            </div>

            <strong style={{ fontSize: "14px", fontWeight: 500, color: "#111622", lineHeight: 1.35 }}>
              {activeIssue.title}
            </strong>

            <p style={{ fontSize: "13px", color: "#3c4453", margin: 0, lineHeight: 1.45 }}>
              {activeIssue.explanation}
            </p>

            <div
              style={{
                background: "#ffffff",
                border: "1px solid var(--gc-warm-border, #e6e3da)",
                borderRadius: "8px",
                padding: "8px 12px",
                fontSize: "12px",
                color: "#3c4453",
                lineHeight: 1.45,
              }}
            >
              <strong style={{ display: "block", color: "#166534", marginBottom: "2px", fontSize: "12px", fontWeight: 500 }}>
                Suggested fix
              </strong>
              {activeIssue.suggestion}
            </div>

            <button
              type="button"
              onClick={() => setViewState(viewState === "improved" ? "audit" : "improved")}
              style={{
                marginTop: "4px",
                padding: "8px 12px",
                minHeight: "36px",
                borderRadius: "8px",
                border: viewState === "improved" ? "1px solid #d5d1c5" : "none",
                background: viewState === "improved" ? "#ffffff" : "#111622",
                color: viewState === "improved" ? "#111622" : "#ffffff",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
                transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {viewState === "improved" ? "← Revert to Audit" : "Apply 1-click fix (+8 pts) →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
