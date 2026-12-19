"use client";

import { useEffect, useState } from "react";

export function DesigningInProgressAnimation() {
  const [activeStep, setActiveStep] = useState<0 | 1 | 2>(0);
  const [score, setScore] = useState(72);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveStep((prev) => {
        const next = ((prev + 1) % 3) as 0 | 1 | 2;
        if (next === 0) setScore(72);
        else if (next === 1) setScore(80);
        else setScore(88);
        return next;
      });
    }, 2800);
    return () => clearInterval(timer);
  }, []);

  return (
    <div
      className="luxury-card overflow-hidden"
      style={{
        background: "#ffffff",
        padding: "24px",
        position: "relative",
      }}
      aria-label="Designing in progress simulation"
    >
      {/* Header with audit state */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: "#166534",
            }}
          />
          <span style={{ fontSize: "12px", fontWeight: 500, color: "#166534" }}>
            Live audit &amp; token update
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{ fontSize: "12px", color: "var(--muted)" }}>UX score</span>
          <span
            className="metric-mono"
            style={{
              fontSize: "13px",
              fontWeight: 600,
              color: score >= 85 ? "#166534" : "#b45309",
              background: score >= 85 ? "#edf5ef" : "#fef3c7",
              border: score >= 85 ? "1px solid #c5decb" : "1px solid #fde68a",
              padding: "2px 8px",
              borderRadius: "6px",
              transition: "background-color 250ms ease, color 250ms ease",
            }}
          >
            {score}/100
          </span>
        </div>
      </div>

      {/* SVG Canvas Workspace */}
      <div
        style={{
          position: "relative",
          background: "#fcfbf7",
          border: "1px solid var(--line)",
          borderRadius: "8px",
          padding: "20px",
          overflow: "hidden",
          minHeight: "220px",
        }}
      >
        {/* Subtle Scanner Line */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            height: "1px",
            background: "rgba(22, 101, 52, 0.35)",
            animation: "scanBeam 3.6s infinite ease-in-out",
            zIndex: 10,
            pointerEvents: "none",
          }}
        />

        {/* Mock UI Frame being audited */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px", position: "relative" }}>
          {/* Mock Navigation / Brand */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f0f3f1", paddingBottom: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: "16px", height: "16px", borderRadius: "4px", background: "#236249" }} />
              <div style={{ width: "64px", height: "10px", borderRadius: "3px", background: "#e2e8e4" }} />
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              <div style={{ width: "36px", height: "8px", borderRadius: "3px", background: "#eef2ef" }} />
              <div style={{ width: "36px", height: "8px", borderRadius: "3px", background: "#eef2ef" }} />
            </div>
          </div>

          {/* Heading Node with inspection badge */}
          <div style={{ position: "relative" }}>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#192721" }}>
              Enterprise Design Systems
            </div>
            <div style={{ width: "70%", height: "8px", borderRadius: "3px", background: "#e2e8e4", marginTop: "6px" }} />
          </div>

          {/* Interactive CTA Button Node being repaired */}
          <div
            style={{
              marginTop: "8px",
              padding: "12px",
              borderRadius: "8px",
              border: activeStep === 0
                ? "1.5px dashed #ef4444"
                : "1.5px solid #22c55e",
              background: activeStep === 0 ? "rgba(254, 242, 242, 0.5)" : "rgba(240, 253, 244, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              transition: "background-color 300ms cubic-bezier(0.22, 1, 0.36, 1), border-color 300ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                type="button"
                tabIndex={-1}
                style={{
                  background: activeStep === 0 ? "#789184" : "#111622",
                  color: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 500,
                  padding: activeStep === 0 ? "6px 12px" : "8px 16px",
                  borderRadius: "6px",
                  border: "none",
                  transition: "background-color 300ms ease",
                  cursor: "default",
                }}
              >
                {activeStep === 0 ? "Get Started" : "Get Started Free →"}
              </button>

              <span style={{ fontSize: "11px", color: activeStep === 0 ? "#991b1b" : "#166534", fontWeight: 600 }}>
                {activeStep === 0 ? "Low Touch Envelope (30px)" : "Expanded Tap Target (48px) ✓"}
              </span>
            </div>

            <span
              style={{
                fontSize: "10px",
                fontWeight: 700,
                textTransform: "uppercase",
                padding: "2px 6px",
                borderRadius: "4px",
                background: activeStep === 0 ? "#fee2e2" : "#dcfce7",
                color: activeStep === 0 ? "#b91c1c" : "#15803d",
              }}
            >
              {activeStep === 0 ? "Friction #10:20" : "WCAG AAA Verified"}
            </span>
          </div>

          {/* AI Inspection Cursor */}
          <div
            style={{
              position: "absolute",
              top: activeStep === 0 ? "130px" : activeStep === 1 ? "140px" : "140px",
              left: activeStep === 0 ? "40px" : activeStep === 1 ? "180px" : "260px",
              transition: "all 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
              pointerEvents: "none",
              zIndex: 20,
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d="M4 4L11 20L14 13L21 10L4 4Z" fill="#192721" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </div>
            <div
              style={{
                position: "absolute",
                top: activeStep === 0 ? "148px" : "158px",
                left: activeStep === 0 ? "55px" : activeStep === 1 ? "195px" : "275px",
                background: "#192721",
                color: "#ffffff",
                fontSize: "9px",
                fontFamily: "monospace",
                padding: "2px 6px",
                borderRadius: "3px",
                whiteSpace: "nowrap",
                transition: "all 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
                zIndex: 20,
              }}
            >
              {activeStep === 0 ? "Inspecting Node" : activeStep === 1 ? "Applying Fix" : "Auto-Layout Synced"}
            </div>
          </div>
        </div>
      </div>
  );
}
