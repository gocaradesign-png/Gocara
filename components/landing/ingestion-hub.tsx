"use client";

import React, { useState, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { FigmaIcon } from "@/components/auth/social-icons";
import { GlobeIcon, ImageIcon, ShieldIcon } from "@/components/ui/icons";
import { useSession } from "@/lib/auth/client";

export type IngestionTab = "upload" | "website" | "figma";

export interface IngestionHubProps {
  isAuthenticated?: boolean;
  onRequireAuth?: () => void;
}

export function IngestionHub({
  isAuthenticated: isAuthenticatedProp,
  onRequireAuth,
}: IngestionHubProps = {}) {
  const router = useRouter();
  const { user } = useSession();
  const isAuthenticated =
    typeof isAuthenticatedProp === "boolean"
      ? isAuthenticatedProp
      : Boolean(user && !user.isGuest);

  const [activeTab, setActiveTab] = useState<IngestionTab>("upload");

  // Tab 1: Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tab 2: Website state
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");

  // Tab 3: Figma state
  const [figmaUrl, setFigmaUrl] = useState("");
  const [figmaToken, setFigmaToken] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function requireAuthGate(): boolean {
    if (isAuthenticated) return false;
    if (onRequireAuth) {
      onRequireAuth();
    } else {
      router.push("/login?mode=signup");
    }
    return true;
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (requireAuthGate()) return;
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        setErrorMessage("Please select an image file (PNG, JPG, WEBP).");
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        setErrorMessage("File exceeds 8MB maximum size limit.");
        return;
      }
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setErrorMessage(null);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (requireAuthGate()) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        setErrorMessage("Please drop an image file (PNG, JPG, WEBP).");
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        setErrorMessage("File exceeds 8MB maximum size limit.");
        return;
      }
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setErrorMessage(null);
    }
  }

  async function createProjectAndNavigate(
    projectName: string,
    description: string,
    queryParams?: string,
    pendingFile?: File,
  ) {
    setLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projectName,
          type: "WEBSITE",
          description,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        setErrorMessage(errData?.error || "Could not create project. Please try again.");
        return;
      }

      const data = await res.json().catch(() => null);
      if (!data?.project?.id) {
        setErrorMessage("Could not create project. Please try again.");
        return;
      }
      const targetId: string = data.project.id;

      if (pendingFile && typeof window !== "undefined") {
        try {
          const dataUrl = await fileToDataUrl(pendingFile);
          window.sessionStorage.setItem(
            `gocara-pending-upload-${targetId}`,
            JSON.stringify({
              name: pendingFile.name,
              type: pendingFile.type,
              dataUrl,
            }),
          );
        } catch {
          // Proceed even if sessionStorage quota is reached
        }
      }

      const suffix = queryParams ? `?${queryParams}` : "";
      router.push(`/projects/${targetId}${suffix}`);
    } catch {
      setErrorMessage("Could not create project. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (requireAuthGate()) return;
    if (!selectedFile) {
      setErrorMessage("Please choose or drop an image file to audit.");
      return;
    }
    const cleanName = selectedFile.name.replace(/\.[^/.]+$/, "").slice(0, 40);
    await createProjectAndNavigate(
      `Audit: ${cleanName}`,
      `Direct screenshot audit of ${selectedFile.name}`,
      "source=upload",
      selectedFile,
    );
  }

  async function handleWebsiteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (requireAuthGate()) return;
    const trimmed = websiteUrl.trim();
    if (!trimmed) {
      setErrorMessage("Please enter a website URL to audit.");
      return;
    }
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      setErrorMessage("Please enter a valid URL starting with https:// or http://");
      return;
    }

    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname;
      await createProjectAndNavigate(
        `Audit: ${host}`,
        `Live multi-viewport capture of ${trimmed} (${viewport})`,
        `source=website&captureUrl=${encodeURIComponent(trimmed)}&viewport=${viewport}`,
      );
    } catch {
      setErrorMessage("Please enter a valid website URL format.");
    }
  }

  async function handleFigmaSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (requireAuthGate()) return;
    const trimmed = figmaUrl.trim();
    if (!trimmed) {
      setErrorMessage("Please enter a Figma frame URL.");
      return;
    }
    if (!trimmed.includes("figma.com/")) {
      setErrorMessage("URL must be a valid link pointing to figma.com.");
      return;
    }

    await createProjectAndNavigate(
      "Figma Connected Workspace",
      "Two-way vector sync canvas connected to Figma frame.",
      `source=figma&figmaUrl=${encodeURIComponent(trimmed)}`,
    );
  }

  return (
    <div
      className="gc-ingestion-hub"
      style={{
        width: "100%",
        maxWidth: "840px",
        margin: "0 auto",
        background: "#ffffff",
        border: "1px solid #e6e3da",
        borderRadius: "16px",
        boxShadow: "0 2px 8px rgba(17, 22, 34, 0.04)",
        color: "#111622",
        boxSizing: "border-box",
      }}
      aria-label="Centralized 3-Way Design Ingestion Hub"
    >
      {/* Tab Selectors */}
      <div
        role="tablist"
        aria-label="Ingestion methods"
        className="gc-ingestion-tablist"
        style={{
          background: "#f7f5ed",
          padding: "4px",
          borderRadius: "10px",
          border: "1px solid #e6e3da",
          marginBottom: "24px",
          boxSizing: "border-box",
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "upload"}
          onClick={() => {
            setActiveTab("upload");
            setErrorMessage(null);
          }}
          className="gc-ingestion-tab"
          style={{
            border: activeTab === "upload" ? "1px solid #e6e3da" : "1px solid transparent",
            background: activeTab === "upload" ? "#ffffff" : "transparent",
            color: activeTab === "upload" ? "#111622" : "#657082",
            boxShadow: activeTab === "upload" ? "0 1px 2px rgba(17, 22, 34, 0.05)" : "none",
          }}
        >
          <ImageIcon size={16} />
          <span>Upload Image</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "website"}
          onClick={() => {
            setActiveTab("website");
            setErrorMessage(null);
          }}
          className="gc-ingestion-tab"
          style={{
            border: activeTab === "website" ? "1px solid #e6e3da" : "1px solid transparent",
            background: activeTab === "website" ? "#ffffff" : "transparent",
            color: activeTab === "website" ? "#111622" : "#657082",
            boxShadow: activeTab === "website" ? "0 1px 2px rgba(17, 22, 34, 0.05)" : "none",
          }}
        >
          <GlobeIcon size={16} />
          <span>Website URL</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "figma"}
          onClick={() => {
            setActiveTab("figma");
            setErrorMessage(null);
          }}
          className="gc-ingestion-tab"
          style={{
            border: activeTab === "figma" ? "1px solid #e6e3da" : "1px solid transparent",
            background: activeTab === "figma" ? "#ffffff" : "transparent",
            color: activeTab === "figma" ? "#111622" : "#657082",
            boxShadow: activeTab === "figma" ? "0 1px 2px rgba(17, 22, 34, 0.05)" : "none",
          }}
        >
          <FigmaIcon size={16} />
          <span>Figma Link</span>
        </button>
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: "12px 16px",
            marginBottom: "20px",
            borderRadius: "8px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            fontSize: "14px",
          }}
        >
          {errorMessage}
        </div>
      )}

      {/* TAB 1: SCREENSHOT / IMAGE UPLOAD */}
      {activeTab === "upload" && (
        <form onSubmit={handleUploadSubmit}>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => {
              if (requireAuthGate()) return;
              fileInputRef.current?.click();
            }}
            className="gc-ingestion-dropzone"
            style={{
              border: "1.5px dashed #d5d1c5",
              borderRadius: "12px",
              textAlign: "center",
              cursor: "pointer",
              background: "#fcfbf7",
              transition: "border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
              marginBottom: "20px",
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              style={{ display: "none" }}
            />

            {previewUrl ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
                <Image
                  src={previewUrl}
                  alt="Upload preview"
                  width={360}
                  height={180}
                  unoptimized
                  style={{
                    maxHeight: "180px",
                    width: "auto",
                    height: "auto",
                    maxWidth: "100%",
                    borderRadius: "8px",
                    objectFit: "contain",
                    border: "1px solid #e6e3da",
                  }}
                />
                <span style={{ fontSize: "14px", color: "#166534", fontWeight: 500 }}>
                  ✓ {selectedFile?.name} ({(selectedFile!.size / 1024).toFixed(0)} KB) — Click or drop to replace
                </span>
              </div>
            ) : (
              <div>
                <div
                  style={{
                    width: "44px",
                    height: "44px",
                    borderRadius: "10px",
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    margin: "0 auto 12px auto",
                    color: "#111622",
                  }}
                >
                  <ImageIcon size={20} />
                </div>
                <h3 style={{ fontSize: "16px", fontWeight: 500, margin: "0 0 6px 0", color: "#111622" }}>
                  Drop a UI screenshot or mockup here
                </h3>
                <p style={{ fontSize: "14px", color: "#657082", margin: 0 }}>
                  Supports PNG, JPG, or WEBP up to 8 MB
                </p>
              </div>
            )}
          </div>

          <div className="gc-ingestion-footer-row">
            <span style={{ fontSize: "13px", color: "#657082" }}>
              Evaluates contrast, tap targets, spacing, hierarchy, and visual balance
            </span>
            <button
              type="submit"
              disabled={loading || (isAuthenticated && !selectedFile)}
              onClick={(e) => {
                if (!isAuthenticated) {
                  e.preventDefault();
                  requireAuthGate();
                }
              }}
              className="gc-ingestion-submit-btn"
              style={{
                height: "44px",
                padding: "0 20px",
                background: !isAuthenticated || selectedFile ? "#111622" : "#e6e3da",
                color: !isAuthenticated || selectedFile ? "#ffffff" : "#657082",
                border: "none",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 500,
                cursor: !isAuthenticated || selectedFile ? "pointer" : "not-allowed",
                transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {!isAuthenticated
                ? "Sign Up Free to Audit →"
                : loading
                ? "Initializing..."
                : "Start UX Audit →"}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: LIVE WEBSITE CAPTURE */}
      {activeTab === "website" && (
        <form onSubmit={handleWebsiteSubmit}>
          <div style={{ marginBottom: "20px" }}>
            <label
              htmlFor="website-url-input"
              style={{ display: "block", fontSize: "14px", fontWeight: 500, color: "#111622", marginBottom: "8px" }}
            >
              Target website URL
            </label>
            <div className="gc-ingestion-url-row">
              <input
                id="website-url-input"
                type="url"
                required
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://example.com"
                className="gc-ingestion-url-input"
                style={{
                  minWidth: 0,
                  width: "100%",
                  height: "44px",
                  minHeight: "44px",
                  padding: "0 14px",
                  fontSize: "14px",
                  background: "#fcfbf7",
                  border: "1px solid #d5d1c5",
                  borderRadius: "8px",
                  color: "#111622",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
              <button
                type="submit"
                disabled={loading}
                onClick={(e) => {
                  if (!isAuthenticated) {
                    e.preventDefault();
                    requireAuthGate();
                  }
                }}
                className="gc-ingestion-submit-btn"
                style={{
                  height: "44px",
                  padding: "0 20px",
                  background: "#111622",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontWeight: 500,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {!isAuthenticated
                  ? "Sign Up Free to Capture →"
                  : loading
                  ? "Capturing..."
                  : "Capture & Audit →"}
              </button>
            </div>
          </div>

          <div className="gc-ingestion-viewport-row">
            {/* Viewport Selectors */}
            <div className="gc-ingestion-viewport-pills" role="group" aria-label="Capture viewport preset">
              <span className="gc-ingestion-viewport-label">Viewport</span>
              <button
                type="button"
                aria-pressed={viewport === "desktop"}
                onClick={() => setViewport("desktop")}
                className="gc-ingestion-vp-btn"
                style={{
                  border: viewport === "desktop" ? "1px solid #111622" : "1px solid #e6e3da",
                  background: viewport === "desktop" ? "#111622" : "#fcfbf7",
                  color: viewport === "desktop" ? "#ffffff" : "#3c4453",
                }}
              >
                Desktop (1280×800)
              </button>
              <button
                type="button"
                aria-pressed={viewport === "tablet"}
                onClick={() => setViewport("tablet")}
                className="gc-ingestion-vp-btn"
                style={{
                  border: viewport === "tablet" ? "1px solid #111622" : "1px solid #e6e3da",
                  background: viewport === "tablet" ? "#111622" : "#fcfbf7",
                  color: viewport === "tablet" ? "#ffffff" : "#3c4453",
                }}
              >
                Tablet (820×1000)
              </button>
              <button
                type="button"
                aria-pressed={viewport === "mobile"}
                onClick={() => setViewport("mobile")}
                className="gc-ingestion-vp-btn"
                style={{
                  border: viewport === "mobile" ? "1px solid #111622" : "1px solid #e6e3da",
                  background: viewport === "mobile" ? "#111622" : "#fcfbf7",
                  color: viewport === "mobile" ? "#ffffff" : "#3c4453",
                }}
              >
                Mobile (390×844)
              </button>
            </div>

            <span style={{ fontSize: "13px", color: "#657082", display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <ShieldIcon size={14} />
              <span>SSRF-protected capture</span>
            </span>
          </div>

          {/* Genuine Viewport-Aware Capture Preview */}
          <div
            data-testid="ingestion-viewport-preview"
            data-selected-viewport={viewport}
            className="gc-ingestion-preview-well"
          >
            <div className={`gc-ingestion-preview-device gc-ingestion-preview-${viewport}`}>
              <div className="gc-ingestion-preview-bar">
                <span className="gc-ingestion-preview-url">
                  {websiteUrl.trim() || "https://example.com"}
                </span>
                <span className="gc-ingestion-preview-meta">
                  {viewport === "desktop"
                    ? "Desktop · 1280×800"
                    : viewport === "tablet"
                    ? "Tablet · 820×1000"
                    : "Mobile · 390×844"}
                </span>
              </div>

              <div className="gc-ingestion-preview-canvas">
                <div className="gc-ingestion-preview-nav">
                  <strong>Acme Studio</strong>
                  {viewport === "desktop" ? (
                    <span className="gc-ingestion-preview-links">Products · Pricing · Docs</span>
                  ) : (
                    <span className="gc-ingestion-preview-menu" aria-hidden="true">Menu</span>
                  )}
                </div>

                <div
                  className={`gc-ingestion-preview-hero ${
                    viewport === "desktop" ? "is-desktop" : viewport === "tablet" ? "is-tablet" : "is-mobile"
                  }`}
                >
                  <div>
                    <div className="gc-ingestion-preview-title">
                      Clear hierarchy at every breakpoint
                    </div>
                    <div className="gc-ingestion-preview-sub">
                      {viewport === "desktop"
                        ? "Multi-column desktop hero with contrast, spacing & CTA targets audited."
                        : viewport === "tablet"
                        ? "Two-column tablet structure with balanced card gutters."
                        : "Single-column mobile layout with 44px touch targets."}
                    </div>
                    <span className="gc-ingestion-preview-cta">Primary Action</span>
                  </div>
                  {viewport === "desktop" && (
                    <div className="gc-ingestion-preview-aside" aria-hidden="true">
                      <span />
                      <span />
                    </div>
                  )}
                </div>

                <div
                  className={`gc-ingestion-preview-cards ${
                    viewport === "desktop" ? "cols-3" : viewport === "tablet" ? "cols-2" : "cols-1"
                  }`}
                >
                  <div className="gc-ingestion-preview-mini-card">Contrast 4.5:1+</div>
                  <div className="gc-ingestion-preview-mini-card">Spacing Grid</div>
                  {viewport === "desktop" && (
                    <div className="gc-ingestion-preview-mini-card">CTA Hierarchy</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: FIGMA FRAME IMPORT */}
      {activeTab === "figma" && (
        <form onSubmit={handleFigmaSubmit}>
          <div style={{ marginBottom: "16px" }}>
            <label
              htmlFor="figma-url-input"
              style={{ display: "block", fontSize: "14px", fontWeight: 500, color: "#111622", marginBottom: "8px" }}
            >
              Figma frame or file URL
            </label>
            <input
              id="figma-url-input"
              type="url"
              required
              value={figmaUrl}
              onChange={(e) => setFigmaUrl(e.target.value)}
              placeholder="https://figma.com/design/:fileId/:fileName?node-id=1:2"
              style={{
                width: "100%",
                height: "44px",
                padding: "0 14px",
                fontSize: "14px",
                background: "#fcfbf7",
                border: "1px solid #d5d1c5",
                borderRadius: "8px",
                color: "#111622",
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          <div style={{ marginBottom: "20px" }}>
            <label
              htmlFor="figma-token-input"
              style={{ display: "block", fontSize: "14px", fontWeight: 500, color: "#111622", marginBottom: "8px" }}
            >
              Figma personal access token{" "}
              <span style={{ fontWeight: 400, color: "#657082" }}>(optional for private frames)</span>
            </label>
            <input
              id="figma-token-input"
              type="password"
              value={figmaToken}
              onChange={(e) => setFigmaToken(e.target.value)}
              placeholder="figd_..."
              style={{
                width: "100%",
                height: "44px",
                padding: "0 14px",
                fontSize: "14px",
                background: "#fcfbf7",
                border: "1px solid #d5d1c5",
                borderRadius: "8px",
                color: "#111622",
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          <div className="gc-ingestion-footer-row">
            <span style={{ fontSize: "13px", color: "#166534", fontWeight: 500 }}>
              Frame hierarchy inspection and Bridge sync ready
            </span>
            <button
              type="submit"
              disabled={loading}
              onClick={(e) => {
                if (!isAuthenticated) {
                  e.preventDefault();
                  requireAuthGate();
                }
              }}
              className="gc-ingestion-submit-btn"
              style={{
                height: "44px",
                padding: "0 20px",
                background: "#111622",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              {!isAuthenticated
                ? "Sign Up Free to Connect →"
                : loading
                ? "Connecting..."
                : "Import & Connect Canvas →"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to encode file"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}
