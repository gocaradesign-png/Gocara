"use client";

import { useState } from "react";

export function FrictionFixMorphAnimation() {
  const [isFixed, setIsFixed] = useState(false);

  return (
    <div
      className="luxury-card"
      style={{
        padding: "20px",
        background: isFixed
          ? "linear-gradient(135deg, #ffffff 0%, #f0fdf4 100%)"
          : "linear-gradient(135deg, #ffffff 0%, #fef2f2 100%)",
        transition: "background 0.5s ease",
      }}
      aria-label="Friction-to-fix morphing feedback simulation"
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
        <div>
          <span style={{ fontSize: "11px", fontWeight: 700, letterSpacing: "0.06em", color: isFixed ? "#166534" : "#991b1b", textTransform: "uppercase" }}>
            {isFixed ? "✓ Optimization Applied" : "⚠ Visual Friction Detected"}
          </span>
          <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
            1-Click automated remediation with Auto-Layout preservation
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsFixed((v) => !v)}
          className={`button ${isFixed ? "button-primary" : "button-secondary"}`}
          style={{ padding: "6px 14px", fontSize: "12px" }}
        >
          {isFixed ? "Revert to Friction" : "Apply 1-Click Fix"}
        </button>
      </div>

      <div
        style={{
          background: "#ffffff",
          border: `1.5px solid ${isFixed ? "#22c55e" : "#ef4444"}`,
          borderRadius: "10px",
          padding: "20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          boxShadow: isFixed ? "0 8px 24px rgba(34, 197, 94, 0.12)" : "0 4px 12px rgba(239, 68, 68, 0.08)",
          transition: "all 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              background: isFixed ? "#dcfce7" : "#fee2e2",
              color: isFixed ? "#15803d" : "#b91c1c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "18px",
              fontWeight: 800,
              transition: "all 0.4s ease",
            }}
          >
            {isFixed ? "✓" : "!"}
          </div>

          <div>
            <div style={{ fontSize: "14px", fontWeight: 700, color: "#192721" }}>
              {isFixed ? "Accessible Touch Target Envelope" : "Inadequate Mobile Touch Target"}
            </div>
            <div style={{ fontSize: "12px", color: "#61736b", marginTop: "2px" }}>
              {isFixed
                ? "Height expanded to 48px · Contrast boosted to 4.9:1 (WCAG AAA compliant)"
                : "Height is only 28px (violates 44px min envelope) · Contrast is 2.1:1"}
            </div>
          </div>
        </div>

        <div style={{ textAlign: "right" }}>
          <span
            className="metric-mono"
            style={{
              fontSize: "14px",
              fontWeight: 800,
              color: isFixed ? "#166534" : "#991b1b",
              background: isFixed ? "#dcfce7" : "#fee2e2",
              padding: "4px 10px",
              borderRadius: "4px",
            }}
          >
            {isFixed ? "WCAG AAA · 48px" : "FAIL · 28px"}
          </span>
        </div>
      </div>
    </div>
  );
}
