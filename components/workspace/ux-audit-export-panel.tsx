"use client";

import React, { useMemo, useState } from "react";
import type {
  DesignArtifactSnapshot,
  DesignValidationReport,
} from "@/lib/workspace/dual-pane-helpers";
import {
  UX_AUDIT_EXPORT_FORMAT_OPTIONS,
  generateUxAuditExportBundle,
  type UxAuditExportFile,
  type UxAuditExportFormat,
  type UxAuditExportResult,
} from "@/lib/workspace/ux-audit-export";

export interface UxAuditExportPanelProps {
  projectName: string;
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  onGoToValidate: () => void;
}

const TOKEN_SPLIT_RE =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b(?:export|default|function|return|import|from|const|let|type|interface|class|extends|super|final|override|Widget|BuildContext|Scaffold|SafeArea|LayoutBuilder|SingleChildScrollView|ConstrainedBox|Column|Container|Text|ElevatedButton|SizedBox|Wrap|EdgeInsets|BoxDecoration|BorderRadius|Color|TextStyle|android|xmlns)\b|<\/?[a-zA-Z0-9:_.-]+|\/>|>)/;

function renderHighlightedLine(line: string, lineIndex: number): React.ReactNode {
  const parts = line.split(TOKEN_SPLIT_RE).filter((part) => part !== "");
  return (
    <div key={lineIndex} style={{ display: "flex", gap: "14px", minHeight: "20px" }}>
      <span
        style={{
          userSelect: "none",
          width: "30px",
          textAlign: "right",
          color: "#94a3b8",
          fontSize: "12px",
          flexShrink: 0,
        }}
      >
        {lineIndex + 1}
      </span>
      <span style={{ whiteSpace: "pre" }}>
        {parts.length === 0 ? " " : parts.map((token, idx) => {
          let color = "#111622";
          let fontWeight: number | undefined;

          if (/^(\/\/|\/\*|<!--)/.test(token)) {
            color = "#64748b";
          } else if (/^["']/.test(token)) {
            color = "#047857";
          } else if (/^<\/?[a-zA-Z]/.test(token) || token === "/>" || token === ">") {
            color = "#1d4ed8";
            fontWeight = 600;
          } else if (
            /^(export|default|function|return|import|from|const|let|type|interface|class|extends|super|final|override)$/.test(
              token,
            )
          ) {
            color = "#7c2d12";
            fontWeight = 600;
          } else if (
            /^(Widget|BuildContext|Scaffold|SafeArea|LayoutBuilder|SingleChildScrollView|ConstrainedBox|Column|Container|Text|ElevatedButton|SizedBox|Wrap|EdgeInsets|BoxDecoration|BorderRadius|Color|TextStyle|android|xmlns)$/.test(
              token,
            )
          ) {
            color = "#0f766e";
            fontWeight = 600;
          }

          return (
            <span key={idx} style={{ color, fontWeight }}>
              {token}
            </span>
          );
        })}
      </span>
    </div>
  );
}

export function triggerFileDownload(file: UxAuditExportFile): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const baseName = file.path.split("/").pop() || "export.txt";
  const blob = new Blob([file.content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = baseName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function UxAuditExportPanel({
  projectName,
  approvedDesign,
  validationReport,
  onGoToValidate,
}: UxAuditExportPanelProps) {
  const [selectedFormat, setSelectedFormat] = useState<UxAuditExportFormat>("react-tailwind");
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [generatedBundle, setGeneratedBundle] = useState<UxAuditExportResult | null>(null);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [downloadedPath, setDownloadedPath] = useState<string | null>(null);

  const isValidatedCurrent = Boolean(
    approvedDesign &&
      validationReport &&
      validationReport.approvedSnapshotId === approvedDesign.id,
  );

  const currentSnapshotKey =
    approvedDesign && validationReport
      ? `${approvedDesign.id}:${validationReport.approvedRevision}:${selectedFormat}`
      : null;

  // Clear stale generated bundle if approvedDesign or validation changes
  const activeBundle =
    isValidatedCurrent && generatedBundle && generatedKey === currentSnapshotKey
      ? generatedBundle
      : null;

  const activeFile: UxAuditExportFile | null = useMemo(() => {
    if (!activeBundle || activeBundle.files.length === 0) return null;
    return (
      activeBundle.files.find((f) => f.path === activeFilePath) ?? activeBundle.files[0]!
    );
  }, [activeBundle, activeFilePath]);

  function handleGenerateCode() {
    const result = generateUxAuditExportBundle({
      approvedDesign,
      validationReport,
      format: selectedFormat,
      componentTitle: projectName,
    });
    setGeneratedBundle(result);
    setGeneratedKey(currentSnapshotKey);
    setActiveFilePath(result.files[0]?.path ?? null);
    setCopiedPath(null);
    setDownloadedPath(null);
  }

  async function handleCopyActiveFile() {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      setTimeout(() => setCopiedPath(null), 2000);
    } catch {
      setCopiedPath(null);
    }
  }

  function handleDownloadActiveFile() {
    if (!activeFile) return;
    if (triggerFileDownload(activeFile)) {
      setDownloadedPath(activeFile.path);
      setTimeout(() => setDownloadedPath(null), 2200);
    }
  }

  if (!isValidatedCurrent || !approvedDesign || !validationReport) {
    return (
      <section
        data-testid="export-validation-gate"
        style={{
          marginBottom: "18px",
          padding: "20px",
          borderRadius: "14px",
          background: "#ffffff",
          border: "1px solid #fed7aa",
        }}
      >
        <div
          style={{
            fontSize: "11px",
            fontWeight: 700,
            color: "#b45309",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            fontFamily: "var(--gc-font-mono, monospace)",
            marginBottom: "6px",
          }}
        >
          Validation Required
        </div>
        <h3 style={{ margin: "0 0 6px 0", fontSize: "17px", fontWeight: 700, color: "#111622" }}>
          Export unavailable until design validation is complete.
        </h3>
        <p style={{ margin: "0 0 14px 0", fontSize: "13.5px", color: "#475569", lineHeight: 1.5 }}>
          Approve your draft redesign and complete Step 04 validation so Gocara generates production code strictly from your verified canonical design snapshot.
        </p>
        <button
          type="button"
          data-testid="export-go-validate-btn"
          onClick={onGoToValidate}
          style={{
            padding: "9px 16px",
            borderRadius: "8px",
            background: "#111622",
            border: "none",
            color: "#ffffff",
            fontSize: "13px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Go to Step 04 · Validate Design →
        </button>
      </section>
    );
  }

  return (
    <section
      data-testid="ux-audit-export-panel"
      style={{
        marginBottom: "20px",
        padding: "20px",
        borderRadius: "14px",
        background: "#ffffff",
        border: "1px solid #e6e3da",
        display: "flex",
        flexDirection: "column",
        gap: "18px",
      }}
    >
      {/* Integrity & Validation Status Header */}
      <div
        data-testid="export-validated-banner"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
          paddingBottom: "14px",
          borderBottom: "1px solid #e6e3da",
        }}
      >
        <div>
          <span
            data-testid="export-validated-badge"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 10px",
              borderRadius: "999px",
              background: "#f3f6f0",
              border: "1px solid #d7e6cf",
              color: "#166534",
              fontSize: "12px",
              fontWeight: 700,
              marginBottom: "8px",
            }}
          >
            ✓ Generated from validated design
          </span>
          <h3 style={{ margin: "0 0 4px 0", fontSize: "18px", fontWeight: 700, color: "#111622" }}>
            Export your improved design
          </h3>
          <p style={{ margin: 0, fontSize: "13.5px", color: "#657082" }}>
            Choose the technology used by your project. Gocara will generate code from the approved design.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "4px",
            padding: "10px 14px",
            borderRadius: "10px",
            background: "#fcfbf7",
            border: "1px solid #e6e3da",
            fontSize: "12.5px",
            color: "#111622",
            minWidth: "205px",
          }}
        >
          <span style={{ fontWeight: 700, color: "#166534" }}>Your design is validated</span>
          <span>✓ {validationReport.validatedScore}/100 UX Score</span>
          <span>
            ✓ {validationReport.resolvedIssueIds.length} issue
            {validationReport.resolvedIssueIds.length === 1 ? "" : "s"} resolved
          </span>
          <span>
            ✓ Approved design ready (rev #{approvedDesign.revision})
          </span>
        </div>
      </div>

      {/* Format Selector Grid */}
      <div>
        <div
          style={{
            fontSize: "12px",
            fontWeight: 700,
            color: "#3c4453",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: "10px",
          }}
        >
          Choose your technology
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "10px",
          }}
        >
          {UX_AUDIT_EXPORT_FORMAT_OPTIONS.map((opt) => {
            const isSelected = selectedFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`export-format-${opt.id}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedFormat(opt.id)}
                style={{
                  textAlign: "left",
                  padding: "12px 14px",
                  borderRadius: "10px",
                  background: isSelected ? "#f4f1e6" : "#fcfbf7",
                  border: isSelected ? "2px solid #111622" : "1px solid #e6e3da",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <span style={{ fontSize: "13.5px", fontWeight: 700, color: "#111622" }}>
                  {opt.label}
                </span>
                <span style={{ fontSize: "12px", color: "#657082", lineHeight: 1.4 }}>
                  {opt.description}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "14px" }}>
          <button
            type="button"
            data-testid="generate-export-code-btn"
            onClick={handleGenerateCode}
            style={{
              padding: "10px 20px",
              borderRadius: "9px",
              background: "#111622",
              border: "none",
              color: "#ffffff",
              fontSize: "13.5px",
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(17, 22, 34, 0.14)",
            }}
          >
            Generate Code
          </button>
        </div>
      </div>

      {/* Multi-file Code Preview */}
      {activeBundle && activeBundle.allowed && activeFile && (
        <div
          data-testid="export-generated-code-section"
          style={{
            borderTop: "1px solid #e6e3da",
            paddingTop: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#657082",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  fontFamily: "var(--gc-font-mono, monospace)",
                }}
              >
                Generated Code
              </span>
              <h4 style={{ margin: "2px 0 0 0", fontSize: "15px", fontWeight: 700, color: "#111622" }}>
                {activeBundle.formatLabel}
              </h4>
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                data-testid="export-expand-btn"
                onClick={() => setIsExpanded((prev) => !prev)}
                style={{
                  padding: "6px 12px",
                  borderRadius: "8px",
                  background: "#ffffff",
                  border: "1px solid #d5d1c5",
                  color: "#3c4453",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {isExpanded ? "Collapse View" : "Expand Code"}
              </button>
              <button
                type="button"
                data-testid="export-copy-btn"
                onClick={() => void handleCopyActiveFile()}
                style={{
                  padding: "6px 14px",
                  borderRadius: "8px",
                  background: copiedPath === activeFile.path ? "#166534" : "#ffffff",
                  border: copiedPath === activeFile.path ? "1px solid #166534" : "1px solid #d5d1c5",
                  color: copiedPath === activeFile.path ? "#ffffff" : "#111622",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {copiedPath === activeFile.path ? "✓ Copied Code" : "Copy Code"}
              </button>
              <button
                type="button"
                data-testid="export-download-btn"
                onClick={handleDownloadActiveFile}
                style={{
                  padding: "6px 14px",
                  borderRadius: "8px",
                  background: "#111622",
                  border: "none",
                  color: "#ffffff",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {downloadedPath === activeFile.path ? "✓ Downloaded" : "Download"}
              </button>
            </div>
          </div>

          {/* Honest Limitations Note */}
          {activeBundle.limitations.length > 0 && (
            <div
              data-testid="export-limitations-banner"
              style={{
                padding: "9px 12px",
                borderRadius: "8px",
                background: "#fcfbf7",
                border: "1px solid #e6e3da",
                fontSize: "12.5px",
                color: "#475569",
                lineHeight: 1.45,
              }}
            >
              {activeBundle.limitations.map((lim, i) => (
                <div key={i}>{lim}</div>
              ))}
            </div>
          )}

          {/* File Tabs */}
          <div
            data-testid="export-file-tabs"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {activeBundle.files.map((file) => {
                const isActive = file.path === activeFile.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    data-testid={`export-file-tab-${file.path}`}
                    onClick={() => setActiveFilePath(file.path)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      border: isActive ? "1px solid #111622" : "1px solid #e6e3da",
                      background: isActive ? "#111622" : "#fcfbf7",
                      color: isActive ? "#ffffff" : "#3c4453",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      fontFamily: "var(--gc-font-mono, monospace)",
                      cursor: "pointer",
                    }}
                  >
                    {file.path}
                  </button>
                );
              })}
            </div>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                padding: "3px 8px",
                borderRadius: "6px",
                background: "#f7f5ed",
                border: "1px solid #e6e3da",
                color: "#475569",
                fontFamily: "var(--gc-font-mono, monospace)",
              }}
            >
              {activeFile.label} · {activeFile.language.toUpperCase()}
            </span>
          </div>

          {/* Warm/Light Syntax-Highlighted Code Block */}
          <pre
            data-testid="export-code-preview"
            style={{
              margin: 0,
              padding: "14px 16px",
              borderRadius: "12px",
              background: "#f7f5ed",
              border: "1px solid #e6e3da",
              color: "#111622",
              fontSize: "12.5px",
              fontFamily: "var(--gc-font-mono, monospace)",
              lineHeight: 1.6,
              overflowX: "auto",
              maxHeight: isExpanded ? "640px" : "280px",
              overflowY: "auto",
            }}
          >
            <code>
              {activeFile.content
                .split("\n")
                .map((line, idx) => renderHighlightedLine(line, idx))}
            </code>
          </pre>
        </div>
      )}
    </section>
  );
}
