"use client";

import { useState } from "react";
import type { AuditIssue, EditorChange, EditorDocument } from "@/lib/domain";
import { renderEditorExportImage } from "@/lib/editor/render-audit-image";
import { EXPORT_FORMATS, type ExportFormat, type ExportResult } from "@/lib/export/types";
import { generateDeveloperHandoffSpec } from "@/lib/handoff/generators";
import { HANDOFF_TARGETS, type HandoffResult, type HandoffTarget } from "@/lib/handoff/types";
import { AuditCertificateCard } from "@/components/audit-certificate-card";

type ExportUiState =
  | { status: "ready" }
  | { status: "loading" }
  | { status: "success"; message: string }
  | { status: "unsupported"; message: string }
  | { status: "failed"; message: string };

type Props = {
  projectId: string;
  projectName?: string;
  designInputId: string | null;
  designFile: File | null;
  document: EditorDocument;
  auditIssues?: AuditIssue[];
  editorChanges?: EditorChange[];
  baselineScore?: number | null;
  currentScore?: number | null;
  improvementHistory?: import("@/lib/domain").ImprovementHistoryEntry[];
};

type HandoffUiState =
  | { status: "ready" }
  | { status: "unsupported"; message: string }
  | { status: "loading" }
  | { status: "generated"; target: HandoffTarget; code: string; copyMessage?: string }
  | { status: "failed"; message: string };

const formatLabels: Record<ExportFormat, string> = {
  png: "PNG",
  jpg: "JPG",
  pdf: "PDF",
};

