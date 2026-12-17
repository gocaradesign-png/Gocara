"use client";

import React, { useState } from "react";
import { CheckIcon, ImageIcon } from "@/components/ui/icons";

interface WorkflowStep {
  step: number;
  label: string;
  headline: string;
  description: string;
  category: string;
}

const STEPS: WorkflowStep[] = [
  {
    step: 1,
    label: "Upload a Design",
    headline: "Ingest a screenshot, live URL, or Figma frame",
    description: "Drop a screen capture, scan a public URL across Desktop, Tablet, and Mobile, or connect a Figma frame.",
    category: "Input",
  },
  {
    step: 2,
    label: "Audit Scan",
    headline: "Evaluate visual craft and usability dimensions",
    description: "Gocara inspects color balance, contrast ratios, tap targets, hierarchy, spacing, alignment, typography, and readability.",
    category: "Audit",
  },
  {
    step: 3,
    label: "Pinned Evidence",
    headline: "Review coordinate pins and measured values",
    description: "Every issue maps to a numbered canvas pin, bounding box when detected, and measured CSS or luminance data.",
    category: "Evidence",
  },
  {
    step: 4,
    label: "Understand Impact",
    headline: "See why the issue creates user friction",
    description: "Plain-language rationale explains how weak contrast or tight spacing affects scanning speed and interaction clarity.",
    category: "Explain",
  },
  {
    step: 5,
    label: "Stage Fixes",
    headline: "Apply calibrated token updates before approving",
    description: "Stage non-destructive updates to fills, tap target sizes, and type scale, and inspect them live in Before / After.",
    category: "Improve",
  },
  {
    step: 6,
    label: "Manual Control",
    headline: "Adjust properties directly in the Editor",
    description: "Fine-tune element text, color, height, and typography on the shared design state with full undo support.",
    category: "Editor",
  },
  {
    step: 7,
    label: "Validate Lift",
    headline: "Verify the score change on the approved snapshot",
    description: "Re-audit the approved design to confirm resolved issues and measure exact UI and UX score deltas.",
    category: "Validate",
  },
  {
    step: 8,
    label: "Export Result",
    headline: "Generate code, sync Figma, or print certificate",
    description: "Export HTML, React, Next.js, Flutter, or Android code strictly from your validated snapshot, or sync changes to Figma.",
    category: "Export",
  },
];

