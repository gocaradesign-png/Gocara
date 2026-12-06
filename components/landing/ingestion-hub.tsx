"use client";

import React, { useState, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { FigmaIcon } from "@/components/auth/social-icons";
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

      let targetId = `ingest-${Date.now()}`;
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.project?.id) {
          targetId = data.project.id;
        }
      }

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
      const fallbackId = `ingest-${Date.now()}`;
      const suffix = queryParams ? `?${queryParams}` : "";
      router.push(`/projects/${fallbackId}${suffix}`);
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
      style={{
        width: "100%",
        maxWidth: "840px",
        margin: "0 auto",
        background: "rgba(17, 24, 39, 0.95)",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        borderRadius: "20px",
        padding: "32px",
        boxShadow: "0 25px 60px -15px rgba(0, 0, 0, 0.8), 0 0 40px rgba(16, 185, 129, 0.12)",
        backdropFilter: "blur(20px)",
        color: "#ffffff",
      }}
      aria-label="Centralized 3-Way Design Ingestion Hub"
    >
      {/* Tab Selectors */}
      <div
        role="tablist"
        aria-label="Ingestion methods"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: "8px",
          background: "#090d16",
          padding: "6px",
          borderRadius: "14px",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          marginBottom: "28px",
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
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            padding: "12px 14px",
            fontSize: "15px",
            fontWeight: 700,
            borderRadius: "10px",
            border: "none",
            cursor: "pointer",
            transition: "all 0.2s ease",
            background: activeTab === "upload" ? "#111827" : "transparent",
            color: activeTab === "upload" ? "#10b981" : "#94a3b8",
            boxShadow: activeTab === "upload" ? "0 2px 10px rgba(0,0,0,0.5)" : "none",
          }}
        >
          <span style={{ fontSize: "16px" }}>📸</span>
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
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            padding: "12px 14px",
            fontSize: "15px",
            fontWeight: 700,
            borderRadius: "10px",
            border: "none",
            cursor: "pointer",
            transition: "all 0.2s ease",
            background: activeTab === "website" ? "#111827" : "transparent",
            color: activeTab === "website" ? "#10b981" : "#94a3b8",
            boxShadow: activeTab === "website" ? "0 2px 10px rgba(0,0,0,0.5)" : "none",
          }}
        >
          <span style={{ fontSize: "16px" }}>🌐</span>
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
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            padding: "12px 14px",
            fontSize: "15px",
            fontWeight: 700,
            borderRadius: "10px",
            border: "none",
            cursor: "pointer",
            transition: "all 0.2s ease",
            background: activeTab === "figma" ? "#111827" : "transparent",
            color: activeTab === "figma" ? "#10b981" : "#94a3b8",
            boxShadow: activeTab === "figma" ? "0 2px 10px rgba(0,0,0,0.5)" : "none",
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
            borderRadius: "10px",
            background: "rgba(239, 68, 68, 0.12)",
            border: "1px solid rgba(239, 68, 68, 0.3)",
            color: "#f87171",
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
            style={{
              border: "2px dashed rgba(16, 185, 129, 0.4)",
              borderRadius: "14px",
              padding: "36px 20px",
              textAlign: "center",
              cursor: "pointer",
              background: "rgba(9, 13, 22, 0.72)",
              transition: "all 0.2s ease",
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
                    border: "1px solid rgba(255,255,255,0.1)",
                  }}
                />
                <span style={{ fontSize: "14px", color: "#10b981", fontWeight: 600 }}>
                  ✓ {selectedFile?.name} ({(selectedFile!.size / 1024).toFixed(0)} KB) — Click or drop to replace
                </span>
              </div>
            ) : (
              <div>
                <div
                  style={{
                    width: "52px",
                    height: "52px",
                    borderRadius: "12px",
                    background: "rgba(16, 185, 129, 0.12)",
                    border: "1px solid rgba(16, 185, 129, 0.3)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    margin: "0 auto 14px auto",
                    fontSize: "24px",
                  }}
                >
                  📸
                </div>
                <h3 style={{ fontSize: "18px", fontWeight: 700, margin: "0 0 6px 0", color: "#ffffff" }}>
                  Drag &amp; drop your screenshot or mockup here
                </h3>
                <p style={{ fontSize: "14px", color: "#cbd5e1", margin: 0 }}>
                  Supports high-DPI PNG, JPG, or WEBP up to 8MB
                </p>
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <span style={{ fontSize: "14px", color: "#94a3b8" }}>
              ⚡ Evaluates 8 core UX pillars (WCAG AAA, Touch Targets, Contrast)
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
              style={{
                height: "48px",
                padding: "0 28px",
                background:
                  !isAuthenticated || selectedFile
                    ? "linear-gradient(135deg, #10b981 0%, #3b82f6 100%)"
                    : "#334155",
                color: "#ffffff",
                border: "none",
                borderRadius: "10px",
                fontSize: "16px",
                fontWeight: 700,
                cursor: !isAuthenticated || selectedFile ? "pointer" : "not-allowed",
                boxShadow:
                  !isAuthenticated || selectedFile
                    ? "0 4px 16px rgba(16, 185, 129, 0.3)"
                    : "none",
                transition: "all 0.15s ease",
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
              style={{ display: "block", fontSize: "15px", fontWeight: 600, color: "#e2e8f0", marginBottom: "8px" }}
            >
              Target Website URL
            </label>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <input
                id="website-url-input"
                type="url"
                required
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://example.com"
                style={{
                  flex: 1,
                  minWidth: "240px",
                  height: "48px",
                  padding: "0 16px",
                  fontSize: "15px",
                  background: "#090d16",
                  border: "1px solid rgba(255, 255, 255, 0.15)",
                  borderRadius: "10px",
                  color: "#ffffff",
                  outline: "none",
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
                style={{
                  height: "48px",
                  padding: "0 24px",
                  background: "linear-gradient(135deg, #10b981 0%, #3b82f6 100%)",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "10px",
                  fontSize: "16px",
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 4px 16px rgba(16, 185, 129, 0.3)",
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

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            {/* Viewport Selectors */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontSize: "14px", color: "#cbd5e1", fontWeight: 600 }}>Viewport:</span>
              <button
                type="button"
                onClick={() => setViewport("desktop")}
                style={{
                  padding: "8px 14px",
                  fontSize: "14px",
                  borderRadius: "8px",
                  border: viewport === "desktop" ? "1px solid #10b981" : "1px solid rgba(255,255,255,0.12)",
                  background: viewport === "desktop" ? "rgba(16, 185, 129, 0.15)" : "#090d16",
                  color: viewport === "desktop" ? "#10b981" : "#e2e8f0",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                🖥 Desktop (1280×800)
              </button>
              <button
                type="button"
                onClick={() => setViewport("tablet")}
                style={{
                  padding: "8px 14px",
                  fontSize: "14px",
                  borderRadius: "8px",
                  border: viewport === "tablet" ? "1px solid #10b981" : "1px solid rgba(255,255,255,0.12)",
                  background: viewport === "tablet" ? "rgba(16, 185, 129, 0.15)" : "#090d16",
                  color: viewport === "tablet" ? "#10b981" : "#e2e8f0",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                📱 Tablet (820×1000)
              </button>
              <button
                type="button"
                onClick={() => setViewport("mobile")}
                style={{
                  padding: "8px 14px",
                  fontSize: "14px",
                  borderRadius: "8px",
                  border: viewport === "mobile" ? "1px solid #10b981" : "1px solid rgba(255,255,255,0.12)",
                  background: viewport === "mobile" ? "rgba(16, 185, 129, 0.15)" : "#090d16",
                  color: viewport === "mobile" ? "#10b981" : "#e2e8f0",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                📲 Mobile (390×844)
              </button>
            </div>

            <span style={{ fontSize: "14px", color: "#94a3b8" }}>
              🔒 Enterprise SSRF Firewall Protected
            </span>
          </div>
        </form>
      )}

      {/* TAB 3: FIGMA FRAME IMPORT */}
      {activeTab === "figma" && (
        <form onSubmit={handleFigmaSubmit}>
          <div style={{ marginBottom: "16px" }}>
            <label
              htmlFor="figma-url-input"
              style={{ display: "block", fontSize: "15px", fontWeight: 600, color: "#e2e8f0", marginBottom: "8px" }}
            >
              Figma Frame or File URL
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
                height: "48px",
                padding: "0 16px",
                fontSize: "15px",
                background: "#090d16",
                border: "1px solid rgba(255, 255, 255, 0.15)",
                borderRadius: "10px",
                color: "#ffffff",
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          <div style={{ marginBottom: "20px" }}>
            <label
              htmlFor="figma-token-input"
              style={{ display: "block", fontSize: "15px", fontWeight: 600, color: "#e2e8f0", marginBottom: "8px" }}
            >
              Figma Personal Access Token{" "}
              <span style={{ fontWeight: 400, color: "#94a3b8" }}>(optional for private canvases)</span>
            </label>
            <input
              id="figma-token-input"
              type="password"
              value={figmaToken}
              onChange={(e) => setFigmaToken(e.target.value)}
              placeholder="figd_••••••••••••••••••••••••"
              style={{
                width: "100%",
                height: "48px",
                padding: "0 16px",
                fontSize: "15px",
                background: "#090d16",
                border: "1px solid rgba(255, 255, 255, 0.15)",
                borderRadius: "10px",
                color: "#ffffff",
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <span style={{ fontSize: "14px", color: "#10b981", fontWeight: 600 }}>
              ❖ Frame Inspection Ready · Design tokens &amp; layer hierarchy audit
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
              style={{
                height: "48px",
                padding: "0 28px",
                background: "linear-gradient(135deg, #10b981 0%, #3b82f6 100%)",
                color: "#ffffff",
                border: "none",
                borderRadius: "10px",
                fontSize: "16px",
                fontWeight: 700,
                cursor: "pointer",
                boxShadow: "0 4px 16px rgba(16, 185, 129, 0.3)",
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
