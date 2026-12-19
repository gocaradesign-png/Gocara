"use client";

import React, { useMemo, useState } from "react";
import type { EditorDocument } from "@/lib/domain";
import type {
  CodeFile,
  CodeGenerationRecord,
  CodeGenerationResult,
  CodeTarget,
} from "@/lib/domain/code-generation";
import { buildDeveloperHandoff } from "@/lib/handoff/developer-handoff";
import {
  generateProductionCodePackage,
  resolveCodeGenerationStatus,
  validateCanonicalApprovalForCodegen,
} from "@/lib/handoff/code-generator";
import type {
  DesignArtifactSnapshot,
  DesignValidationReport,
  DualPaneFixItem,
} from "@/lib/workspace/dual-pane-helpers";
import {
  UX_AUDIT_EXPORT_FORMAT_OPTIONS,
  type UxAuditExportFile,
} from "@/lib/workspace/ux-audit-export";
import { createZipArchive } from "@/lib/workspace/zip-archive";
import { DeveloperHandoffPanel } from "@/components/workspace/developer-handoff-panel";

export interface UxAuditExportPanelProps {
  projectId?: string;
  projectName: string;
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  updatedDesign?: DesignArtifactSnapshot | null;
  originalDocument?: EditorDocument | null;
  fixes?: DualPaneFixItem[];
  baselineScore?: number;
  isDemoMode?: boolean;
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
        {parts.length === 0
          ? " "
          : parts.map((token, idx) => {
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

export function triggerFileDownload(file: UxAuditExportFile | CodeFile): boolean {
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

export function triggerZipDownload(
  files: ReadonlyArray<CodeFile>,
  projectName: string,
): boolean {
  if (typeof window === "undefined" || typeof document === "undefined" || files.length === 0) {
    return false;
  }
  const slug =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "gocara";
  const zipBytes = createZipArchive(files, "gocara-export");
  const buffer = new ArrayBuffer(zipBytes.byteLength);
  new Uint8Array(buffer).set(zipBytes);
  const blob = new Blob([buffer], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${slug}-gocara-export.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function UxAuditExportPanel({
  projectId = "workspace",
  projectName,
  approvedDesign,
  validationReport,
  updatedDesign = null,
  originalDocument = null,
  fixes,
  baselineScore,
  isDemoMode = false,
  onGoToValidate,
}: UxAuditExportPanelProps) {
  const [selectedFormat, setSelectedFormat] = useState<CodeTarget>("react-tailwind");
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [generatedResult, setGeneratedResult] = useState<CodeGenerationResult | null>(null);
  const [generationHistory, setGenerationHistory] = useState<CodeGenerationRecord[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [downloadedPath, setDownloadedPath] = useState<string | null>(null);
  const [downloadedZip, setDownloadedZip] = useState(false);

  const canonicalGate = useMemo(
    () =>
      validateCanonicalApprovalForCodegen({
        approvedDesign,
        validationReport,
        updatedDesign,
      }),
    [approvedDesign, validationReport, updatedDesign],
  );

  const isValidatedCurrent = canonicalGate.allowed;

  const currentSnapshotKey =
    approvedDesign && validationReport
      ? `${approvedDesign.id}:${validationReport.approvedRevision}:${selectedFormat}`
      : null;

  const handoff = useMemo(() => {
    if (!isValidatedCurrent || !approvedDesign || !validationReport) return null;
    return buildDeveloperHandoff({
      projectId,
      projectName,
      approvedDesign,
      validationReport,
    });
  }, [isValidatedCurrent, projectId, projectName, approvedDesign, validationReport]);

  const codeStatus = useMemo(
    () =>
      resolveCodeGenerationStatus({
        approvedDesign,
        validationReport,
        updatedDesign,
        isGenerating,
        generationError,
        lastGenerated: generatedResult
          ? {
              target: generatedResult.target,
              approvedSnapshotId: generatedResult.approvedSnapshotId,
              approvedRevision: generatedResult.approvedRevision,
              approvedDesignHash: generatedResult.approvedDesignHash,
            }
          : null,
        selectedTarget: selectedFormat,
      }),
    [
      approvedDesign,
      validationReport,
      updatedDesign,
      isGenerating,
      generationError,
      generatedResult,
      selectedFormat,
    ],
  );

  // Clear stale generated bundle if approvedDesign or target changes
  const activeBundle =
    isValidatedCurrent &&
    generatedResult &&
    generatedResult.allowed &&
    generatedKey === currentSnapshotKey
      ? generatedResult
      : null;

  const activeFile: CodeFile | null = useMemo(() => {
    if (!activeBundle || activeBundle.files.length === 0) return null;
    return (
      activeBundle.files.find((f) => f.path === activeFilePath) ?? activeBundle.files[0]!
    );
  }, [activeBundle, activeFilePath]);

  async function handleGenerateCode() {
    if (!approvedDesign || !validationReport) return;
    setIsGenerating(true);
    setGenerationError(null);
    setCopiedPath(null);
    setCopiedAll(false);
    setDownloadedPath(null);
    setDownloadedZip(false);

    try {
      let result: CodeGenerationResult;

      if (!isDemoMode && projectId && !projectId.startsWith("demo-")) {
        const res = await fetch("/api/code-generation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId,
            projectName,
            target: selectedFormat,
            designVersion: approvedDesign.revision,
            approvedDesign,
            updatedDesign: updatedDesign ?? undefined,
            validationReport,
            originalDocument: originalDocument ?? undefined,
            fixes,
            baselineScore,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          result?: CodeGenerationResult;
          history?: CodeGenerationRecord[];
        };
        if (!res.ok || !data.ok || !data.result) {
          throw new Error(data.error ?? "Unable to generate production code from server.");
        }
        result = data.result;
        if (Array.isArray(data.history)) {
          setGenerationHistory(data.history);
        }
      } else {
        result = generateProductionCodePackage({
          projectId,
          projectName,
          target: selectedFormat,
          approvedDesign,
          validationReport,
          updatedDesign,
        });
      }

      setGeneratedResult(result);
      setGeneratedKey(currentSnapshotKey);
      setActiveFilePath(result.files[0]?.path ?? null);
    } catch (err) {
      setGenerationError(
        err instanceof Error ? err.message : "Code generation failed unexpectedly.",
      );
    } finally {
      setIsGenerating(false);
    }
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

  async function handleCopyAllFiles() {
    if (!activeBundle || activeBundle.files.length === 0) return;
    const combined = activeBundle.files
      .map((file) => `// === ${file.path} (${file.label}) ===\n${file.content}`)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(combined);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      setCopiedAll(false);
    }
  }

  function handleDownloadActiveFile() {
    if (!activeFile) return;
    if (triggerFileDownload(activeFile)) {
      setDownloadedPath(activeFile.path);
      setTimeout(() => setDownloadedPath(null), 2200);
    }
  }

  function handleDownloadZipArchive() {
    if (!activeBundle || activeBundle.files.length === 0) return;
    if (triggerZipDownload(activeBundle.files, projectName)) {
      setDownloadedZip(true);
      setTimeout(() => setDownloadedZip(false), 2500);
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
            fontSize: "12px",
            fontWeight: 500,
            color: "#b45309",
            marginBottom: "4px",
          }}
        >
          {canonicalGate.status === "outdated" ? "Approval outdated" : "Validation required"}
        </div>
        <h3 style={{ margin: "0 0 8px 0", fontSize: "16px", fontWeight: 500, color: "#111622" }}>
          Export unavailable until design validation is complete
        </h3>
        <p style={{ margin: "0 0 16px 0", fontSize: "14px", color: "#3c4453", lineHeight: 1.5 }}>
          {canonicalGate.reason ??
            "Approve your draft redesign and complete Step 04 validation so Gocara generates production code strictly from your verified canonical design snapshot."}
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
              borderRadius: "6px",
              background: "#edf5ef",
              border: "1px solid #c5decb",
              color: "#166534",
              fontSize: "12px",
              fontWeight: 500,
              marginBottom: "8px",
            }}
          >
            ✓ Generated from validated approvedDesign
          </span>
          <h3 style={{ margin: "0 0 4px 0", fontSize: "18px", fontWeight: 500, color: "#111622" }}>
            Developer Handoff &amp; Production Code
          </h3>
          <p style={{ margin: 0, fontSize: "14px", color: "#657082" }}>
            Inspect exact tokens and component specs, then export runnable project files for your stack.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "4px",
            padding: "12px 16px",
            borderRadius: "8px",
            background: "#fcfbf7",
            border: "1px solid #e6e3da",
            fontSize: "12px",
            color: "#111622",
            minWidth: "208px",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span style={{ fontWeight: 600, color: "#166534" }}>Design validated</span>
          <span>✓ {validationReport.validatedScore}/100 UX score</span>
          <span>
            ✓ {validationReport.resolvedIssueIds.length} issue
            {validationReport.resolvedIssueIds.length === 1 ? "" : "s"} resolved
          </span>
          <span>✓ Approved snapshot ready (rev #{approvedDesign.revision})</span>
        </div>
      </div>

      {/* Developer Handoff Panel */}
      <DeveloperHandoffPanel
        handoff={activeBundle?.handoff ?? handoff}
        codeStatus={codeStatus}
        generatedCodeVersion={activeBundle?.generatedCodeVersion}
      />

      {/* Format Selector Grid */}
      <div>
        <div
          style={{
            fontSize: "12px",
            fontWeight: 500,
            color: "#3c4453",
            marginBottom: "12px",
          }}
        >
          Choose your technology
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "12px",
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
                onClick={() => {
                  setSelectedFormat(opt.id);
                  setGenerationError(null);
                }}
                style={{
                  textAlign: "left",
                  padding: "12px 16px",
                  borderRadius: "8px",
                  background: isSelected ? "#f7f5ed" : "#fcfbf7",
                  border: isSelected ? "2px solid #111622" : "1px solid #e6e3da",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <span style={{ fontSize: "14px", fontWeight: 500, color: "#111622" }}>
                  {opt.label}
                </span>
                <span style={{ fontSize: "12px", color: "#657082", lineHeight: 1.4 }}>
                  {opt.description}
                </span>
              </button>
            );
          })}
        </div>

        {generationError && (
          <div
            data-testid="export-generation-error"
            style={{
              marginTop: "12px",
              padding: "10px 12px",
              borderRadius: "8px",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: "12.5px",
            }}
          >
            {generationError}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "16px", gap: "10px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "12px", color: "#657082" }}>
            {generationHistory.length > 0
              ? `${generationHistory.length} previous generation${generationHistory.length === 1 ? "" : "s"} recorded`
              : "Includes design-tokens/, README.md, and runnable components"}
          </span>
          <button
            type="button"
            data-testid="generate-export-code-btn"
            disabled={isGenerating}
            onClick={() => void handleGenerateCode()}
            style={{
              padding: "8px 20px",
              minHeight: "36px",
              borderRadius: "8px",
              background: isGenerating ? "#657082" : "#111622",
              border: "none",
              color: "#ffffff",
              fontSize: "14px",
              fontWeight: 500,
              cursor: isGenerating ? "wait" : "pointer",
            }}
          >
            {isGenerating
              ? "Generating…"
              : codeStatus === "outdated"
                ? "Regenerate Code"
                : "Generate Code"}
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
                  fontSize: "12px",
                  fontWeight: 500,
                  color: "#657082",
                }}
              >
                {activeBundle.validatedIndicator ?? "Generated from validated approvedDesign"} ·{" "}
                {activeBundle.files.length} files
              </span>
              <h4 style={{ margin: "2px 0 0 0", fontSize: "15px", fontWeight: 500, color: "#111622" }}>
                {activeBundle.framework} ({activeBundle.generatedCodeVersion})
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
                data-testid="export-copy-all-btn"
                onClick={() => void handleCopyAllFiles()}
                style={{
                  padding: "6px 14px",
                  borderRadius: "8px",
                  background: copiedAll ? "#166534" : "#ffffff",
                  border: copiedAll ? "1px solid #166534" : "1px solid #d5d1c5",
                  color: copiedAll ? "#ffffff" : "#111622",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {copiedAll ? "✓ Copied All" : "Copy All"}
              </button>
              <button
                type="button"
                data-testid="export-download-btn"
                onClick={handleDownloadActiveFile}
                style={{
                  padding: "6px 14px",
                  borderRadius: "8px",
                  background: "#ffffff",
                  border: "1px solid #d5d1c5",
                  color: "#111622",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {downloadedPath === activeFile.path ? "✓ Downloaded" : "Download File"}
              </button>
              <button
                type="button"
                data-testid="export-download-zip-btn"
                onClick={handleDownloadZipArchive}
                style={{
                  padding: "6px 14px",
                  borderRadius: "8px",
                  background: downloadedZip ? "#166534" : "#111622",
                  border: "none",
                  color: "#ffffff",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {downloadedZip ? "✓ ZIP Downloaded" : "Download ZIP"}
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
