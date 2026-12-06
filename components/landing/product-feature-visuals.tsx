"use client";

import React from "react";

export function MiniAuditVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px", height: "100px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: "#94a3b8" }}>
        <span>Target: #hero-cta</span>
        <span style={{ color: "#f87171", fontWeight: 700 }}>2.8:1 FAILS</span>
      </div>
      <div style={{ position: "relative", height: "42px", background: "#0f172a", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center", border: "1px dashed rgba(239,68,68,0.5)" }}>
        <span style={{ fontSize: "11px", color: "#64748b" }}>Action Button</span>
        <span style={{ position: "absolute", top: "-6px", right: "-6px", background: "#ef4444", color: "#ffffff", width: "16px", height: "16px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "9px", fontWeight: 800 }}>1</span>
      </div>
      <div style={{ fontSize: "10px", color: "#10b981" }}>Scanpath fixations detected</div>
    </div>
  );
}

export function MiniScoreVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px", height: "100px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div>
        <span style={{ fontSize: "10px", color: "#94a3b8", display: "block" }}>SCORE</span>
        <strong style={{ fontSize: "28px", fontWeight: 800, color: "#10b981", lineHeight: 1 }}>78</strong>
        <span style={{ fontSize: "10px", color: "#64748b" }}>/ 100</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "4px", width: "100px" }}>
        <div style={{ height: "4px", background: "#1e293b", borderRadius: "2px" }}><div style={{ width: "84%", height: "100%", background: "#10b981", borderRadius: "2px" }} /></div>
        <div style={{ height: "4px", background: "#1e293b", borderRadius: "2px" }}><div style={{ width: "62%", height: "100%", background: "#f59e0b", borderRadius: "2px" }} /></div>
        <div style={{ height: "4px", background: "#1e293b", borderRadius: "2px" }}><div style={{ width: "76%", height: "100%", background: "#10b981", borderRadius: "2px" }} /></div>
      </div>
    </div>
  );
}

export function MiniExplainVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px", height: "100px", fontSize: "11px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <span style={{ color: "#38bdf8", fontWeight: 700, fontSize: "10px" }}>WHY IT MATTERS</span>
      <p style={{ margin: 0, color: "#cbd5e1", lineHeight: 1.35, fontSize: "11px" }}>
        Luminance drops under 4.5:1 decrease CTA discovery speed by 34% in eye-tracking simulation.
      </p>
      <span style={{ color: "#10b981", fontWeight: 600, fontSize: "10px" }}>1-Click Fix available</span>
    </div>
  );
}

export function MiniImprovementVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "10px 12px", height: "100px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "6px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
        <span style={{ color: "#f87171" }}>#334155 (2.8:1)</span>
        <span style={{ color: "#94a3b8" }}>→</span>
        <span style={{ color: "#10b981", fontWeight: 700 }}>#10b981 (8.4:1)</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
        <span style={{ color: "#f87171" }}>36px touch</span>
        <span style={{ color: "#94a3b8" }}>→</span>
        <span style={{ color: "#10b981", fontWeight: 700 }}>48px touch</span>
      </div>
      <span style={{ fontSize: "10px", color: "#34d399", background: "rgba(16,185,129,0.12)", padding: "2px 6px", borderRadius: "4px", textAlign: "center" }}>
        WCAG AAA Compliant
      </span>
    </div>
  );
}

export function MiniEditorVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "10px 12px", height: "100px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "6px", fontSize: "11px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#94a3b8" }}>
        <span>Font size</span>
        <code style={{ color: "#ffffff" }}>16px / 700</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#94a3b8" }}>
        <span>Padding</span>
        <code style={{ color: "#ffffff" }}>14px 24px</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#94a3b8" }}>
        <span>Radius</span>
        <code style={{ color: "#ffffff" }}>10px</code>
      </div>
    </div>
  );
}

export function MiniValidateVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px", height: "100px", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: "6px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <span style={{ fontSize: "18px", color: "#64748b", fontWeight: 700 }}>62</span>
        <span style={{ fontSize: "16px", color: "#10b981" }}>→</span>
        <span style={{ fontSize: "24px", color: "#10b981", fontWeight: 800 }}>86</span>
      </div>
      <span style={{ fontSize: "11px", fontWeight: 700, color: "#34d399", background: "rgba(16,185,129,0.16)", padding: "2px 8px", borderRadius: "4px" }}>
        +24 Points Lift Verified
      </span>
    </div>
  );
}

