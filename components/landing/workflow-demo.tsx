"use client";

import React, { useState } from "react";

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
    headline: "Ingest any screenshot, live URL, or Figma frame",
    description: "Start without complex harness setups. Drop an image, paste a staging URL with multi-viewport capture, or connect your Figma canvas.",
    category: "INGESTION",
  },
  {
    step: 2,
    label: "Gocara Analyzes It",
    headline: "Deep audit across 8 core UX dimensions",
    description: "Gocara's intelligence engine evaluates color contrast, tap targets, visual hierarchy, spacing, alignment, typography, and cognitive attention flow.",
    category: "AI AUDIT",
  },
  {
    step: 3,
    label: "Issues With Evidence",
    headline: "Pinpoint exact coordinate markers & CSS violations",
    description: "No vague advice. Every friction point receives a numbered canvas pin, bounding box coordinates, and measured contrast and sizing metrics.",
    category: "EVIDENCE",
  },
  {
    step: 4,
    label: "AI Explains Impact",
    headline: "Understand why the issue hurts user experience",
    description: "Plain-language rationale connects visual friction to cognitive ergonomics, explaining how low contrast or cramped spacing degrades conversion velocity.",
    category: "EXPLAIN",
  },
  {
    step: 5,
    label: "AI Proposes Fixes",
    headline: "Calibrated improvements ready for review",
    description: "Receive non-destructive property modifications: auto-computed WCAG AAA color adjustments, expanded 48px touch envelopes, and typography scales.",
    category: "IMPROVE",
  },
  {
    step: 6,
    label: "Designer Edits & Approves",
    headline: "Stay in full creative control inside the Editor",
    description: "You decide what to change. Review AI recommendations, fine-tune properties directly on the live canvas, or accept 1-click fixes with full undo/redo.",
    category: "EDIT",
  },
  {
    step: 7,
    label: "Re-Audit Measures Lift",
    headline: "Quantify the exact UX score improvement",
    description: "Re-audit the modified canvas to verify resolved frictions and watch your score lift from baseline (62) to optimal fidelity (86) with +24 net points.",
    category: "VALIDATE",
  },
  {
    step: 8,
    label: "Export Final Result",
    headline: "Deterministic React code, Figma sync & certificates",
    description: "Export clean React TSX components with Tailwind utility classes, sync approved changes back to Figma via plugin, or print an executive PDF certificate.",
    category: "EXPORT",
  },
];

