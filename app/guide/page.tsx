"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { GUIDE_STEPS } from "@/lib/guide/guide-content";
import { DesigningInProgressAnimation } from "@/components/motion/designing-in-progress";
import { SaliencyFlowAnimation } from "@/components/motion/saliency-flow";
import { FrictionFixMorphAnimation } from "@/components/motion/friction-fix-morph";

export default function GuidePage() {
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const currentStep = GUIDE_STEPS[selectedStepIndex] || GUIDE_STEPS[0];

  return (
    <AppShell currentPage="Guide">
      <main className="workspace-content" style={{ maxWidth: "1120px", margin: "0 auto", padding: "36px 28px" }}>
        {/* Page Hero */}
        <header className="page-header" style={{ marginBottom: "32px" }}>
          <div>
            <p className="eyebrow">How it works</p>
            <h1 style={{ fontSize: "32px", letterSpacing: "-0.025em", fontWeight: 500, color: "#111622" }}>
              How Gocara works
            </h1>
            <p className="page-description" style={{ fontSize: "15px", color: "#3c4453", maxWidth: "700px" }}>
              Walkthrough of the audit pipeline: from capture and spatial evidence to Before / After review, Figma sync, and code export.
            </p>
          </div>
          <Link href="/" className="button button-primary">
            Open Workspace →
          </Link>
        </header>

        {/* Step Navigation Pill Selector */}
        <div
          role="tablist"
          aria-label="How-to guide steps"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: "8px",
            marginBottom: "32px",
            background: "#f7f5ed",
            padding: "8px",
            borderRadius: "14px",
            border: "1px solid #e6e3da",
          }}
        >
          {GUIDE_STEPS.map((step, idx) => {
            const isSelected = selectedStepIndex === idx;
            return (
              <button
                key={step.id}
                role="tab"
                id={`tab-${step.id}`}
                aria-selected={isSelected}
                aria-controls={`panel-${step.id}`}
                type="button"
                onClick={() => setSelectedStepIndex(idx)}
                style={{
                  padding: "12px 12px",
                  borderRadius: "10px",
                  border: isSelected ? "1px solid #e6e3da" : "1px solid transparent",
                  background: isSelected ? "#ffffff" : "transparent",
                  color: isSelected ? "#111622" : "#657082",
                  boxShadow: isSelected ? "0 2px 6px rgba(17, 22, 34, 0.05)" : "none",
                  cursor: "pointer",
                  textAlign: "center",
                  transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                <div style={{ fontSize: "12px", fontWeight: 700, letterSpacing: "0.04em", opacity: 0.85 }}>
                  {step.badge}
                </div>
                <div style={{ fontSize: "14px", fontWeight: 600, marginTop: "4px", color: isSelected ? "#111622" : "#3c4453", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {step.title.split(" ")[0]} {step.title.split(" ")[1] || ""}
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Step Showcase Layout */}
        <div
          id={`panel-${currentStep.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${currentStep.id}`}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
            gap: "28px",
            alignItems: "start",
          }}
        >
          {/* Left Column: Step Description */}
          <div className="luxury-card" style={{ padding: "32px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
              <span
                style={{
                  background: "#111622",
                  color: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 700,
                  padding: "3px 10px",
                  borderRadius: "999px",
                }}
              >
                {currentStep.badge}
              </span>
              <span style={{ fontSize: "13px", color: "#657082" }}>Interactive Walkthrough</span>
            </div>

            <h2 style={{ fontSize: "24px", fontWeight: 700, color: "#111622", margin: "0 0 8px", letterSpacing: "-0.02em" }}>
              {currentStep.title}
            </h2>
            <p style={{ fontSize: "15px", fontWeight: 600, color: "#166534", marginBottom: "16px" }}>
              {currentStep.subtitle}
            </p>

            <p style={{ fontSize: "15px", color: "#3c4453", lineHeight: "1.65", marginBottom: "20px" }}>
              {currentStep.summary}
            </p>

            <div style={{ marginBottom: "24px" }}>
              <h4 style={{ fontSize: "12px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#657082", marginBottom: "10px" }}>
                Key Technical Capabilities
              </h4>
              <ul style={{ paddingLeft: "20px", margin: 0, fontSize: "14px", color: "#3c4453", lineHeight: "1.75" }}>
                {currentStep.keyPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </div>

            <div
              style={{
                background: "#f7f5ed",
                border: "1px solid #e6e3da",
                borderRadius: "10px",
                padding: "14px 16px",
                fontSize: "14px",
                color: "#111622",
                marginBottom: "24px",
              }}
            >
              💡 {currentStep.tips}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setSelectedStepIndex((prev) => Math.max(0, prev - 1))}
                disabled={selectedStepIndex === 0}
              >
                ← Previous Step
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setSelectedStepIndex((prev) => Math.min(GUIDE_STEPS.length - 1, prev + 1))}
                disabled={selectedStepIndex === GUIDE_STEPS.length - 1}
              >
                Next Step →
              </button>
            </div>
          </div>

          {/* Right Column: Visual Mockup / Motion Graphic */}
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            {selectedStepIndex === 0 && (
              <div className="luxury-card" style={{ padding: "28px", textAlign: "center" }}>
                <h4 style={{ margin: "0 0 14px", fontSize: "18px", fontWeight: 600, color: "#111622" }}>Multi-Viewport Ingestion</h4>
                <div style={{ display: "flex", justifyContent: "center", gap: "10px", flexWrap: "wrap", marginBottom: "18px" }}>
                  <span style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "8px 14px", borderRadius: "8px", fontSize: "13px", fontWeight: 600, color: "#166534" }}>
                    🖥 Desktop (1280×800)
                  </span>
                  <span style={{ background: "#fcfbf7", border: "1px solid #e6e3da", padding: "8px 14px", borderRadius: "8px", fontSize: "13px", color: "#3c4453" }}>
                    📱 Mobile (390×844)
                  </span>
                </div>
                <div style={{ border: "2px dashed #d5d1c5", borderRadius: "12px", padding: "32px 20px", background: "#fcfbf7" }}>
                  <p style={{ margin: 0, fontSize: "14px", color: "#3c4453", lineHeight: "1.6" }}>
                    Paste a website URL or Figma frame link to ingest design tokens and layout bounds into the workspace.
                  </p>
                </div>
              </div>
            )}

            {selectedStepIndex === 1 && <SaliencyFlowAnimation />}
            {selectedStepIndex === 2 && <FrictionFixMorphAnimation />}

            {selectedStepIndex === 3 && (
              <div className="luxury-card" style={{ padding: "28px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
                  <span style={{ background: "#111622", color: "#ffffff", padding: "4px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: 700 }}>
                    FIGMA PLUGIN BRIDGE
                  </span>
                  <h4 style={{ margin: 0, fontSize: "18px", fontWeight: 600, color: "#111622" }}>Two-Way Write Pipeline</h4>
                </div>
                <div style={{ background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "10px", padding: "18px", textAlign: "center", marginBottom: "14px" }}>
                  <div style={{ fontSize: "12px", color: "#657082", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600, marginBottom: "6px" }}>
                    Session Sync Code
                  </div>
                  <div className="metric-mono" style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "0.2em", color: "#111622" }}>
                    GOC842
                  </div>
                </div>
                <p style={{ fontSize: "14px", color: "#3c4453", margin: 0, lineHeight: "1.6" }}>
                  Enter this code into the Gocara Bridge Plugin in Figma to preview and apply node mutations with atomic undo support.
                </p>
              </div>
            )}

            {selectedStepIndex === 4 && <DesigningInProgressAnimation />}
          </div>
        </div>
      </main>
    </AppShell>
  );
}