export function WorkflowDemo() {
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
  const current = STEPS[activeStepIndex];

  const cardSurface: React.CSSProperties = {
    background: "#ffffff",
    border: "1px solid #e6e3da",
    borderRadius: "12px",
    padding: "20px",
  };

  return (
    <div
      style={{
        background: "#ffffff",
        border: "1px solid #e6e3da",
        borderRadius: "16px",
        padding: "24px",
        boxShadow: "0 1px 2px rgba(17, 22, 34, 0.04)",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {/* 8-STEP HORIZONTAL STEPPER */}
      <div
        role="tablist"
        aria-label="8-step Gocara workflow"
        className="workflow-stepper-bar"
        style={{
          marginBottom: "24px",
        }}
      >
        {STEPS.map((s, idx) => {
          const isActive = idx === activeStepIndex;
          return (
            <button
              key={s.step}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveStepIndex(idx)}
              className="workflow-step-btn"
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                padding: "10px 10px",
                borderRadius: "8px",
                border: isActive ? "1px solid #111622" : "1px solid #e6e3da",
                background: isActive ? "#111622" : "#fcfbf7",
                color: isActive ? "#ffffff" : "#3c4453",
                cursor: "pointer",
                textAlign: "left",
                transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontFamily: "var(--gc-font-mono)",
                  fontSize: "12px",
                  fontWeight: 500,
                  color: isActive ? "#ccf381" : "#657082",
                  marginBottom: "4px",
                }}
              >
                0{s.step}
              </span>
              <strong style={{ fontSize: "12px", fontWeight: 500, lineHeight: 1.3, color: isActive ? "#ffffff" : "#111622" }}>
                {s.label}
              </strong>
            </button>
          );
        })}
      </div>

      {/* ACTIVE STEP HIGHLIGHT DISPLAY */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.1fr 0.9fr",
          gap: "32px",
          alignItems: "center",
          background: "#fcfbf7",
          border: "1px solid #e6e3da",
          borderRadius: "12px",
          padding: "24px",
        }}
        className="workflow-demo-grid"
      >
        {/* Left Column: Interactive Product State Simulation */}
        <div>
          {activeStepIndex === 0 && (
            <div style={cardSurface}>
              <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
                <span style={{ background: "#edf5ef", border: "1px solid #c5decb", color: "#166534", padding: "4px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: 500 }}>Screenshot</span>
                <span style={{ background: "#f7f5ed", border: "1px solid #e6e3da", color: "#657082", padding: "4px 10px", borderRadius: "6px", fontSize: "12px" }}>Website URL</span>
                <span style={{ background: "#f7f5ed", border: "1px solid #e6e3da", color: "#657082", padding: "4px 10px", borderRadius: "6px", fontSize: "12px" }}>Figma Frame</span>
              </div>
              <div style={{ border: "1px dashed #d5d1c5", borderRadius: "8px", padding: "28px 20px", textAlign: "center", background: "#fcfbf7", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
                <span style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#ffffff", border: "1px solid #e6e3da", display: "grid", placeItems: "center", color: "#111622" }}>
                  <ImageIcon size={18} />
                </span>
                <strong style={{ display: "block", fontSize: "14px", fontWeight: 500, color: "#111622" }}>checkout-page.png</strong>
                <span style={{ fontFamily: "var(--gc-font-mono)", fontSize: "12px", color: "#166534" }}>1.8 MB · 1440×900 px</span>
              </div>
            </div>
          )}

          {activeStepIndex === 1 && (
            <div style={cardSurface}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <strong style={{ fontSize: "14px", fontWeight: 500, color: "#111622" }}>Evaluated UX &amp; UI checks</strong>
                <span style={{ fontSize: "12px", color: "#166534", fontWeight: 500 }}>Complete</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                {["Color Contrast", "Tap Targets", "Visual Hierarchy", "Spacing & Grid", "Typography", "Grouping", "Readability", "CTA Clarity"].map((p) => (
                  <div key={p} style={{ background: "#fcfbf7", padding: "8px 12px", borderRadius: "6px", fontSize: "12px", display: "flex", alignItems: "center", gap: "8px", border: "1px solid #e6e3da", color: "#111622" }}>
                    <span style={{ color: "#166534", display: "inline-flex" }}><CheckIcon size={14} /></span>
                    <span>{p}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeStepIndex === 2 && (
            <div style={cardSurface}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "12px", fontSize: "12px" }}>
                <span style={{ fontWeight: 500, color: "#b91c1c" }}>3 friction points detected</span>
                <span style={{ color: "#657082", fontFamily: "var(--gc-font-mono)" }}>x: 412, y: 680</span>
              </div>
              <div style={{ background: "#fcfbf7", border: "1px solid #fecaca", borderRadius: "8px", padding: "12px", marginBottom: "8px" }}>
                <span style={{ background: "#fef2f2", color: "#b91c1c", fontSize: "12px", fontWeight: 500, padding: "2px 8px", borderRadius: "4px" }}>Pin #1 · Contrast</span>
                <div style={{ fontSize: "14px", fontWeight: 500, color: "#111622", marginTop: "8px" }}>CTA contrast ratio 2.8:1</div>
                <div style={{ fontSize: "12px", color: "#657082", marginTop: "4px", fontFamily: "var(--gc-font-mono)" }}>Fill: #334155 · Threshold: 4.5:1</div>
              </div>
              <div style={{ background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "8px", padding: "12px", fontSize: "13px", color: "#3c4453" }}>
                Pin #2 · Mobile tap target: 32px height (below 44px minimum)
              </div>
            </div>
          )}

          {activeStepIndex === 3 && (
            <div style={cardSurface}>
              <div style={{ fontSize: "12px", fontWeight: 500, color: "#657082", marginBottom: "6px" }}>
                Usability rationale
              </div>
              <h4 style={{ fontSize: "16px", fontWeight: 500, color: "#111622", margin: "0 0 8px 0" }}>
                Why low CTA contrast creates hesitation
              </h4>
              <p style={{ fontSize: "13px", color: "#3c4453", lineHeight: 1.55, margin: "0 0 12px 0" }}>
                At 2.8:1, primary button labels blend into adjacent controls. Increasing luminance separation helps users identify the main action immediately.
              </p>
              <div style={{ background: "#f7f5ed", padding: "10px 12px", borderRadius: "8px", borderLeft: "3px solid #166534", fontSize: "12px", color: "#111622" }}>
                Target: 4.5:1+ WCAG AA contrast with clear hierarchy over secondary actions
              </div>
            </div>
          )}

          {activeStepIndex === 4 && (
            <div style={cardSurface}>
              <div style={{ fontSize: "12px", fontWeight: 500, color: "#111622", marginBottom: "12px" }}>
                Actual change (Before → After)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", fontFamily: "var(--gc-font-mono)" }}>
                <div style={{ background: "#fcfbf7", padding: "12px", borderRadius: "8px", border: "1px solid #e6e3da" }}>
                  <span style={{ fontSize: "12px", color: "#b91c1c", fontWeight: 500 }}>Before</span>
                  <div style={{ fontSize: "12px", color: "#3c4453", marginTop: "6px" }}>fill: #334155</div>
                  <div style={{ fontSize: "12px", color: "#3c4453" }}>height: 34px</div>
                  <div style={{ fontSize: "12px", color: "#3c4453" }}>contrast: 2.8:1</div>
                </div>
                <div style={{ background: "#edf5ef", padding: "12px", borderRadius: "8px", border: "1px solid #c5decb" }}>
                  <span style={{ fontSize: "12px", color: "#166534", fontWeight: 500 }}>After</span>
                  <div style={{ fontSize: "12px", color: "#166534", marginTop: "6px" }}>fill: #111622</div>
                  <div style={{ fontSize: "12px", color: "#166534" }}>height: 48px</div>
                  <div style={{ fontSize: "12px", color: "#166534" }}>contrast: 16.4:1</div>
                </div>
              </div>
            </div>
          )}

          {activeStepIndex === 5 && (
            <div style={cardSurface}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <strong style={{ fontSize: "14px", fontWeight: 500, color: "#111622" }}>Manual editor</strong>
                <span style={{ fontSize: "12px", color: "#166534", background: "#edf5ef", border: "1px solid #c5decb", padding: "2px 8px", borderRadius: "4px" }}>Shared state</span>
              </div>
              <div style={{ background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "8px", padding: "12px", marginBottom: "12px", fontFamily: "var(--gc-font-mono)", fontSize: "12px" }}>
                <div style={{ display: "flex", gap: "12px", alignItems: "center", marginBottom: "6px" }}>
                  <span style={{ color: "#657082", width: "68px" }}>Fill</span>
                  <span style={{ background: "#111622", width: "14px", height: "14px", borderRadius: "4px", display: "inline-block" }} />
                  <code style={{ color: "#111622" }}>#111622</code>
                </div>
                <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                  <span style={{ color: "#657082", width: "68px" }}>Height</span>
                  <code style={{ color: "#111622" }}>48px</code>
                </div>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <span style={{ background: "#111622", color: "#ffffff", padding: "6px 12px", borderRadius: "6px", fontSize: "12px", fontWeight: 500 }}>Apply fix</span>
                <span style={{ background: "#f7f5ed", border: "1px solid #e6e3da", color: "#111622", padding: "6px 12px", borderRadius: "6px", fontSize: "12px" }}>Edit property</span>
              </div>
            </div>
          )}

          {activeStepIndex === 6 && (
            <div style={{ ...cardSurface, textAlign: "center" }}>
              <span style={{ fontSize: "12px", fontWeight: 500, color: "#166534" }}>
                Approved snapshot validated
              </span>
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "20px", margin: "16px 0" }}>
                <div>
                  <div style={{ fontSize: "12px", color: "#657082" }}>Baseline</div>
                  <div style={{ fontSize: "28px", fontWeight: 500, color: "#657082" }}>62</div>
                </div>
                <div style={{ fontSize: "20px", color: "#166534" }}>→</div>
                <div>
                  <div style={{ fontSize: "12px", color: "#166534", fontWeight: 500 }}>Validated</div>
                  <div style={{ fontSize: "32px", fontWeight: 500, color: "#166534" }}>86</div>
                </div>
              </div>
              <div style={{ display: "inline-block", background: "#edf5ef", border: "1px solid #c5decb", padding: "4px 12px", borderRadius: "6px", color: "#166534", fontSize: "12px", fontWeight: 500 }}>
                +24 pts verified lift
              </div>
            </div>
          )}

          {activeStepIndex === 7 && (
            <div style={cardSurface}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
                <span style={{ fontSize: "12px", fontWeight: 500, color: "#166534" }}>Validated export bundle</span>
                <span style={{ fontSize: "12px", color: "#657082" }}>React + Tailwind</span>
              </div>
              <pre style={{ margin: "0 0 12px 0", padding: "12px", background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "8px", fontSize: "12px", color: "#111622", overflowX: "auto", fontFamily: "var(--gc-font-mono)" }}>
{`<button className="min-h-12 px-6 bg-[#111622]
  text-white font-medium rounded-lg">
  Start Integration
</button>`}
              </pre>
              <div style={{ display: "flex", gap: "8px", fontSize: "12px", flexWrap: "wrap" }}>
                <span style={{ background: "#f7f5ed", padding: "4px 8px", borderRadius: "4px", border: "1px solid #e6e3da", color: "#111622", fontFamily: "var(--gc-font-mono)" }}>Sync code: GOC842</span>
                <span style={{ background: "#f7f5ed", padding: "4px 8px", borderRadius: "4px", border: "1px solid #e6e3da", color: "#111622" }}>Audit Certificate</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Step Explanation & Controls */}
        <div>
          <span
            style={{
              display: "inline-block",
              fontFamily: "var(--gc-font-mono)",
              fontSize: "12px",
              fontWeight: 500,
              color: "#166534",
              marginBottom: "8px",
            }}
          >
            Step 0{current.step} of 08 · {current.category}
          </span>
          <h3 style={{ fontSize: "22px", fontWeight: 500, color: "#111622", lineHeight: 1.25, margin: "0 0 12px 0" }}>
            {current.headline}
          </h3>
          <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: 1.6, margin: "0 0 24px 0" }}>
            {current.description}
          </p>

          <div style={{ display: "flex", gap: "12px" }}>
            <button
              type="button"
              disabled={activeStepIndex === 0}
              onClick={() => setActiveStepIndex((prev) => Math.max(0, prev - 1))}
              style={{
                padding: "8px 16px",
                minHeight: "36px",
                borderRadius: "8px",
                border: "1px solid #e6e3da",
                background: "#ffffff",
                color: activeStepIndex === 0 ? "#94a3b8" : "#111622",
                fontSize: "13px",
                fontWeight: 500,
                cursor: activeStepIndex === 0 ? "not-allowed" : "pointer",
              }}
            >
              ← Previous
            </button>
            <button
              type="button"
              disabled={activeStepIndex === STEPS.length - 1}
              onClick={() => setActiveStepIndex((prev) => Math.min(STEPS.length - 1, prev + 1))}
              style={{
                padding: "8px 16px",
                minHeight: "36px",
                borderRadius: "8px",
                border: "none",
                background: activeStepIndex === STEPS.length - 1 ? "#e6e3da" : "#111622",
                color: activeStepIndex === STEPS.length - 1 ? "#657082" : "#ffffff",
                fontSize: "13px",
                fontWeight: 500,
                cursor: activeStepIndex === STEPS.length - 1 ? "not-allowed" : "pointer",
              }}
            >
              Next step →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
