"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import type { AuditIssue } from "@/lib/domain/audit";
import type { VisualSystemCompileResult } from "@/lib/audit/visual-system-compiler";
import type {
  DesignRecommendationSet,
  RecommendedVisualSystem,
  VisualDirectionAlternative,
} from "@/lib/domain/design-recommendation";
import type { EditorDocument, ScreenshotSource } from "@/lib/domain";
import type { DesignArtifactSnapshot, DualPaneFixItem } from "@/lib/workspace/dual-pane-helpers";
import {
  buildDesignDirectionViewModel,
  buildDesignRecommendationApiRequest,
  buildVisualSystemPreviewBundle,
  mapWorkspaceSourceToRecommendationSource,
} from "./design-direction-helpers";
import "./design-direction-section.css";

interface DesignDirectionSectionProps {
  projectId: string;
  projectName: string;
  document: EditorDocument;
  baselineDocument?: EditorDocument;
  currentSnapshot?: DesignArtifactSnapshot;
  screenshotUrl?: string;
  baselineImageSrc?: string;
  issues: AuditIssue[];
  fixes?: DualPaneFixItem[];
  baselineScore?: number;
  dualAxis?: {
    overall: number;
    uiScore: number;
    uxScore: number;
  };
  isLiveRedesignSupported?: boolean;
  inputSource?: ScreenshotSource;
  sourceLabel?: string;
  onApplyRecommendedVisualSystem?: (result: VisualSystemCompileResult) => void;
  onContinueToReview?: () => void;
}

function BufferedDesignIframe({
  html,
  title,
  testId,
  widthPx,
  heightPx,
  scale,
}: {
  html: string;
  title: string;
  testId: string;
  widthPx: number;
  heightPx: number;
  scale: number;
}) {
  const [buffer, setBuffer] = useState<{
    activeSlot: 0 | 1;
    activeHtml: string;
  }>(() => ({
    activeSlot: 0,
    activeHtml: html,
  }));

  const standbySlot: 0 | 1 = buffer.activeSlot === 0 ? 1 : 0;
  const slotHtml: [string, string] =
    buffer.activeSlot === 0 ? [buffer.activeHtml, html] : [html, buffer.activeHtml];

  return (
    <>
      {([0, 1] as const).map((slot) => {
        const isActive = buffer.activeSlot === slot;
        const frameHtml = slotHtml[slot];
        return (
          <iframe
            key={slot}
            sandbox="allow-scripts"
            srcDoc={frameHtml}
            title={isActive ? title : `${title} buffer`}
            aria-hidden={!isActive}
            tabIndex={isActive ? 0 : -1}
            scrolling="no"
            onLoad={() => {
              if (slot === standbySlot && frameHtml !== buffer.activeHtml) {
                setBuffer({ activeSlot: standbySlot, activeHtml: frameHtml });
              }
            }}
            data-testid={isActive ? testId : undefined}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: `${widthPx}px`,
              height: `${heightPx}px`,
              border: "none",
              background: "transparent",
              display: "block",
              overflow: "hidden",
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: "top left",
              zIndex: isActive ? 2 : 1,
              opacity: isActive ? 1 : 0,
              pointerEvents: isActive ? "auto" : "none",
            }}
          />
        );
      })}
    </>
  );
}

type AdvisorPresetId = "minimal" | "modern" | "high-contrast";