const handoffTargetLabels: Record<HandoffTarget, string> = {
  html: "HTML",
  css: "CSS",
  react: "React",
  spec: "Developer Spec",
};

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  window.document.body.appendChild(link);
  link.click();
  window.document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function ExportSection({
  projectId,
  projectName,
  designInputId,
  designFile,
  document,
  auditIssues,
  editorChanges,
  baselineScore,
  currentScore,
  improvementHistory,
}: Props) {
  const [format, setFormat] = useState<ExportFormat>("png");
  const [uiState, setUiState] = useState<ExportUiState>({ status: "ready" });
  const [handoffTarget, setHandoffTarget] = useState<HandoffTarget>("html");
  const [handoffState, setHandoffState] = useState<HandoffUiState>({ status: "ready" });
  const [bundleMessage, setBundleMessage] = useState<string | null>(null);

  async function handleExport() {
    if (!designInputId) return;
    setUiState({ status: "loading" });

    try {
      if (format === "pdf") {
        const response = await fetch("/api/exports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId, designInputId, format, document }),
        });
        const result: unknown = await response.json();
        if (!isExportResult(result)) {
          throw new Error("The export service returned an invalid response.");
        }
        if (result.status === "unsupported") {
          setUiState({ status: "unsupported", message: result.reason });
          return;
        }
        if (!response.ok || result.status !== "success") {
          throw new Error(result.status === "invalid_request" || result.status === "failed"
            ? result.reason
            : "The PDF export could not be completed.");
        }
        setUiState({
          status: "success",
          message: `${formatLabels[result.format]} file generated: ${result.fileName}.`,
        });
        return;
      }

      const mimeType = format === "png" ? "image/png" : "image/jpeg";
      const blob = await renderEditorExportImage(designFile, document, mimeType);
      const fileName = `gocara-design.${format}`;
      downloadBlob(blob, fileName);
      setUiState({
        status: "success",
        message: `${formatLabels[format]} image generated. Your browser should begin downloading it.`,
      });
    } catch (error) {
      setUiState({
        status: "failed",
        message: error instanceof Error ? error.message : "The export could not be completed.",
      });
    }
  }

  async function handleHandoff() {
    if (!designInputId) return;
    setHandoffState({ status: "loading" });

    try {
      const response = await fetch("/api/handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, designInputId, target: handoffTarget, document }),
      });
      const result: unknown = await response.json();
      if (!isHandoffResult(result)) {
        throw new Error("The handoff service returned an invalid response.");
      }
      if (result.status === "unsupported") {
        setHandoffState({ status: "unsupported", message: result.reason });
        return;
      }
      if (!response.ok || result.status !== "generated") {
        throw new Error(result.status === "invalid_request" || result.status === "provider_error"
          ? result.reason
          : "Code handoff could not be completed.");
      }
      setHandoffState({ status: "generated", target: result.target, code: result.code });
    } catch (error) {
      setHandoffState({
        status: "failed",
        message: error instanceof Error ? error.message : "Code handoff could not be completed.",
      });
    }
  }

  async function handleCopyHandoff() {
    if (handoffState.status !== "generated") return;
    try {
      await navigator.clipboard.writeText(handoffState.code);
      setHandoffState({ ...handoffState, copyMessage: "Code copied." });
    } catch {
      setHandoffState({
        ...handoffState,
        copyMessage: "Could not copy code. Check browser clipboard permissions.",
      });
    }
  }

  function handleDownloadHandoff() {
    if (handoffState.status !== "generated") return;
    const extension = handoffState.target === "html"
      ? "html"
      : handoffState.target === "css"
        ? "css"
        : handoffState.target === "react"
          ? "tsx"
          : "json";
    const mimeType = handoffState.target === "html"
      ? "text/html;charset=utf-8"
      : handoffState.target === "css"
        ? "text/css;charset=utf-8"
        : handoffState.target === "react"
          ? "text/typescript;charset=utf-8"
          : "application/json;charset=utf-8";
    const fileName = handoffState.target === "spec"
      ? "gocara-developer-handoff.json"
      : `gocara-handoff.${extension}`;
    try {
      downloadBlob(new Blob([handoffState.code], { type: mimeType }), fileName);
      setHandoffState({ ...handoffState, copyMessage: `${handoffTargetLabels[handoffState.target]} downloaded.` });
    } catch {
      setHandoffState({ ...handoffState, copyMessage: `Could not download ${handoffTargetLabels[handoffState.target]}.` });
    }
  }

  function handleDownloadCompletePackage() {
    if (!designInputId) return;
    try {
      const spec = generateDeveloperHandoffSpec(document, {
        projectId,
        designInputId,
        auditIssues,
        editorChanges,
      });
      const json = JSON.stringify(spec, null, 2);
      downloadBlob(new Blob([json], { type: "application/json;charset=utf-8" }), "gocara-developer-handoff.json");
      setBundleMessage("Developer Handoff Package downloaded.");
    } catch (err) {
      setBundleMessage(err instanceof Error ? err.message : "Failed to generate Developer Handoff Package.");
    }
  }

  return (
    <>
      <section className="workspace-section export-section">
        <div className="section-copy">
          <p className="eyebrow">EXPORT</p>
          <h2>Export the current design.</h2>
          <p>PNG and JPG are rendered locally from the current editor canvas with high-DPI clarity. PDF is listed as a format but is not generated yet.</p>
        </div>
        <div className="export-controls">
          <label htmlFor="export-format">Format</label>
          <select
            id="export-format"
            value={format}
            onChange={(event) => {
              setFormat(event.target.value as ExportFormat);
              setUiState({ status: "ready" });
            }}
          >
            {EXPORT_FORMATS.map((supportedFormat) => (
              <option key={supportedFormat} value={supportedFormat}>{formatLabels[supportedFormat]}</option>
            ))}
          </select>
          <button
            className="button button-primary"
            type="button"
            onClick={handleExport}
            disabled={!designInputId || uiState.status === "loading"}
          >
            {uiState.status === "loading" ? "Preparing export…" : "Export design"}
          </button>
        </div>
        {!designInputId && <p className="redesign-provider-note">Add a design input and run an audit before exporting.</p>}
        {uiState.status === "ready" && designInputId && <p role="status">Ready to export the current editable design.</p>}
        {uiState.status === "loading" && <p role="status">Preparing {formatLabels[format]} export…</p>}
        {uiState.status === "success" && <p role="status">{uiState.message}</p>}
        {uiState.status === "unsupported" && <p className="redesign-provider-note" role="status">{uiState.message}</p>}
        {uiState.status === "failed" && <p className="input-error" role="alert">{uiState.message}</p>}
      </section>

      <section className="workspace-section handoff-section" aria-labelledby="code-handoff-title">
        <div className="section-copy">
          <p className="eyebrow">CODE HANDOFF</p>
          <h2 id="code-handoff-title">Prepare a code handoff.</h2>
          <p>HTML, CSS, React, and Developer Specifications are generated deterministically from the current editor document.</p>
        </div>
        <div className="handoff-targets" role="group" aria-label="Code handoff target">
          {HANDOFF_TARGETS.map((target) => (
            <button
              key={target}
              className={handoffTarget === target ? "handoff-target handoff-target-selected" : "handoff-target"}
              type="button"
              onClick={() => {
                setHandoffTarget(target);
                setHandoffState({ status: "ready" });
              }}
              aria-pressed={handoffTarget === target}
            >
              <strong>{handoffTargetLabels[target]}</strong>
              <span>Ready to generate</span>
            </button>
          ))}
        </div>
        <button
          className="button button-secondary"
          type="button"
          onClick={handleHandoff}
          disabled={!designInputId || handoffState.status === "loading"}
        >
          {handoffState.status === "loading"
            ? `Generating ${handoffTargetLabels[handoffTarget]}…`
            : `Generate ${handoffTargetLabels[handoffTarget]}`}
        </button>
        {!designInputId && <p className="redesign-provider-note">Add a design input before requesting a handoff.</p>}
        {handoffState.status === "ready" && designInputId &&
          <p role="status">{handoffTargetLabels[handoffTarget]} generation is ready.</p>}
        {handoffState.status === "loading" && <p role="status">Generating {handoffTargetLabels[handoffTarget]} handoff…</p>}
        {handoffState.status === "unsupported" && <p role="status">Not available yet. {handoffState.message}</p>}
        {handoffState.status === "failed" && <p className="input-error" role="alert">{handoffState.message}</p>}
        {handoffState.status === "generated" && <>
          <details className="handoff-code-preview">
            <summary>Preview generated {handoffTargetLabels[handoffState.target]}</summary>
            <pre className="handoff-code"><code>{handoffState.code}</code></pre>
          </details>
          <div className="handoff-actions">
            <button className="button button-secondary" type="button" onClick={handleCopyHandoff}>Copy code</button>
            <button className="button button-secondary" type="button" onClick={handleDownloadHandoff}>Download {handoffTargetLabels[handoffState.target]}</button>
            {handoffState.copyMessage && <span role="status">{handoffState.copyMessage}</span>}
          </div>
        </>}

        <div className="handoff-bundle-card" style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--line)" }}>
          <div className="section-copy">
            <p className="eyebrow">DEVELOPER HANDOFF PACKAGE</p>
            <h3>Complete Handoff Specification</h3>
            <p>Download a comprehensive JSON package including canvas bounds, extracted design tokens (colors, typography, spacing), component inventory, UX findings, and code artifacts.</p>
          </div>
          <div style={{ marginTop: "12px" }}>
            <button
              className="button button-secondary"
              type="button"
              onClick={handleDownloadCompletePackage}
              disabled={!designInputId}
            >
              Download Handoff Package (JSON)
            </button>
            {bundleMessage && <p role="status" style={{ marginTop: "8px" }}>{bundleMessage}</p>}
          </div>
        </div>
      </section>

      <AuditCertificateCard
        projectId={projectId}
        projectName={projectName}
        baselineScore={baselineScore}
        currentScore={currentScore}
        auditIssues={auditIssues}
        improvementHistory={improvementHistory}
      />
    </>
  );
}

