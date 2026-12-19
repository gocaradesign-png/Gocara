"use client";

import React from "react";

const previewStageStyle: React.CSSProperties = {
  background: "#fcfbf7",
  border: "1px solid #e6e3da",
  borderRadius: "8px",
  padding: "12px",
  height: "100px",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  fontVariantNumeric: "tabular-nums",
};

export function MiniAuditVisual() {
  return (
    <div style={previewStageStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#657082" }}>
        <span>Target: #hero-cta</span>
        <span style={{ color: "#b91c1c", fontWeight: 500 }}>2.8:1 fails</span>
      </div>
      <div style={{ position: "relative", height: "36px", background: "#ffffff", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center", border: "1px dashed #dc2626" }}>
        <span style={{ fontSize: "12px", color: "#3c4453" }}>Action button</span>
        <span style={{ position: "absolute", top: "-6px", right: "-6px", background: "#111622", color: "#ffffff", width: "16px", height: "16px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", fontWeight: 600 }}>1</span>
      </div>
      <div style={{ fontSize: "12px", color: "#166534" }}>Coordinate pin &amp; evidence logged</div>
    </div>
  );
}

export function MiniScoreVisual() {
  return (
    <div style={{ ...previewStageStyle, flexDirection: "row", alignItems: "center" }}>
      <div>
        <span style={{ fontSize: "12px", color: "#657082", display: "block" }}>Score</span>
        <strong style={{ fontSize: "28px", fontWeight: 500, color: "#111622", lineHeight: 1 }}>78</strong>
        <span style={{ fontSize: "12px", color: "#657082" }}> / 100</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100px" }}>
        <div style={{ height: "4px", background: "#e6e3da", borderRadius: "2px" }}><div style={{ width: "84%", height: "100%", background: "#111622", borderRadius: "2px" }} /></div>
        <div style={{ height: "4px", background: "#e6e3da", borderRadius: "2px" }}><div style={{ width: "62%", height: "100%", background: "#b45309", borderRadius: "2px" }} /></div>
        <div style={{ height: "4px", background: "#e6e3da", borderRadius: "2px" }}><div style={{ width: "76%", height: "100%", background: "#166534", borderRadius: "2px" }} /></div>
      </div>
    </div>
  );
}

export function MiniExplainVisual() {
  return (
    <div style={previewStageStyle}>
      <span style={{ color: "#111622", fontWeight: 500, fontSize: "12px" }}>Why it matters</span>
      <p style={{ margin: 0, color: "#3c4453", lineHeight: 1.4, fontSize: "12px" }}>
        Contrast ratios below 4.5:1 weaken primary button visibility against light surfaces.
      </p>
      <span style={{ color: "#166534", fontWeight: 500, fontSize: "12px" }}>1-click token fix ready</span>
    </div>
  );
}

export function MiniImprovementVisual() {
  return (
    <div style={{ ...previewStageStyle, justifyContent: "center", gap: "6px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontFamily: "var(--gc-font-mono)" }}>
        <span style={{ color: "#b91c1c" }}>#334155 (2.8:1)</span>
        <span style={{ color: "#657082" }}>→</span>
        <span style={{ color: "#166534", fontWeight: 500 }}>#111622 (16.4:1)</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontFamily: "var(--gc-font-mono)" }}>
        <span style={{ color: "#b91c1c" }}>36px height</span>
        <span style={{ color: "#657082" }}>→</span>
        <span style={{ color: "#166534", fontWeight: 500 }}>48px height</span>
      </div>
    </div>
  );
}

export function MiniEditorVisual() {
  return (
    <div style={{ ...previewStageStyle, justifyContent: "center", gap: "6px", fontSize: "12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#657082" }}>
        <span>Font size</span>
        <code style={{ color: "#111622", fontFamily: "var(--gc-font-mono)" }}>16px / 500</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#657082" }}>
        <span>Padding</span>
        <code style={{ color: "#111622", fontFamily: "var(--gc-font-mono)" }}>12px 20px</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#657082" }}>
        <span>Radius</span>
        <code style={{ color: "#111622", fontFamily: "var(--gc-font-mono)" }}>8px</code>
      </div>
    </div>
  );
}

export function MiniValidateVisual() {
  return (
    <div style={{ ...previewStageStyle, alignItems: "center", justifyContent: "center", gap: "6px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <span style={{ fontSize: "20px", color: "#657082", fontWeight: 500 }}>62</span>
        <span style={{ fontSize: "16px", color: "#166534" }}>→</span>
        <span style={{ fontSize: "24px", color: "#166534", fontWeight: 600 }}>86</span>
      </div>
      <span style={{ fontSize: "12px", fontWeight: 500, color: "#166534", background: "#edf5ef", border: "1px solid #c5decb", padding: "2px 8px", borderRadius: "4px" }}>
        +24 pts verified lift
      </span>
    </div>
  );
}

export function MiniHistoryVisual() {
  return (
    <div style={{ ...previewStageStyle, justifyContent: "center", gap: "6px", fontSize: "12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#657082" }}>
        <span>v1.0 Intake</span>
        <code style={{ fontFamily: "var(--gc-font-mono)" }}>62</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#657082" }}>
        <span>v1.1 Contrast</span>
        <code style={{ color: "#111622", fontFamily: "var(--gc-font-mono)" }}>78</code>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", color: "#111622", fontWeight: 500 }}>
        <span>v1.2 Approved</span>
        <code style={{ color: "#166534", fontFamily: "var(--gc-font-mono)" }}>86</code>
      </div>
    </div>
  );
}

export function MiniWebsiteVisual() {
  return (
    <div style={previewStageStyle}>
      <div style={{ fontSize: "12px", color: "#657082" }}>Multi-viewport capture</div>
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
        <span style={{ background: "#111622", color: "#ffffff", padding: "4px 8px", borderRadius: "4px", fontSize: "12px", fontWeight: 500 }}>1440 Desktop</span>
        <span style={{ background: "#f7f5ed", border: "1px solid #e6e3da", color: "#3c4453", padding: "4px 8px", borderRadius: "4px", fontSize: "12px" }}>768 Tablet</span>
        <span style={{ background: "#f7f5ed", border: "1px solid #e6e3da", color: "#3c4453", padding: "4px 8px", borderRadius: "4px", fontSize: "12px" }}>390 Mobile</span>
      </div>
      <span style={{ fontSize: "12px", color: "#657082" }}>SSRF firewall protected</span>
    </div>
  );
}

export function MiniFigmaVisual() {
  return (
    <div style={previewStageStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px" }}>
        <span style={{ color: "#111622", fontWeight: 500 }}>Figma Bridge</span>
        <span style={{ color: "#166534" }}>Connected</span>
      </div>
      <div style={{ background: "#ffffff", border: "1px solid #e6e3da", padding: "4px 8px", borderRadius: "6px", textAlign: "center" }}>
        <span style={{ fontSize: "12px", color: "#657082", marginRight: "8px" }}>Sync code</span>
        <strong style={{ fontSize: "13px", letterSpacing: "0.08em", color: "#111622", fontFamily: "var(--gc-font-mono)" }}>GOC842</strong>
      </div>
      <span style={{ fontSize: "12px", color: "#657082" }}>Non-destructive manifest</span>
    </div>
  );
}

export function MiniHandoffVisual() {
  return (
    <div style={{ ...previewStageStyle, justifyContent: "center", gap: "6px" }}>
      <span style={{ fontSize: "12px", color: "#111622", fontWeight: 500 }}>React + Tailwind TSX</span>
      <code style={{ fontSize: "12px", color: "#3c4453", background: "#ffffff", border: "1px solid #e6e3da", padding: "4px 8px", borderRadius: "4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "var(--gc-font-mono)" }}>
        {`<button className="min-h-12 px-6 bg-[#111622] text-white">`}
      </code>
      <span style={{ fontSize: "12px", color: "#166534" }}>6 target formats included</span>
    </div>
  );
}

export const FEATURES = [
  {
    title: "Dual-axis audit",
    description: "Evidence-led diagnosis across visual craft and usability dimensions with spatial pins.",
    visual: <MiniAuditVisual />,
  },
  {
    title: "UX quality score",
    description: "Continuous 0–100 benchmark tracking UI craft and usability breakdowns side by side.",
    visual: <MiniScoreVisual />,
  },
  {
    title: "Plain-language rationale",
    description: "Clear explanation connecting each contrast or hierarchy flaw to concrete user friction.",
    visual: <MiniExplainVisual />,
  },
  {
    title: "Calibrated token fixes",
    description: "Measurable Before → After style updates ready for individual review or batch staging.",
    visual: <MiniImprovementVisual />,
  },
  {
    title: "Live manual editor",
    description: "Direct editing over typography, colors, spacing, and sizing synced with Before/After.",
    visual: <MiniEditorVisual />,
  },
  {
    title: "Verified re-audit",
    description: "Approve changes and validate the updated snapshot to confirm measurable score recovery.",
    visual: <MiniValidateVisual />,
  },
  {
    title: "Snapshot versions",
    description: "Named design checkpoints with score deltas and non-destructive rollback.",
    visual: <MiniHistoryVisual />,
  },
  {
    title: "Website crawl",
    description: "Full-page capture and internal route discovery behind SSRF protections.",
    visual: <MiniWebsiteVisual />,
  },
  {
    title: "Figma bridge",
    description: "Import native frame hierarchy and sync approved mutations back with one code.",
    visual: <MiniFigmaVisual />,
  },
  {
    title: "Code & certificate export",
    description: "HTML, React, Next.js, Flutter, and Android code from validated snapshots plus print certificates.",
    visual: <MiniHandoffVisual />,
  },
] as const;