export function WorkflowDemo() {
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
  const current = STEPS[activeStepIndex];

  return (
    <div
      style={{
        background: "#0c1322",
        border: "1px solid rgba(255, 255, 255, 0.1)",
        borderRadius: "20px",
        padding: "32px",
        boxShadow: "0 24px 64px rgba(0, 0, 0, 0.6)",
      }}
    >
      {/* 8-STEP HORIZONTAL STEPPER */}
      <div
        role="tablist"
        aria-label="8-step Gocara workflow"
        className="workflow-stepper-bar"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(8, minmax(110px, 1fr))",
          gap: "8px",
          marginBottom: "32px",
          overflowX: "auto",
          paddingBottom: "8px",
          WebkitOverflowScrolling: "touch",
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
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                padding: "10px 12px",
                borderRadius: "10px",
                border: isActive ? "1px solid #10b981" : "1px solid rgba(255, 255, 255, 0.08)",
                background: isActive ? "rgba(16, 185, 129, 0.14)" : "rgba(255, 255, 255, 0.03)",
                color: isActive ? "#ffffff" : "#94a3b8",
                cursor: "pointer",
                textAlign: "left",
                transition: "all 0.15s ease",
                minWidth: "110px",
              }}
            >
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 800,
                  color: isActive ? "#10b981" : "#64748b",
                  marginBottom: "4px",
                }}
              >
                0{s.step}
              </span>
              <strong style={{ fontSize: "12px", lineHeight: 1.25, color: isActive ? "#ffffff" : "#cbd5e1" }}>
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
          gap: "36px",
          alignItems: "center",
          background: "#080d18",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          borderRadius: "16px",
          padding: "32px",
        }}
        className="workflow-demo-grid"
      >
        {/* Left Column: Interactive Product State Simulation */}
        <div>
          {/* STEP 1: UPLOAD */}
          {activeStepIndex === 0 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "24px" }}>
              <div style={{ display: "flex", gap: "10px", marginBottom: "16px" }}>
                <span style={{ background: "rgba(16,185,129,0.2)", color: "#10b981", padding: "4px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: 700 }}>✓ Screenshot</span>
                <span style={{ background: "rgba(255,255,255,0.06)", color: "#94a3b8", padding: "4px 10px", borderRadius: "6px", fontSize: "12px" }}>Website URL</span>
                <span style={{ background: "rgba(255,255,255,0.06)", color: "#94a3b8", padding: "4px 10px", borderRadius: "6px", fontSize: "12px" }}>Figma Frame</span>
              </div>
              <div style={{ border: "2px dashed rgba(16, 185, 129, 0.4)", borderRadius: "10px", padding: "32px", textAlign: "center", background: "#0a101d" }}>
                <div style={{ fontSize: "28px", marginBottom: "8px" }}>📸</div>
                <strong style={{ display: "block", fontSize: "15px", color: "#ffffff", marginBottom: "4px" }}>checkout-page.png</strong>
                <span style={{ fontSize: "13px", color: "#10b981" }}>1.8 MB · 1440×900 px · High-DPI Lossless Ready</span>
              </div>
            </div>
          )}

          {/* STEP 2: AI AUDIT */}
          {activeStepIndex === 1 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "24px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <strong style={{ fontSize: "14px", color: "#ffffff" }}>Scanning 8 UX Pillars...</strong>
                <span style={{ fontSize: "12px", color: "#10b981", fontWeight: 700 }}>100% COMPLETE</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                {["Color Contrast (WCAG 2.1)", "Tap Target Dimensions", "Visual Hierarchy Scale", "Spacing & Grid Alignment", "Cognitive Saliency Flow", "Typography Readability", "Interactive affordance", "Device Ergonomics"].map((p) => (
                  <div key={p} style={{ background: "#090d16", padding: "8px 12px", borderRadius: "6px", fontSize: "12px", display: "flex", alignItems: "center", gap: "8px", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <span style={{ color: "#10b981" }}>✓</span>
                    <span style={{ color: "#cbd5e1" }}>{p}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 3: ISSUES WITH EVIDENCE */}
          {activeStepIndex === 2 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "12px" }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#f87171" }}>3 Critical Frictions Detected</span>
                <span style={{ fontSize: "12px", color: "#94a3b8" }}>Canvas X:412 Y:680</span>
              </div>
              <div style={{ background: "#090d16", border: "1px solid rgba(239, 68, 68, 0.4)", borderRadius: "8px", padding: "14px", marginBottom: "10px" }}>
                <span style={{ background: "rgba(239, 68, 68, 0.2)", color: "#fca5a5", fontSize: "11px", fontWeight: 800, padding: "2px 6px", borderRadius: "4px" }}>PIN #1 · ACCESSIBILITY</span>
                <div style={{ fontSize: "14px", fontWeight: 700, color: "#ffffff", marginTop: "6px" }}>CTA Contrast Ratio 2.8:1</div>
                <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>Background: #0f172a | Text: #64748b (Threshold: 4.5:1)</div>
              </div>
              <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px", fontSize: "13px", color: "#cbd5e1" }}>
                PIN #2 · Mobile Tap Target: 32px height (Fails 44px min touch envelope)
              </div>
            </div>
          )}

          {/* STEP 4: EXPLAIN */}
          {activeStepIndex === 3 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "22px" }}>
              <div style={{ fontSize: "12px", fontWeight: 800, color: "#38bdf8", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
                Cognitive Ergonomics Rationale
              </div>
              <h4 style={{ fontSize: "16px", color: "#ffffff", margin: "0 0 10px 0" }}>
                Why Low CTA Contrast Hurts Conversion
              </h4>
              <p style={{ fontSize: "13px", color: "#cbd5e1", lineHeight: 1.6, margin: "0 0 14px 0" }}>
                Human visual saliency follows luminance contrast. At 2.8:1, the button fails the pre-attentive perception threshold. Users spend 2.4× longer scanning before locating the conversion trigger.
              </p>
              <div style={{ background: "#090d16", padding: "10px 14px", borderRadius: "8px", borderLeft: "3px solid #38bdf8", fontSize: "12px", color: "#bae6fd" }}>
                Impact: Elevating luminance contrast increases first-time action engagement by +28%.
              </div>
            </div>
          )}

          {/* STEP 5: PROPOSE FIXES */}
          {activeStepIndex === 4 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "20px" }}>
              <div style={{ fontSize: "12px", fontWeight: 700, color: "#10b981", marginBottom: "12px" }}>
                AI Suggested Design Mutations:
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <div style={{ background: "#090d16", padding: "12px", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <span style={{ fontSize: "11px", color: "#f87171", fontWeight: 700 }}>BEFORE (FAILING)</span>
                  <div style={{ fontSize: "13px", color: "#94a3b8", marginTop: "4px" }}>fill: #334155</div>
                  <div style={{ fontSize: "13px", color: "#94a3b8" }}>height: 34px</div>
                  <div style={{ fontSize: "13px", color: "#94a3b8" }}>contrast: 2.8:1</div>
                </div>
                <div style={{ background: "rgba(16, 185, 129, 0.1)", padding: "12px", borderRadius: "8px", border: "1px solid rgba(16, 185, 129, 0.3)" }}>
                  <span style={{ fontSize: "11px", color: "#10b981", fontWeight: 700 }}>PROPOSED (WCAG AAA)</span>
                  <div style={{ fontSize: "13px", color: "#6ee7b7", marginTop: "4px" }}>fill: #10b981</div>
                  <div style={{ fontSize: "13px", color: "#6ee7b7" }}>height: 48px</div>
                  <div style={{ fontSize: "13px", color: "#6ee7b7" }}>contrast: 8.4:1</div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 6: DESIGNER EDITS */}
          {activeStepIndex === 5 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                <strong style={{ fontSize: "14px", color: "#ffffff" }}>Gocara Editor Canvas</strong>
                <span style={{ fontSize: "12px", color: "#34d399", background: "rgba(16,185,129,0.15)", padding: "2px 8px", borderRadius: "4px" }}>Designer in Control</span>
              </div>
              <div style={{ background: "#090d16", borderRadius: "8px", padding: "14px", marginBottom: "12px" }}>
                <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "8px" }}>
                  <span style={{ fontSize: "12px", color: "#94a3b8", width: "70px" }}>Color:</span>
                  <span style={{ background: "#10b981", width: "16px", height: "16px", borderRadius: "4px", display: "inline-block" }} />
                  <code style={{ fontSize: "12px", color: "#ffffff" }}>#10b981</code>
                </div>
                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                  <span style={{ fontSize: "12px", color: "#94a3b8", width: "70px" }}>Padding:</span>
                  <code style={{ fontSize: "12px", color: "#ffffff" }}>14px 24px (48px envelope)</code>
                </div>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button type="button" style={{ background: "#10b981", border: "none", color: "#ffffff", padding: "6px 14px", borderRadius: "6px", fontSize: "12px", fontWeight: 700 }}>✓ Accept Fix</button>
                <button type="button" style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.1)", color: "#cbd5e1", padding: "6px 14px", borderRadius: "6px", fontSize: "12px" }}>Fine-tune</button>
                <button type="button" style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: "12px" }}>Reject</button>
              </div>
            </div>
          )}

          {/* STEP 7: RE-AUDIT */}
          {activeStepIndex === 6 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "24px", textAlign: "center" }}>
              <span style={{ fontSize: "12px", fontWeight: 800, color: "#10b981", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Re-Audit Verification
              </span>
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "20px", margin: "16px 0" }}>
                <div>
                  <div style={{ fontSize: "11px", color: "#94a3b8" }}>BASELINE SCORE</div>
                  <div style={{ fontSize: "28px", fontWeight: 800, color: "#64748b" }}>62</div>
                </div>
                <div style={{ fontSize: "24px", color: "#10b981" }}>→</div>
                <div>
                  <div style={{ fontSize: "11px", color: "#10b981", fontWeight: 700 }}>NEW VERIFIED SCORE</div>
                  <div style={{ fontSize: "36px", fontWeight: 800, color: "#10b981" }}>86</div>
                </div>
              </div>
              <div style={{ display: "inline-block", background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)", padding: "4px 14px", borderRadius: "999px", color: "#34d399", fontSize: "13px", fontWeight: 700 }}>
                +24 Points Lift · WCAG AAA Compliance Passed
              </div>
            </div>
          )}

          {/* STEP 8: EXPORT */}
          {activeStepIndex === 7 && (
            <div style={{ background: "#0f172a", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#10b981" }}>Ready for Engineering Handoff</span>
                <span style={{ fontSize: "12px", color: "#cbd5e1" }}>React 19 + Tailwind CSS</span>
              </div>
              <pre style={{ margin: "0 0 12px 0", padding: "12px", background: "#090d16", borderRadius: "8px", fontSize: "11px", color: "#93c5fd", overflowX: "auto", fontFamily: "monospace" }}>
{`<button className="min-h-[48px] px-6 bg-emerald-500
  text-white font-bold rounded-xl shadow-lg">
  Start Integration →
</button>`}
              </pre>
              <div style={{ display: "flex", gap: "10px", fontSize: "12px" }}>
                <span style={{ background: "#111827", padding: "4px 8px", borderRadius: "4px", border: "1px solid rgba(255,255,255,0.1)", color: "#cbd5e1" }}>❖ Sync Code: GOC842</span>
                <span style={{ background: "#111827", padding: "4px 8px", borderRadius: "4px", border: "1px solid rgba(255,255,255,0.1)", color: "#cbd5e1" }}>🖨 PDF Certificate</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Step Explanation & Controls */}
        <div>
          <span
            style={{
              display: "inline-block",
              fontSize: "11px",
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#10b981",
              marginBottom: "8px",
            }}
          >
            STAGE 0{current.step} OF 08 · {current.category}
          </span>
          <h3 style={{ fontSize: "24px", fontWeight: 800, color: "#ffffff", lineHeight: 1.25, margin: "0 0 12px 0" }}>
            {current.headline}
          </h3>
          <p style={{ fontSize: "15px", color: "#cbd5e1", lineHeight: 1.6, margin: "0 0 24px 0" }}>
            {current.description}
          </p>

          <div style={{ display: "flex", gap: "10px" }}>
            <button
              type="button"
              disabled={activeStepIndex === 0}
              onClick={() => setActiveStepIndex((prev) => Math.max(0, prev - 1))}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                background: "transparent",
                color: activeStepIndex === 0 ? "#475569" : "#cbd5e1",
                fontSize: "13px",
                fontWeight: 600,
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
                padding: "8px 18px",
                borderRadius: "8px",
                border: "none",
                background: "#10b981",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: 700,
                cursor: activeStepIndex === STEPS.length - 1 ? "not-allowed" : "pointer",
              }}
            >
              Next: Step 0{Math.min(8, activeStepIndex + 2)} →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