function isExportResult(value: unknown): value is ExportResult {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("status" in value)) return false;
  const result = value as Record<string, unknown>;
  if (result.status === "invalid_request") return typeof result.reason === "string";
  if (result.status === "unsupported" || result.status === "failed") {
    return typeof result.projectId === "string" &&
      typeof result.designInputId === "string" &&
      typeof result.format === "string" &&
      EXPORT_FORMATS.includes(result.format as ExportFormat) &&
      typeof result.reason === "string";
  }
  return result.status === "success" &&
    typeof result.projectId === "string" &&
    typeof result.designInputId === "string" &&
    typeof result.format === "string" &&
    EXPORT_FORMATS.includes(result.format as ExportFormat) &&
    typeof result.fileName === "string" &&
    typeof result.mimeType === "string";
}

function isHandoffResult(value: unknown): value is HandoffResult {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("status" in value)) return false;
  const result = value as Record<string, unknown>;
  if (result.status === "invalid_request") return typeof result.reason === "string";
  if (result.status === "unsupported" || result.status === "provider_error") {
    return typeof result.projectId === "string" &&
      typeof result.designInputId === "string" &&
      typeof result.target === "string" &&
      HANDOFF_TARGETS.includes(result.target as HandoffTarget) &&
      typeof result.reason === "string";
  }
  return result.status === "generated" &&
    typeof result.projectId === "string" &&
    typeof result.designInputId === "string" &&
    typeof result.target === "string" &&
    HANDOFF_TARGETS.includes(result.target as HandoffTarget) &&
    typeof result.code === "string" &&
    typeof result.mimeType === "string";
}
