"use client";

import { useEffect, useState } from "react";
import type { FigmaBridgeMutationManifest } from "@/lib/figma/bridge-mutation-builder";
import { formatMutationSummary } from "@/lib/figma/bridge-mutation-builder";
import { CloseIcon } from "@/components/ui/icons";

export interface FigmaBridgeSyncData {
  syncCode: string;
  deepLinkUrl: string | null;
  webUrl: string | null;
  expiresAt: string;
  manifest: FigmaBridgeMutationManifest;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isLoading: boolean;
  error: string | null;
  data: FigmaBridgeSyncData | null;
  onRetry: () => void;
}

export function FigmaBridgeModal({
  isOpen,
  onClose,
  isLoading,
  error,
  data,
  onRetry,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [showDetailedList, setShowDetailedList] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div
      className="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bridge-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog" style={{ maxWidth: "560px", maxHeight: "90vh", overflowY: "auto" }}>
        <div className="dialog-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
              <span className="figma-sync-badge" style={{ background: "#edf5ef", color: "#166534", border: "1px solid #c5decb", borderRadius: "6px", padding: "2px 8px", fontSize: "12px", fontWeight: 500 }}>Live bridge</span>
              <h2 id="bridge-modal-title" style={{ margin: 0 }}>Sync to Figma</h2>
            </div>
            <p>Export actionable design mutations directly to your Figma canvas via the official Gocara Bridge plugin.</p>
          </div>
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            aria-label="Close dialog"
            style={{ padding: "6px", minHeight: "32px", width: "32px" }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {isLoading && (
          <div style={{ textAlign: "center", padding: "32px 16px" }}>
            <p style={{ fontWeight: 500, color: "#111622" }}>Calculating node mutations…</p>
            <p style={{ fontSize: "13px", color: "#657082" }}>Diffing canvas elements and preparing sync session.</p>
          </div>
        )}

        {error && (
          <div style={{ padding: "16px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", marginBottom: "16px" }}>
            <p style={{ color: "#991b1b", fontWeight: 500, margin: "0 0 6px 0", fontSize: "13px" }}>Failed to prepare Figma sync session</p>
            <p style={{ color: "#b91c1c", margin: 0, fontSize: "12px" }}>{error}</p>
            <button
              type="button"
              className="button button-secondary"
              onClick={onRetry}
              style={{ marginTop: "12px" }}
            >
              Retry
            </button>
          </div>
        )}

        {!isLoading && !error && data && (
          <div>
            {/* Summary Banner */}
            <div
              style={{
                background: "#f7f5ed",
                border: "1px solid #e6e3da",
                borderRadius: "8px",
                padding: "12px 16px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <strong style={{ color: "#111622", fontSize: "13px", fontWeight: 500 }}>Mutation manifest</strong>
                <span style={{ background: "#ffffff", color: "#166534", border: "1px solid #c5decb", padding: "2px 8px", borderRadius: "6px", fontSize: "12px", fontWeight: 500, fontVariantNumeric: "tabular-nums" }}>
                  {data.manifest.totalMutations} canvas change{data.manifest.totalMutations === 1 ? "" : "s"}
                </span>
              </div>
              <p style={{ color: "#3c4453", fontSize: "13px", margin: 0 }}>
                {formatMutationSummary(data.manifest.summary)}
              </p>
            </div>

            {/* Step 1: Sync Code */}
            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, color: "#657082", marginBottom: "6px" }}>
                1. Sync session code (Figma plugin)
              </label>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  borderRadius: "8px",
                  padding: "10px 14px",
                }}
              >
                <div
                  style={{
                    flex: 1,
                    fontFamily: "var(--gc-font-mono)",
                    fontSize: "20px",
                    fontWeight: 500,
                    letterSpacing: "0.2em",
                    color: "#111622",
                  }}
                >
                  {data.syncCode}
                </div>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => handleCopyCode(data.syncCode)}
                  style={{ padding: "8px 16px", fontSize: "13px" }}
                >
                  {copied ? "Copied" : "Copy Code"}
                </button>
              </div>
              <small style={{ display: "block", marginTop: "4px", color: "#657082", fontSize: "12px" }}>
                Session expires at {new Date(data.expiresAt).toLocaleTimeString()} (valid for 30 minutes)
              </small>
            </div>

            {/* Step 2: Open Figma Desktop or Web */}
            <div style={{ marginBottom: "20px" }}>
              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, color: "#657082", marginBottom: "6px" }}>
                2. Open target Figma file
              </label>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {data.deepLinkUrl ? (
                  <a
                    href={data.deepLinkUrl}
                    className="button button-secondary"
                    style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "6px" }}
                  >
                    <span>⚡ Open in Figma Desktop (DeepLink)</span>
                  </a>
                ) : null}
                {data.webUrl ? (
                  <a
                    href={data.webUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="button button-secondary"
                    style={{ textDecoration: "none" }}
                  >
                    Open in Figma Web ↗
                  </a>
                ) : null}
              </div>
            </div>

            {/* Step 3: Instructions */}
            <div style={{ marginBottom: "20px", background: "#fcfbf7", borderRadius: "10px", padding: "14px 16px", border: "1px solid #e6e3da" }}>
              <label style={{ display: "block", fontSize: "13px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#166534", marginBottom: "8px" }}>
                3. Run Gocara Bridge Plugin in Figma
              </label>
              <ol style={{ paddingLeft: "18px", margin: 0, fontSize: "14px", color: "#3c4453", lineHeight: "1.6" }}>
                <li>In Figma, open your document file.</li>
                <li>Go to <strong>Plugins &gt; Development &gt; Gocara Bridge</strong> (from <code>packages/figma-plugin</code>).</li>
                <li>Enter the 6-character code <strong>{data.syncCode}</strong> and click <strong>Connect</strong>.</li>
                <li>Preview the pending node changes and click <strong>Review &amp; Accept</strong> to apply.</li>
              </ol>
            </div>

            {/* Expandable Mutations List */}
            {data.manifest.mutations.length > 0 && (
              <div style={{ marginBottom: "16px" }}>
                <button
                  type="button"
                  onClick={() => setShowDetailedList(!showDetailedList)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--muted)",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    padding: 0,
                    textDecoration: "underline",
                  }}
                >
                  {showDetailedList ? "Hide detailed changes list ▲" : `View all ${data.manifest.totalMutations} pending node mutations ▼`}
                </button>

                {showDetailedList && (
                  <div style={{ marginTop: "10px", maxHeight: "200px", overflowY: "auto", border: "1px solid var(--line)", borderRadius: "6px", padding: "8px", background: "#fff" }}>
                    {data.manifest.mutations.map((mut, idx) => (
                      <div key={idx} style={{ padding: "6px 8px", borderBottom: idx < data.manifest.mutations.length - 1 ? "1px solid #f0f0f0" : "none", fontSize: "11px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "2px" }}>
                          <span style={{ fontFamily: "monospace", color: "#666" }}>Node #{mut.nodeId}</span>
                          <span style={{ fontWeight: 600, textTransform: "uppercase", fontSize: "10px", color: "#236249" }}>{mut.category}</span>
                        </div>
                        <div>{mut.description}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="dialog-actions" style={{ marginTop: "20px" }}>
              <button type="button" className="button button-primary" onClick={onClose} style={{ width: "100%" }}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
