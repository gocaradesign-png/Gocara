"use client";

import { type ChangeEvent, useEffect, useState } from "react";
import { CloseIcon } from "@/components/ui/icons";
import {
  reconstructScreenshotFile,
  type ScreenshotReconstructionResult,
} from "@/lib/reconstruction/screenshot-reconstructor";
import {
  deriveDesignToCodeTitle,
  generateDirectCodeFromReconstruction,
  validateDesignToCodeScreenshotMeta,
  type DirectCodeGenerationOutput,
} from "@/lib/workspace/design-to-code";
import {
  UX_AUDIT_EXPORT_FORMAT_OPTIONS,
  type UxAuditExportFormat,
} from "@/lib/workspace/ux-audit-export";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function DesignToCodeDialog({ isOpen, onClose }: Props) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [componentTitle, setComponentTitle] = useState("");
  const [targetFormat, setTargetFormat] = useState<UxAuditExportFormat>("react-tailwind");
  const [reconstruction, setReconstruction] = useState<ScreenshotReconstructionResult | null>(null);
  const [generatedOutput, setGeneratedOutput] = useState<DirectCodeGenerationOutput | null>(null);
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  function resetAll() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setComponentTitle("");
    setTargetFormat("react-tailwind");
    setReconstruction(null);
    setGeneratedOutput(null);
    setActiveFileIndex(0);
    setIsGenerating(false);
    setCopiedPath(null);
    setError(null);
  }

  function dismiss() {
    resetAll();
    onClose();
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const validation = validateDesignToCodeScreenshotMeta(file);
    if (!validation.valid) {
      setError(validation.error ?? "Invalid screenshot file.");
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setError(null);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setComponentTitle(deriveDesignToCodeTitle(file.name));
    setReconstruction(null);
    setGeneratedOutput(null);
    setActiveFileIndex(0);
  }

  async function handleGenerateCode() {
    if (!selectedFile || isGenerating) return;

    setIsGenerating(true);
    setError(null);
    try {
      const recon =
        reconstruction ??
        (await reconstructScreenshotFile(selectedFile, {
          projectId: "direct-design-to-code",
          sourceLabel: selectedFile.name,
        }));
      setReconstruction(recon);

      const safeTitle = componentTitle.trim() || deriveDesignToCodeTitle(selectedFile.name);
      const output = generateDirectCodeFromReconstruction(recon, targetFormat, safeTitle);
      if (!output.allowed || output.files.length === 0) {
        setGeneratedOutput(null);
        setError(output.reason ?? "Could not generate code from this screenshot.");
        return;
      }

      setGeneratedOutput(output);
      setActiveFileIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Design to Code conversion failed.");
    } finally {
      setIsGenerating(false);
    }
  }

  function handleTargetChange(nextFormat: UxAuditExportFormat) {
    setTargetFormat(nextFormat);
    if (reconstruction?.supported && reconstruction.document) {
      const safeTitle =
        componentTitle.trim() || (selectedFile ? deriveDesignToCodeTitle(selectedFile.name) : "UploadedScreen");
      const output = generateDirectCodeFromReconstruction(reconstruction, nextFormat, safeTitle);
      if (output.allowed && output.files.length > 0) {
        setGeneratedOutput(output);
        setActiveFileIndex(0);
        setError(null);
      }
    }
  }

  async function handleCopyFile(path: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedPath(path);
      setTimeout(() => setCopiedPath((current) => (current === path ? null : current)), 2000);
    } catch {
      setCopiedPath(null);
    }
  }

  function handleDownloadFile(path: string, content: string) {
    const fileName = path.split("/").pop() || "generated-code.txt";
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const activeFile = generatedOutput?.files[activeFileIndex] ?? generatedOutput?.files[0] ?? null;

  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        className="create-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="design-to-code-title"
        data-testid="design-to-code-dialog"
        style={{
          maxWidth: generatedOutput ? "760px" : "560px",
          maxHeight: "90vh",
          overflowY: "auto",
          background: "#FDFCF9",
          borderColor: "#E5E2D9",
        }}
      >
        <button
          className="dialog-close"
          type="button"
          onClick={dismiss}
          aria-label="Close Design to Code dialog"
          style={{ display: "grid", placeItems: "center" }}
        >
          <CloseIcon size={16} />
        </button>

        <span
          style={{
            display: "inline-block",
            fontSize: "11.5px",
            fontWeight: 600,
            padding: "3px 10px",
            borderRadius: "999px",
            background: "#F9F8F4",
            border: "1px solid #E5E2D9",
            color: "#334155",
            marginBottom: "10px",
          }}
        >
          Direct Conversion
        </span>

        <h2 id="design-to-code-title" style={{ margin: "0 0 6px", color: "#0F172A" }}>
          Convert Design to Code
        </h2>
        <p style={{ margin: "0 0 18px", fontSize: "14px", color: "#475569", lineHeight: 1.5 }}>
          Upload a UI screenshot, pick your framework target, and generate code directly without running a full UX audit.
        </p>

        {error && (
          <div
            role="alert"
            style={{
              padding: "10px 14px",
              marginBottom: "16px",
              borderRadius: "8px",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: "13.5px",
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div>
            <label htmlFor="dtc-screenshot-input" style={{ marginBottom: "6px", display: "block" }}>
              1. Upload screenshot (PNG, JPG, or WebP under 8 MB)
            </label>
            <input
              id="dtc-screenshot-input"
              data-testid="dtc-screenshot-input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              style={{
                background: "#F9F8F4",
                border: "1px dashed #CBD5E1",
                borderRadius: "10px",
                padding: "12px",
                cursor: "pointer",
              }}
            />
            {previewUrl && selectedFile && (
              <div
                style={{
                  marginTop: "10px",
                  padding: "10px",
                  borderRadius: "10px",
                  background: "#F9F8F4",
                  border: "1px solid #E5E2D9",
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt={selectedFile.name}
                  style={{
                    width: "72px",
                    height: "52px",
                    objectFit: "cover",
                    borderRadius: "6px",
                    border: "1px solid #E5E2D9",
                    background: "#FFFFFF",
                  }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "13px", fontWeight: 600, color: "#0F172A", wordBreak: "break-word" }}>
                    {selectedFile.name}
                  </div>
                  <div style={{ fontSize: "12px", color: "#64748B" }}>
                    {Math.max(1, Math.round(selectedFile.size / 1024))} KB
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="dtc-component-name">Component or screen name</label>
            <input
              id="dtc-component-name"
              type="text"
              value={componentTitle}
              onChange={(event) => setComponentTitle(event.target.value)}
              placeholder="e.g. CheckoutScreen"
            />
          </div>

          <div>
            <label htmlFor="dtc-target-format">2. Choose code target</label>
            <div
              id="dtc-target-format"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "8px",
              }}
            >
              {UX_AUDIT_EXPORT_FORMAT_OPTIONS.map((option) => {
                const selected = targetFormat === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    data-testid={`dtc-target-${option.id}`}
                    aria-pressed={selected}
                    onClick={() => handleTargetChange(option.id)}
                    style={{
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      background: selected ? "#0F172A" : "#F9F8F4",
                      color: selected ? "#FFFFFF" : "#0F172A",
                      border: selected ? "1px solid #0F172A" : "1px solid #E5E2D9",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!generatedOutput && (
            <div className="dialog-actions" style={{ marginTop: "4px" }}>
              <button className="button button-secondary" type="button" onClick={dismiss} disabled={isGenerating}>
                Cancel
              </button>
              <button
                className="button button-primary"
                type="button"
                data-testid="dtc-generate-btn"
                onClick={() => void handleGenerateCode()}
                disabled={!selectedFile || isGenerating}
              >
                {isGenerating ? "Converting screenshot…" : "Generate Code →"}
              </button>
            </div>
          )}

          {generatedOutput && activeFile && (
            <div
              data-testid="dtc-code-output"
              style={{
                borderTop: "1px solid #E5E2D9",
                paddingTop: "16px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {generatedOutput.files.map((file, idx) => (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setActiveFileIndex(idx)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "8px",
                        border: activeFileIndex === idx ? "1px solid #0F172A" : "1px solid #E5E2D9",
                        background: activeFileIndex === idx ? "#0F172A" : "#F9F8F4",
                        color: activeFileIndex === idx ? "#FFFFFF" : "#0F172A",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {file.path}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="button button-secondary"
                    style={{ padding: "6px 12px", fontSize: "12px" }}
                    onClick={() => void handleCopyFile(activeFile.path, activeFile.content)}
                  >
                    {copiedPath === activeFile.path ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    className="button button-primary"
                    style={{ padding: "6px 12px", fontSize: "12px" }}
                    onClick={() => handleDownloadFile(activeFile.path, activeFile.content)}
                  >
                    Download
                  </button>
                </div>
              </div>

              <pre
                style={{
                  margin: 0,
                  padding: "14px",
                  borderRadius: "10px",
                  background: "#0F172A",
                  color: "#F8FAFC",
                  fontSize: "12px",
                  lineHeight: 1.55,
                  maxHeight: "300px",
                  overflow: "auto",
                }}
              >
                <code>{activeFile.content}</code>
              </pre>

              {generatedOutput.limitations.length > 0 && (
                <div
                  style={{
                    fontSize: "12px",
                    color: "#475569",
                    background: "#F9F8F4",
                    border: "1px solid #E5E2D9",
                    borderRadius: "8px",
                    padding: "8px 12px",
                  }}
                >
                  {generatedOutput.limitations[0]}
                </div>
              )}

              <div className="dialog-actions" style={{ marginTop: "4px" }}>
                <button className="button button-secondary" type="button" onClick={resetAll}>
                  Convert another screenshot
                </button>
                <button className="button button-primary" type="button" onClick={dismiss}>
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