export function MiniHistoryVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "10px 12px", height: "100px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "6px", fontSize: "11px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#94a3b8" }}>
        <span>v1.0 Intake</span>
        <code>Score 62</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#94a3b8" }}>
        <span>v1.1 Contrast</span>
        <code style={{ color: "#10b981" }}>Score 78</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#ffffff", fontWeight: 700 }}>
        <span>v1.2 Approved</span>
        <code style={{ color: "#10b981" }}>Score 86 ✓</code>
      </div>
    </div>
  );
}

export function MiniWebsiteVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px", height: "100px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ fontSize: "10px", color: "#94a3b8" }}>MULTI-VIEWPORT EMULATION</div>
      <div style={{ display: "flex", gap: "6px" }}>
        <span style={{ background: "rgba(16,185,129,0.2)", color: "#10b981", padding: "4px 8px", borderRadius: "4px", fontSize: "10px", fontWeight: 700 }}>1440 Desktop</span>
        <span style={{ background: "#1e293b", color: "#cbd5e1", padding: "4px 8px", borderRadius: "4px", fontSize: "10px" }}>820 Tablet</span>
        <span style={{ background: "#1e293b", color: "#cbd5e1", padding: "4px 8px", borderRadius: "4px", fontSize: "10px" }}>390 Mobile</span>
      </div>
      <span style={{ fontSize: "10px", color: "#64748b" }}>SSRF Firewall Protected</span>
    </div>
  );
}

export function MiniFigmaVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "12px", height: "100px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
        <span style={{ color: "#a855f7", fontWeight: 700 }}>FIGMA PLUGIN BRIDGE</span>
        <span style={{ color: "#10b981" }}>Connected</span>
      </div>
      <div style={{ background: "#0f172a", padding: "6px 10px", borderRadius: "6px", textAlign: "center" }}>
        <span style={{ fontSize: "10px", color: "#94a3b8" }}>SYNC CODE:</span>
        <strong style={{ display: "block", fontSize: "14px", letterSpacing: "0.15em", color: "#10b981", fontFamily: "monospace" }}>GOC842</strong>
      </div>
      <span style={{ fontSize: "10px", color: "#64748b" }}>1-Click Atomic Undo (Ctrl+Z)</span>
    </div>
  );
}

export function MiniHandoffVisual() {
  return (
    <div style={{ background: "#090d16", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "8px", padding: "10px 12px", height: "100px", display: "flex", flexDirection: "column", justifyContent: "center", gap: "6px" }}>
      <span style={{ fontSize: "10px", color: "#38bdf8", fontWeight: 700 }}>REACT 19 TSX + TAILWIND</span>
      <code style={{ fontSize: "10px", color: "#93c5fd", background: "#0f172a", padding: "4px 6px", borderRadius: "4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {`<button className="bg-emerald-500 min-h-[48px] px-6 text-white ...">`}
      </code>
      <span style={{ fontSize: "10px", color: "#10b981" }}>Design Tokens JSON Included</span>
    </div>
  );
}

export const FEATURES = [
  {
    title: "AI UX Audit",
    description: "Evidence-led diagnosis across 8 core dimensions: contrast, hierarchy, tap targets, and cognitive saliency.",
    visual: <MiniAuditVisual />,
  },
  {
    title: "UX Score",
    description: "A continuous 0–100 benchmark metric measuring overall experience health with category breakdown.",
    visual: <MiniScoreVisual />,
  },
  {
    title: "Explain & Fix",
    description: "Plain-language rationale connecting detected visual friction to conversion loss and cognitive ergonomics.",
    visual: <MiniExplainVisual />,
  },
  {
    title: "AI Improvements",
    description: "Calibrated design token improvements ready for preview, review, and instant 1-click application.",
    visual: <MiniImprovementVisual />,
  },
  {
    title: "Gocara Editor",
    description: "In-browser vector canvas giving designers full manual override over typography, geometry, and fills.",
    visual: <MiniEditorVisual />,
  },
  {
    title: "Validate Changes",
    description: "Immediate re-audit confirming whether the experience truly improved with measurable score deltas.",
    visual: <MiniValidateVisual />,
  },
  {
    title: "Version History",
    description: "Named snapshot checkpoints tracking progression over time with easy rollback to any prior state.",
    visual: <MiniHistoryVisual />,
  },
  {
    title: "Website Audit",
    description: "Multi-viewport automated snapshotting of live production URLs backed by an enterprise SSRF firewall.",
    visual: <MiniWebsiteVisual />,
  },
  {
    title: "Figma Workflow",
    description: "Two-way deferred sync bridge mutating native Figma frames with designer approval and atomic undo.",
    visual: <MiniFigmaVisual />,
  },
  {
    title: "Export & Handoff",
    description: "Deterministic React 19 TSX code, Tailwind utilities, design tokens, and shareable PDF audit certificates.",
    visual: <MiniHandoffVisual />,
  },
] as const;