function resolvePresetVisualSystem(
  presetId: AdvisorPresetId,
  alternatives: ReadonlyArray<VisualDirectionAlternative>,
  fallbackSystem: RecommendedVisualSystem | undefined,
): RecommendedVisualSystem | undefined {
  const matchedAlt =
    presetId === "minimal"
      ? alternatives.find(
          (alt) =>
            alt.archetype === "minimal" || alt.archetypeLabel.toLowerCase().includes("minimal"),
        )
      : presetId === "modern"
        ? alternatives.find(
            (alt) => alt.archetype === "modern-saas" || alt.label.toLowerCase().includes("modern"),
          )
        : alternatives.find(
            (alt) =>
              alt.archetype === "premium" ||
              alt.archetype === "luxury" ||
              alt.label.toLowerCase().includes("high-contrast"),
          );

  if (matchedAlt) {
    return matchedAlt.visualSystem;
  }
  if (!fallbackSystem) return undefined;

  if (presetId === "minimal") {
    return {
      ...fallbackSystem,
      id: `${fallbackSystem.id}-preset-minimal`,
      visualDirection: "minimal",
      visualDirectionSummary: "Minimal · Crisp off-white canvas with restrained dark CTA",
      palette: {
        ...fallbackSystem.palette,
        name: "Minimal Restraint",
        background: "#FCFBF7",
        surface: "#FFFFFF",
        textPrimary: "#111622",
        textSecondary: "#4B5563",
        primaryAccent: "#111622",
        primaryAccentText: "#FFFFFF",
        borderSubtle: "#E6E3DA",
        rolesSummary: "Minimal Restraint",
        keepCurrentPalette: false,
      },
    };
  }

  if (presetId === "modern") {
    return {
      ...fallbackSystem,
      id: `${fallbackSystem.id}-preset-modern`,
      visualDirection: "modern-saas",
      visualDirectionSummary: "Modern · Slate off-white ground with cobalt CTA",
      palette: {
        ...fallbackSystem.palette,
        name: "Modern Clean",
        background: "#F8FAFC",
        surface: "#FFFFFF",
        textPrimary: "#0F172A",
        textSecondary: "#475569",
        primaryAccent: "#1D4ED8",
        primaryAccentText: "#FFFFFF",
        borderSubtle: "#E2E8F0",
        rolesSummary: "Modern Clean",
        keepCurrentPalette: false,
      },
    };
  }

  return {
    ...fallbackSystem,
    id: `${fallbackSystem.id}-preset-high-contrast`,
    visualDirection: "premium",
    visualDirectionSummary: "High-Contrast · Obsidian surface with crisp contrast & gold accent",
    palette: {
      ...fallbackSystem.palette,
      name: "High-Contrast Executive",
      background: "#0E1015",
      surface: "#171A21",
      textPrimary: "#F8FAFC",
      textSecondary: "#CBD5E1",
      primaryAccent: "#D4B475",
      primaryAccentText: "#111622",
      borderSubtle: "#2A303D",
      rolesSummary: "High-Contrast Executive",
      keepCurrentPalette: false,
    },
  };
}

