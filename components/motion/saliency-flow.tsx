"use client";

import { useState } from "react";

export function SaliencyFlowAnimation() {
  const [activeFocalPoint, setActiveFocalPoint] = useState<"cta" | "title" | "card">("cta");

  return (
    <div
      className="luxury-card"
      style={{
        padding: "20px",
        background: "radial-gradient(ellipse at top left, #ffffff 0%, #f4f8f5 100%)",
        position: "relative",
        overflow: "hidden",
      }}
      aria-label="Synthetic human eye-tracking saliency flow simulation"
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
        <div>
          <span style={{ fontSize: "11px", fontWeight: 700, letterSpacing: "0.06em", color: "#236249", textTransform: "uppercase" }}>
            Synthetic Attention Flow
          </span>
          <p style={{ margin: "2px 0 0", fontSize: "12px", color: "var(--muted)" }}>
            Simulating human visual fixation heat and scanpath sequencing
          </p>
        </div>
        <div style={{ display: "flex", gap: "6px" }}>
          {(["cta", "title", "card"] as const).map((point) => (
            <button
              key={point}
              type="button"
              onClick={() => setActiveFocalPoint(point)}
              style={{
                fontSize: "10px",
                fontWeight: 700,
                textTransform: "uppercase",
                padding: "3px 8px",
                borderRadius: "4px",
                border: "none",
                cursor: "pointer",
                background: activeFocalPoint === point ? "#236249" : "#e8ede9",
                color: activeFocalPoint === point ? "#ffffff" : "#4b5e55",
                transition: "all 0.2s ease",
              }}
            >
              {point}
            </button>
          ))}
        </div>
      </div>

      {/* Simulated Canvas Layout with Saliency Waves */}
      <div
        style={{
          position: "relative",
          background: "#ffffff",
          border: "1px solid var(--line)",
          borderRadius: "8px",
          padding: "24px 20px",
          minHeight: "180px",
          display: "flex",
          flexDirection: "column",
          gap: "16px",
        }}
      >
        {/* Title Focus */}
        <div style={{ position: "relative", display: "inline-block" }}>
          <div style={{ fontSize: "18px", fontWeight: 800, color: "#192721" }}>
            High-Performance Checkout
          </div>
          <div style={{ fontSize: "12px", color: "#61736b", marginTop: "4px" }}>
            Optimized for seamless conversions and frictionless mobile usability
          </div>

          {activeFocalPoint === "title" && (
            <div
              style={{
                position: "absolute",
                top: "50%",
                left: "40%",
                transform: "translate(-50%, -50%)",
                width: "90px",
                height: "90px",
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(249, 115, 22, 0.4) 0%, rgba(249, 115, 22, 0) 70%)",
                animation: "pulseGlow 2s infinite ease-in-out",
                pointerEvents: "none",
              }}
            />
          )}
        </div>

        {/* Primary Action Button Focus */}
        <div style={{ position: "relative", display: "inline-flex", alignItems: "center", alignSelf: "flex-start" }}>
          <button
            type="button"
            tabIndex={-1}
            style={{
              background: "#236249",
              color: "#ffffff",
              padding: "10px 22px",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "13px",
              border: "none",
              boxShadow: "0 4px 14px rgba(35, 98, 73, 0.25)",
              cursor: "default",
              position: "relative",
              zIndex: 2,
            }}
          >
            Complete Order ($49.00)
          </button>

          {/* Saliency Eye-Tracking Concentric Waves */}
          {activeFocalPoint === "cta" && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%, -50%)",
                  width: "120px",
                  height: "120px",
                  borderRadius: "50%",
                  background: "radial-gradient(circle, rgba(239, 68, 68, 0.45) 0%, rgba(239, 68, 68, 0) 70%)",
                  animation: "pulseGlow 1.8s infinite ease-in-out",
                  pointerEvents: "none",
                  zIndex: 1,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%, -50%)",
                  width: "160px",
                  height: "160px",
                  borderRadius: "50%",
                  border: "2px solid rgba(239, 68, 68, 0.35)",
                  animation: "ripplePulse 2.4s infinite cubic-bezier(0.16, 1, 0.3, 1)",
                  pointerEvents: "none",
                  zIndex: 0,
                }}
              />
            </>
          )}
        </div>

        {/* Feature Summary Card */}
        <div
          style={{
            position: "relative",
            background: "#f8faf8",
            border: "1px solid #e1e7e3",
            borderRadius: "6px",
            padding: "12px 14px",
            fontSize: "11px",
            color: "#4b5e55",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>✓ Guaranteed 256-bit SSL encryption</span>
          <span className="metric-mono" style={{ fontWeight: 700, color: "#236249" }}>
            99.98% Confidence
          </span>

          {activeFocalPoint === "card" && (
            <div
              style={{
                position: "absolute",
                inset: "-4px",
                borderRadius: "8px",
                border: "2px dashed #eab308",
                animation: "pulseGlow 2s infinite ease-in-out",
                pointerEvents: "none",
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