export function DesignDirectionSection({
  projectId,
  projectName,
  document,
  baselineDocument,
  currentSnapshot,
  screenshotUrl,
  baselineImageSrc,
  issues,
  fixes = [],
  baselineScore = 0,
  dualAxis,
  isLiveRedesignSupported = true,
  inputSource,
  sourceLabel,
  onApplyRecommendedVisualSystem,
  onContinueToReview,
}: DesignDirectionSectionProps) {
  const [fetchState, setFetchState] = useState<{
    requestKey: string;
    data: DesignRecommendationSet | null;
    errorMessage: string | null;
  } | null>(null);
  const [showPreviewChangesList, setShowPreviewChangesList] = useState<boolean>(false);
  const [selectedAlternativeId, setSelectedAlternativeId] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<AdvisorPresetId | null>(null);
  const [appliedBannerMessage, setAppliedBannerMessage] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [previewPaneWidth, setPreviewPaneWidth] = useState<number>(520);

  const previewPaneRef = useRef<HTMLDivElement | null>(null);
  const beforeScrollRef = useRef<HTMLDivElement | null>(null);
  const afterScrollRef = useRef<HTMLDivElement | null>(null);
  const isSyncingScrollRef = useRef<boolean>(false);

  const source = mapWorkspaceSourceToRecommendationSource(document.source, inputSource);
  const auditId = issues[0]?.auditId ?? `audit-${document.id}`;
  const pageTitle = document.reconstruction?.pageTitle ?? sourceLabel ?? projectName;
  const isWebsiteCapturedHtml =
    document.source === "website-dom" &&
    Boolean(document.reconstruction?.capturedWebsiteSnapshot);

  const requestPayload = useMemo(
    () =>
      buildDesignRecommendationApiRequest({
        projectId,
        auditId,
        source,
        document,
        issues,
        pageTitle,
      }),
    [projectId, auditId, source, document, issues, pageTitle],
  );

  const activeRequestKey = `${projectId}:${auditId}:${document.id}:${source}:${retryNonce}`;

  useEffect(() => {
    const controller = new AbortController();
    const requestKeyAtStart = activeRequestKey;

    fetch("/api/design-recommendations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestPayload),
      signal: controller.signal,
    })
      .then(async (res) => {
        const payload = (await res.json().catch(() => null)) as
          | DesignRecommendationSet
          | { error?: string }
          | null;

        if (!res.ok) {
          const message =
            payload && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : "Unable to load visual presets.";
          throw new Error(message);
        }

        if (!controller.signal.aborted) {
          setFetchState({
            requestKey: requestKeyAtStart,
            data: payload as DesignRecommendationSet,
            errorMessage: null,
          });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setFetchState({
          requestKey: requestKeyAtStart,
          data: null,
          errorMessage:
            err instanceof Error ? err.message : "Unable to load visual presets.",
        });
      });

    return () => controller.abort();
  }, [activeRequestKey, requestPayload]);

  const isLoading = !fetchState || fetchState.requestKey !== activeRequestKey;
  const data = isLoading ? null : fetchState.data;
  const errorMessage = isLoading ? null : fetchState.errorMessage;

  const vm = useMemo(
    () =>
      buildDesignDirectionViewModel({
        isLoading,
        errorMessage,
        data,
      }),
    [isLoading, errorMessage, data],
  );

  const activeAlternative =
    vm.alternatives.find((alt) => alt.id === selectedAlternativeId) ?? vm.alternatives[0];
  const inferredPresetId: AdvisorPresetId =
    activeAlternative?.archetype === "minimal"
      ? "minimal"
      : activeAlternative?.archetype === "modern-saas"
        ? "modern"
        : activeAlternative?.archetype === "premium" || activeAlternative?.archetype === "luxury"
          ? "high-contrast"
          : "minimal";
  const effectivePresetId: AdvisorPresetId = selectedPresetId ?? inferredPresetId;
  const activeVisualSystem =
    selectedPresetId !== null
      ? resolvePresetVisualSystem(selectedPresetId, vm.alternatives, vm.recommendedVisualSystem)
      : (activeAlternative?.visualSystem ?? vm.recommendedVisualSystem);

  const applyAdvisorPreset = (presetId: AdvisorPresetId) => {
    setSelectedPresetId(presetId);
    const matchingAlternative =
      presetId === "minimal"
        ? vm.alternatives.find(
            (alt) =>
              alt.archetype === "minimal" || alt.archetypeLabel.toLowerCase().includes("minimal"),
          )
        : presetId === "modern"
          ? vm.alternatives.find(
              (alt) =>
                alt.archetype === "modern-saas" || alt.label.toLowerCase().includes("modern"),
            )
          : vm.alternatives.find(
              (alt) =>
                alt.archetype === "premium" ||
                alt.archetype === "luxury" ||
                alt.label.toLowerCase().includes("high-contrast"),
            );
    setSelectedAlternativeId(matchingAlternative?.id ?? null);
  };

  const previewBundle = useMemo(() => {
    if (!activeVisualSystem) return null;
    return buildVisualSystemPreviewBundle({
      visualSystem: activeVisualSystem,
      projectName,
      baseDocument: document,
      baselineDocument,
      baselineImageSrc,
      currentSnapshot,
      existingFixes: fixes,
      category: "full-system",
      recommendationIds: {
        ...(vm.colorDirection?.card.id ? { color: vm.colorDirection.card.id } : {}),
        ...(vm.typographyDirection?.card.id ? { typography: vm.typographyDirection.card.id } : {}),
        ...(vm.componentStyle?.card.id ? { components: vm.componentStyle.card.id } : {}),
      },
    });
  }, [
    activeVisualSystem,
    vm.colorDirection,
    vm.typographyDirection,
    vm.componentStyle,
    projectName,
    document,
    baselineDocument,
    baselineImageSrc,
    currentSnapshot,
    fixes,
  ]);

  useEffect(() => {
    const el = previewPaneRef.current;
    if (!el) return;

    const updateWidth = () => {
      const measured = Math.max(240, Math.round(el.clientWidth));
      setPreviewPaneWidth((prev) => (prev === measured ? prev : measured));
    };

    updateWidth();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateWidth);
      return () => window.removeEventListener("resize", updateWidth);
    }

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [previewBundle]);

  function handlePreviewScrollSync(src: "before" | "after") {
    if (isSyncingScrollRef.current) return;
    const from = src === "before" ? beforeScrollRef.current : afterScrollRef.current;
    const to = src === "before" ? afterScrollRef.current : beforeScrollRef.current;
    if (!from || !to) return;
    isSyncingScrollRef.current = true;
    to.scrollTop = from.scrollTop;
    requestAnimationFrame(() => {
      isSyncingScrollRef.current = false;
    });
  }

  const targetIntrinsicW = Math.max(360, document.width || 1440);
  const targetIntrinsicH = Math.max(420, document.height || 900);
  const previewScale = Math.min(1, previewPaneWidth / targetIntrinsicW);
  const previewDisplayW = Math.round(targetIntrinsicW * previewScale);
  const previewScaledH = Math.round(targetIntrinsicH * previewScale);
  const previewViewportH = Math.min(540, Math.max(320, previewScaledH));
  const useBeforeImage = Boolean(
    screenshotUrl &&
      previewBundle &&
      previewBundle.beforeSnapshot.revision === 0 &&
      !isWebsiteCapturedHtml,
  );

  const overallDisplay = dualAxis?.overall ?? baselineScore;
  const presetDisplayLabel =
    effectivePresetId === "high-contrast"
      ? "High-Contrast"
      : effectivePresetId === "modern"
        ? "Modern"
        : "Minimal";
  const hasApplyableChanges = Boolean(
    isLiveRedesignSupported &&
      previewBundle &&
      previewBundle.compileResult.changedPropertyCount > 0,
  );

  return (
    <section
      aria-labelledby="design-direction-heading"
      className="dd-section-wrap"
      data-testid="design-direction-section"
      style={{ paddingTop: "18px" }}
    >
      <div className="dd-shell">
        {/* TOP: Compact score summary + 3 presets */}
        <header
          className="dd-header"
          style={{ alignItems: "center", paddingBottom: "14px", marginBottom: "16px" }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <h2 id="design-direction-heading" className="dd-title" style={{ margin: 0, fontSize: "18px" }}>
                Visual Preview
              </h2>
              {(overallDisplay > 0 || dualAxis) && (
                <div
                  data-testid="design-direction-score-summary"
                  style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}
                >
                  <span className="dd-pill">Overall {overallDisplay}/100</span>
                  {dualAxis && (
                    <>
                      <span className="dd-pill">UI {dualAxis.uiScore}</span>
                      <span className="dd-pill">UX {dualAxis.uxScore}</span>
                    </>
                  )}
                </div>
              )}
            </div>
            <p className="dd-subtitle">
              Choose a preset to preview visual styling with your original layout intact.
            </p>
          </div>

          {vm.status === "ready" && (
            <div
              className="dd-preset-tabs"
              role="group"
              aria-label="Design preset"
              data-testid="design-preset-controls"
            >
              {([
                ["minimal", "Minimal"],
                ["modern", "Modern"],
                ["high-contrast", "High-Contrast"],
              ] as const).map(([presetId, label]) => (
                <button
                  key={presetId}
                  type="button"
                  className="dd-preset-tab"
                  data-testid={`preset-${presetId}`}
                  aria-pressed={effectivePresetId === presetId}
                  onClick={() => applyAdvisorPreset(presetId)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </header>

        {appliedBannerMessage && (
          <div
            role="status"
            data-testid="design-direction-applied-status"
            className="dd-banner dd-banner-preview"
          >
            <strong>Updated Design staged:</strong> {appliedBannerMessage}
          </div>
        )}

        {vm.status === "loading" && (
          <div aria-busy="true" data-testid="design-direction-loading">
            <p style={{ margin: "0 0 12px", fontSize: "13px", color: "#5c6472" }}>
              Preparing visual preview...
            </p>
            <div className="dd-skeleton-grid">
              <div className="dd-skeleton-card" />
              <div className="dd-skeleton-card" />
            </div>
          </div>
        )}

        {vm.status === "error" && (
          <div role="alert" data-testid="design-direction-error" className="dd-banner dd-banner-error">
            <span>{vm.errorMessage}</span>
            <button
              type="button"
              className="dd-btn-secondary"
              onClick={() => setRetryNonce((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        )}

        {vm.status === "empty" && (
          <div
            data-testid="design-direction-empty"
            style={{
              background: "#fcfbf7",
              border: "1px dashed #d5d1c5",
              borderRadius: "12px",
              padding: "24px",
              textAlign: "center",
            }}
          >
            <p style={{ margin: "0 0 4px", fontSize: "14px", fontWeight: 600, color: "#111622" }}>
              Preview unavailable for this input
            </p>
            <p style={{ margin: 0, fontSize: "13px", color: "#5c6472" }}>
              Import a Figma frame or structured page to preview visual presets.
            </p>
          </div>
        )}

        {/* MIDDLE: Side-by-side BEFORE / AFTER preview + BOTTOM: Single primary CTA */}
        {vm.status === "ready" && previewBundle && activeVisualSystem && (
          <div
            className="dd-preview-studio"
            data-testid="design-direction-preview-studio"
            style={{ marginBottom: 0 }}
          >
            <div className="dd-preview-compare-grid">
              {/* BEFORE */}
              <div className="dd-preview-pane" data-testid="design-direction-preview-before">
                <div className="dd-preview-pane-head">
                  <span className="dd-preview-badge-before">BEFORE · Current Design</span>
                  <span style={{ fontSize: "11.5px", color: "#657082" }}>
                    {overallDisplay > 0 ? `${overallDisplay}/100` : "Original"}
                  </span>
                </div>

                <div
                  ref={(node) => {
                    previewPaneRef.current = node;
                    beforeScrollRef.current = node;
                  }}
                  onScroll={() => handlePreviewScrollSync("before")}
                  className="dd-preview-viewport"
                  style={{ height: `${previewViewportH}px` }}
                >
                  <div
                    style={{
                      position: "relative",
                      width: `${previewDisplayW}px`,
                      height: `${previewScaledH}px`,
                      flexShrink: 0,
                      overflow: "hidden",
                      background: previewBundle.beforeSnapshot.document.backgroundColor || "#ffffff",
                    }}
                  >
                    {useBeforeImage && screenshotUrl ? (
                      <Image
                        src={screenshotUrl}
                        alt={`Current baseline capture for ${projectName}`}
                        width={targetIntrinsicW}
                        height={targetIntrinsicH}
                        unoptimized
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                          display: "block",
                        }}
                      />
                    ) : (
                      <iframe
                        sandbox="allow-scripts"
                        srcDoc={previewBundle.beforeSnapshot.html}
                        title={`Before preview for ${projectName}`}
                        scrolling="no"
                        data-testid="design-direction-before-iframe"
                        style={{
                          width: `${targetIntrinsicW}px`,
                          height: `${targetIntrinsicH}px`,
                          border: "none",
                          background: "#ffffff",
                          display: "block",
                          overflow: "hidden",
                          transform: previewScale < 1 ? `scale(${previewScale})` : undefined,
                          transformOrigin: "top left",
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* AFTER */}
              <div className="dd-preview-pane" data-testid="design-direction-preview-after">
                <div className="dd-preview-pane-head">
                  <span className="dd-preview-badge-after">
                    AFTER · {presetDisplayLabel} Preview
                  </span>
                  <span style={{ fontSize: "11.5px", color: "#166534", fontWeight: 600 }}>
                    Draft preview
                  </span>
                </div>

                <div
                  ref={afterScrollRef}
                  onScroll={() => handlePreviewScrollSync("after")}
                  className="dd-preview-viewport"
                  style={{ height: `${previewViewportH}px` }}
                >
                  <div
                    style={{
                      position: "relative",
                      width: `${previewDisplayW}px`,
                      height: `${previewScaledH}px`,
                      flexShrink: 0,
                      overflow: "hidden",
                      background: previewBundle.afterSnapshot.document.backgroundColor || "#ffffff",
                    }}
                  >
                    <BufferedDesignIframe
                      html={previewBundle.afterSnapshot.html}
                      title={`After preview (${presetDisplayLabel}) for ${projectName}`}
                      testId="design-direction-after-iframe"
                      widthPx={targetIntrinsicW}
                      heightPx={targetIntrinsicH}
                      scale={previewScale}
                    />
                  </div>
                </div>
              </div>
            </div>

            {previewBundle.compileResult.structuredChanges.length > 0 && (
              <div className="dd-preview-meta-row">
                <div style={{ width: "100%" }}>
                  <button
                    type="button"
                    data-testid="toggle-preview-changes-btn"
                    aria-expanded={showPreviewChangesList}
                    onClick={() => setShowPreviewChangesList((prev) => !prev)}
                    className="dd-btn-secondary"
                    style={{ fontSize: "12.5px", padding: "6px 12px" }}
                  >
                    {previewBundle.compileResult.structuredChanges.length} change
                    {previewBundle.compileResult.structuredChanges.length === 1 ? "" : "s"} ready —{" "}
                    {showPreviewChangesList ? "Hide changes ▴" : "Review changes ▾"}
                  </button>

                  {showPreviewChangesList && (
                    <div
                      className="dd-preview-change-strip"
                      data-testid="preview-structured-changes"
                      style={{ marginTop: "10px" }}
                    >
                      {previewBundle.compileResult.structuredChanges.map((change, idx) => (
                        <span key={`${change.elementId}-${change.propertyPath}-${idx}`} className="dd-pill">
                          {change.elementLabel.slice(0, 28)} · {change.propertyPath}:{" "}
                          {change.originalValue} → {change.updatedValue}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {!isLiveRedesignSupported && (
              <div className="dd-banner dd-banner-caution" style={{ marginTop: "12px", marginBottom: 0 }}>
                Editable reconstruction is not available for this raw raster input, so visual-system changes cannot be applied to an editable tree.
              </div>
            )}

            {/* BOTTOM: One clear primary action */}
            <div
              style={{
                marginTop: "16px",
                paddingTop: "14px",
                borderTop: "1px solid #e6e3da",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: "12.5px", color: "#5c6472" }}>
                {overallDisplay > 0
                  ? `Score stays ${overallDisplay}/100 until approved and validated.`
                  : "Layout, spacing, and input roles remain preserved."}
              </span>

              {hasApplyableChanges ? (
                <button
                  type="button"
                  className="dd-btn-primary"
                  data-testid="apply-recommended-system-btn"
                  onClick={() => {
                    if (onApplyRecommendedVisualSystem) {
                      onApplyRecommendedVisualSystem(previewBundle.compileResult);
                    }
                    setAppliedBannerMessage(
                      `Staged ${previewBundle.compileResult.changedPropertyCount} style change${previewBundle.compileResult.changedPropertyCount === 1 ? "" : "s"} into Updated Design. Continue in Review to validate.`,
                    );
                  }}
                >
                  Apply System
                </button>
              ) : (
                <button
                  type="button"
                  className="dd-btn-primary"
                  data-testid="apply-recommended-system-btn"
                  disabled={!onContinueToReview}
                  onClick={() => {
                    if (onContinueToReview) {
                      onContinueToReview();
                    }
                  }}
                >
                  Continue to Review
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
