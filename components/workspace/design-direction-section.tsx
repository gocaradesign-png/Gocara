"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import type { AuditIssue } from "@/lib/domain/audit";
import type {
  VisualSystemCompileResult,
  VisualSystemPreviewCategory,
} from "@/lib/audit/visual-system-compiler";
import type {
  AiVisualRedesignPlanResult,
  PlannedAiRedesignChange,
} from "@/lib/domain/ai-visual-redesign";
import type {
  ComponentStyleDirectionSpec,
  DesignRecommendationSet,
  SuggestedColorPalette,
} from "@/lib/domain/design-recommendation";
import type { EditorDocument, ScreenshotSource } from "@/lib/domain";
import type { DesignArtifactSnapshot, DualPaneFixItem } from "@/lib/workspace/dual-pane-helpers";
import {
  AI_REDESIGN_UI_GROUPS,
  buildAiRedesignPreviewSnapshots,
  buildAiVisualRedesignApiRequest,
  buildDesignDirectionViewModel,
  buildDesignRecommendationApiRequest,
  buildVisualSystemPreviewBundle,
  COMPONENT_DISPLAY_LABELS,
  mapAiChangeCategoryToUiGroup,
  mapWorkspaceSourceToRecommendationSource,
  PREVIEW_CATEGORY_OPTIONS,
} from "./design-direction-helpers";
import "./design-direction-section.css";

interface DesignDirectionSectionProps {
  projectId: string;
  projectName: string;
  document: EditorDocument;
  baselineDocument?: EditorDocument;
  currentSnapshot?: DesignArtifactSnapshot;
  screenshotUrl?: string;
  issues: AuditIssue[];
  fixes?: DualPaneFixItem[];
  baselineScore?: number;
  isLiveRedesignSupported?: boolean;
  inputSource?: ScreenshotSource;
  sourceLabel?: string;
  onApplyRecommendedVisualSystem?: (result: VisualSystemCompileResult) => void;
  onApplyAiRedesignChanges?: (
    selectedChanges: PlannedAiRedesignChange[],
    directionLabel: string,
  ) => void;
}

function ComponentMiniPreview({
  spec,
  palette,
}: {
  spec: ComponentStyleDirectionSpec;
  palette?: SuggestedColorPalette;
}) {
  const accent = palette?.primaryAccent ?? "#111622";
  const accentText = palette?.primaryAccentText ?? "#FFFFFF";
  const border = palette?.borderSubtle ?? "#D5D1C5";
  const radius = spec.borderRadius ?? 8;

  if (spec.targetComponent === "button" || spec.targetComponent === "cta") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: `${Math.min(44, spec.minHeightPx ?? 36)}px`,
          padding: `0 ${Math.max(12, spec.padding ?? 14)}px`,
          borderRadius: `${radius}px`,
          background: spec.targetComponent === "cta" ? accent : "#FFFFFF",
          color: spec.targetComponent === "cta" ? accentText : "#111622",
          border: spec.targetComponent === "cta" ? "none" : `1px solid ${border}`,
          fontSize: "12px",
          fontWeight: 600,
        }}
      >
        {spec.targetComponent === "cta" ? "Primary Action" : "Action Button"}
      </span>
    );
  }

  if (spec.targetComponent === "input") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          width: "100%",
          minHeight: "34px",
          padding: `0 ${spec.padding ?? 10}px`,
          borderRadius: `${radius}px`,
          background: "#FFFFFF",
          border: `1px solid ${border}`,
          color: "#657082",
          fontSize: "12px",
        }}
      >
        Field preview ({radius}px radius)
      </span>
    );
  }

  if (spec.targetComponent === "navigation") {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "12px", fontSize: "12px", fontWeight: 500, color: "#111622" }}>
        <span>Overview</span>
        <span style={{ color: "#657082" }}>Features</span>
        <span style={{ color: "#657082" }}>Pricing</span>
      </div>
    );
  }

  return (
    <div
      style={{
        width: "100%",
        padding: "10px 12px",
        borderRadius: `${radius}px`,
        background: palette?.surface ?? "#FFFFFF",
        border: `1px solid ${border}`,
        boxShadow: spec.shadowTreatment ?? "0 1px 2px rgba(17,22,34,0.04)",
        fontSize: "12px",
        color: palette?.textPrimary ?? "#111622",
        fontWeight: 500,
      }}
    >
      Card surface · {radius}px radius · {spec.padding ?? 20}px pad
    </div>
  );
}

export function DesignDirectionSection({
  projectId,
  projectName,
  document,
  baselineDocument,
  currentSnapshot,
  screenshotUrl,
  issues,
  fixes = [],
  baselineScore = 0,
  isLiveRedesignSupported = true,
  inputSource,
  sourceLabel,
  onApplyRecommendedVisualSystem,
  onApplyAiRedesignChanges,
}: DesignDirectionSectionProps) {
  const [fetchState, setFetchState] = useState<{
    requestKey: string;
    data: DesignRecommendationSet | null;
    errorMessage: string | null;
  } | null>(null);
  const [isDismissed, setIsDismissed] = useState<boolean>(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(false);
  const [selectedAlternativeId, setSelectedAlternativeId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<VisualSystemPreviewCategory>("full-system");
  const [appliedBannerMessage, setAppliedBannerMessage] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [previewPaneWidth, setPreviewPaneWidth] = useState<number>(520);
  const [aiRedesignState, setAiRedesignState] = useState<{
    isOpen: boolean;
    isGenerating: boolean;
    error: string | null;
    plan: AiVisualRedesignPlanResult | null;
    keptIds: Set<string>;
  }>({
    isOpen: false,
    isGenerating: false,
    error: null,
    plan: null,
    keptIds: new Set(),
  });
  const aiCacheRef = useRef<Map<string, AiVisualRedesignPlanResult>>(new Map());
  const aiBeforeScrollRef = useRef<HTMLDivElement | null>(null);
  const aiAfterScrollRef = useRef<HTMLDivElement | null>(null);
  const isSyncingAiScrollRef = useRef<boolean>(false);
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
              : "Unable to load design direction recommendations.";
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
            err instanceof Error
              ? err.message
              : "Unable to load design direction recommendations.",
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
  const activeVisualSystem = activeAlternative?.visualSystem ?? vm.recommendedVisualSystem;
  const activePalette =
    activeAlternative?.palette ?? vm.colorDirection?.card.suggestedPalette;
  const activeRecommendedSwatches = activePalette
    ? [
        { role: "Background", hex: activePalette.background },
        { role: "Surface", hex: activePalette.surface },
        { role: "Primary Text", hex: activePalette.textPrimary },
        { role: "Accent", hex: activePalette.primaryAccent },
        { role: "Border", hex: activePalette.borderSubtle },
      ]
    : (vm.colorDirection?.recommendedSwatches ?? []);

  const previewBundle = useMemo(() => {
    if (!isPreviewOpen || !activeVisualSystem) return null;
    return buildVisualSystemPreviewBundle({
      visualSystem: activeVisualSystem,
      projectName,
      baseDocument: document,
      baselineDocument,
      currentSnapshot,
      existingFixes: fixes,
      category: selectedCategory,
      recommendationIds: {
        ...(vm.colorDirection?.card.id ? { color: vm.colorDirection.card.id } : {}),
        ...(vm.typographyDirection?.card.id ? { typography: vm.typographyDirection.card.id } : {}),
        ...(vm.componentStyle?.card.id ? { components: vm.componentStyle.card.id } : {}),
      },
    });
  }, [
    isPreviewOpen,
    activeVisualSystem,
    vm.colorDirection,
    vm.typographyDirection,
    vm.componentStyle,
    projectName,
    document,
    baselineDocument,
    currentSnapshot,
    fixes,
    selectedCategory,
  ]);

  useEffect(() => {
    if (!isPreviewOpen) return;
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
  }, [isPreviewOpen]);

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
  const activeCategoryLabel =
    PREVIEW_CATEGORY_OPTIONS.find((opt) => opt.id === selectedCategory)?.label ?? "Full System";

  const activeAiPlan = aiRedesignState.plan;
  const aiPreview = useMemo(() => {
    if (!aiRedesignState.isOpen || !activeAiPlan) return null;
    return buildAiRedesignPreviewSnapshots({
      projectName,
      baseDocument: document,
      baselineDocument,
      currentSnapshot,
      acceptedChanges: activeAiPlan.acceptedChanges,
      keptChangeIds: aiRedesignState.keptIds,
    });
  }, [
    aiRedesignState.isOpen,
    aiRedesignState.keptIds,
    activeAiPlan,
    projectName,
    document,
    baselineDocument,
    currentSnapshot,
  ]);

  function handleAiScrollSync(src: "before" | "after") {
    if (isSyncingAiScrollRef.current) return;
    const from = src === "before" ? aiBeforeScrollRef.current : aiAfterScrollRef.current;
    const to = src === "before" ? aiAfterScrollRef.current : aiBeforeScrollRef.current;
    if (!from || !to) return;
    isSyncingAiScrollRef.current = true;
    to.scrollTop = from.scrollTop;
    requestAnimationFrame(() => {
      isSyncingAiScrollRef.current = false;
    });
  }

  async function handleGenerateAiRedesign() {
    if (!activeVisualSystem) return;
    const activeDoc = currentSnapshot?.document ?? document;
    const rev = currentSnapshot?.revision ?? 0;
    const dirLabel =
      activeAlternative?.archetypeLabel ?? vm.archetypeLabel ?? activeVisualSystem.visualDirectionSummary;
    const cacheKey = `${projectId}:${auditId}:${source}:${activeVisualSystem.id}:${rev}`;

    const cached = aiCacheRef.current.get(cacheKey);
    if (cached) {
      setAiRedesignState({
        isOpen: true,
        isGenerating: false,
        error: null,
        plan: cached,
        keptIds: new Set(cached.acceptedChanges.map((c) => c.id)),
      });
      return;
    }

    setAiRedesignState({
      isOpen: true,
      isGenerating: true,
      error: null,
      plan: null,
      keptIds: new Set(),
    });

    try {
      const apiBody = buildAiVisualRedesignApiRequest({
        projectId,
        projectName,
        auditId,
        inputType: source,
        document: activeDoc,
        issues,
        existingFixes: fixes,
        selectedVisualSystem: activeVisualSystem,
        selectedDirectionLabel: dirLabel,
        whyThisDirection: vm.whyThisDirection,
        alternativeId: activeAlternative?.id,
        designGoals: vm.designGoals,
        pageTitle,
        sourceLabel,
      });

      const res = await fetch("/api/ai-visual-redesign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(apiBody),
      });

      const payload = (await res.json().catch(() => null)) as
        | AiVisualRedesignPlanResult
        | { error?: string }
        | null;

      if (!res.ok || !payload || !("acceptedChanges" in payload)) {
        const msg =
          payload && "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "Some AI suggestions could not be safely applied.";
        throw new Error(msg);
      }

      aiCacheRef.current.set(cacheKey, payload);
      setAiRedesignState({
        isOpen: true,
        isGenerating: false,
        error: null,
        plan: payload,
        keptIds: new Set(payload.acceptedChanges.map((c) => c.id)),
      });
    } catch (err) {
      setAiRedesignState({
        isOpen: true,
        isGenerating: false,
        error:
          err instanceof Error
            ? err.message
            : "Some AI suggestions could not be safely applied.",
        plan: null,
        keptIds: new Set(),
      });
    }
  }

  if (isDismissed) {
    return (
      <section aria-label="Design Direction" className="dd-section-wrap" data-testid="design-direction-section">
        <div className="dd-collapsed-bar">
          <div>
            <strong style={{ fontSize: "13.5px", color: "#111622" }}>Design Direction</strong>
            <span style={{ fontSize: "13px", color: "#5c6472", marginLeft: "10px" }}>
              Keeping current design untouched.
            </span>
          </div>
          <button
            type="button"
            className="dd-btn-secondary"
            onClick={() => setIsDismissed(false)}
          >
            Show Design Direction
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="design-direction-heading"
      className="dd-section-wrap"
      data-testid="design-direction-section"
    >
      <div className="dd-shell">
        <header className="dd-header">
          <div>
            <p className="dd-eyebrow">Design Advisor</p>
            <h2 id="design-direction-heading" className="dd-title">
              {vm.status === "ready" && vm.archetypeLabel
                ? vm.keepCurrentDesignRecommended
                  ? `Recommended: Keep Current ${vm.archetypeLabel} System`
                  : `Recommended visual direction: ${vm.archetypeLabel}`
                : "Design Direction"}
            </h2>
            <p className="dd-subtitle">
              Context-aware visual system guidance grounded in measured contrast, typography, structure, and brand evidence.
            </p>
            {vm.status === "ready" && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                <span
                  data-testid="advisor-confidence-badge"
                  className={`dd-pill ${vm.confidenceTier === "high" ? "dd-pill-accent" : ""}`}
                >
                  Confidence:{" "}
                  {vm.confidenceTier === "high"
                    ? "High"
                    : vm.confidenceTier === "medium"
                      ? "Medium"
                      : "Low"}{" "}
                  ({vm.confidencePercent}%)
                </span>
                {vm.designGoals.map((goal) => (
                  <span key={goal.goal} className="dd-pill" title={goal.evidence}>
                    Goal · {goal.label} ({Math.round(goal.confidence * 100)}%)
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="dd-actions">
            <button
              type="button"
              className="dd-btn-secondary"
              onClick={() => {
                setIsPreviewOpen(false);
                setIsDismissed(true);
              }}
            >
              Keep Current Design
            </button>
            <button
              type="button"
              className="dd-btn-primary"
              data-testid="preview-recommended-system-btn"
              disabled={!activeVisualSystem || vm.status !== "ready"}
              onClick={() => {
                if (activeVisualSystem) {
                  setAppliedBannerMessage(null);
                  setIsPreviewOpen(true);
                }
              }}
            >
              {isPreviewOpen ? "Visual Preview Open ✓" : "Preview Recommended System"}
            </button>
          </div>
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

        {isPreviewOpen && previewBundle && activeVisualSystem && (
          <div
            className="dd-preview-studio"
            data-testid="design-direction-preview-studio"
          >
            <div className="dd-preview-studio-top">
              <div>
                <p className="dd-card-kicker" style={{ color: "#166534" }}>
                  Live Visual System Preview · Non-Destructive Draft
                </p>
                <h3 style={{ margin: "3px 0 4px", fontSize: "17px", fontWeight: 700, color: "#111622" }}>
                  Before → After ({activeCategoryLabel})
                </h3>
                <p style={{ margin: 0, fontSize: "12.5px", color: "#5c6472", lineHeight: 1.45 }}>
                  {previewBundle.compileResult.summaryMessage}
                  {baselineScore > 0
                    ? ` Audit score stays ${baselineScore}/100 until you apply, approve, and validate.`
                    : ""}
                </p>
              </div>
              <div className="dd-actions">
                <button
                  type="button"
                  className="dd-btn-secondary"
                  data-testid="preview-cancel-btn"
                  onClick={() => setIsPreviewOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="dd-btn-primary"
                  data-testid="apply-recommended-system-btn"
                  disabled={
                    !isLiveRedesignSupported ||
                    previewBundle.compileResult.changedPropertyCount === 0
                  }
                  onClick={() => {
                    if (onApplyRecommendedVisualSystem) {
                      onApplyRecommendedVisualSystem(previewBundle.compileResult);
                    }
                    setAppliedBannerMessage(
                      `Staged ${previewBundle.compileResult.changedPropertyCount} ${activeCategoryLabel.toLowerCase()} change${previewBundle.compileResult.changedPropertyCount === 1 ? "" : "s"} into Updated Design. Review, approve, and validate above to update your score.`,
                    );
                    setIsPreviewOpen(false);
                  }}
                >
                  Apply Recommended System
                </button>
              </div>
            </div>

            <div className="dd-preview-controls">
              <div
                className="dd-category-tabs"
                role="group"
                aria-label="Visual system preview category"
              >
                {PREVIEW_CATEGORY_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="dd-category-tab"
                    data-testid={`preview-category-${option.id}`}
                    aria-pressed={selectedCategory === option.id}
                    onClick={() => setSelectedCategory(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <span className="dd-pill">
                  {previewBundle.compileResult.changedElementCount} elements updated
                </span>
                <span className="dd-pill dd-pill-accent">
                  {previewBundle.compileResult.changedPropertyCount} token changes
                </span>
                {previewBundle.compileResult.preservedAccessibilityFixes.length > 0 && (
                  <span className="dd-pill dd-pill-accent">
                    {previewBundle.compileResult.preservedAccessibilityFixes.length} accessibility fix
                    {previewBundle.compileResult.preservedAccessibilityFixes.length === 1 ? "" : "es"} preserved
                  </span>
                )}
              </div>
            </div>

            <div className="dd-preview-compare-grid">
              {/* BEFORE */}
              <div className="dd-preview-pane" data-testid="design-direction-preview-before">
                <div className="dd-preview-pane-head">
                  <span className="dd-preview-badge-before">BEFORE · Current Design</span>
                  <span style={{ fontSize: "11.5px", color: "#657082" }}>
                    rev #{previewBundle.beforeSnapshot.revision}
                    {baselineScore > 0 ? ` · ${baselineScore}/100` : ""}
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
                    AFTER · {activeCategoryLabel} Preview
                  </span>
                  <span style={{ fontSize: "11.5px", color: "#166534", fontWeight: 600 }}>
                    Draft preview · unapplied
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
                    <iframe
                      sandbox="allow-scripts"
                      srcDoc={previewBundle.afterSnapshot.html}
                      title={`After preview (${activeCategoryLabel}) for ${projectName}`}
                      scrolling="no"
                      data-testid="design-direction-after-iframe"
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
                  </div>
                </div>
              </div>
            </div>

            <div className="dd-preview-meta-row">
              {previewBundle.compileResult.structuredChanges.length > 0 && (
                <div className="dd-preview-change-strip" data-testid="preview-structured-changes">
                  {previewBundle.compileResult.structuredChanges.slice(0, 8).map((change, idx) => (
                    <span key={`${change.elementId}-${change.propertyPath}-${idx}`} className="dd-pill">
                      {change.elementLabel.slice(0, 24)} · {change.propertyPath}:{" "}
                      {change.originalValue} → {change.updatedValue}
                    </span>
                  ))}
                  {previewBundle.compileResult.structuredChanges.length > 8 && (
                    <span className="dd-pill">
                      +{previewBundle.compileResult.structuredChanges.length - 8} more
                    </span>
                  )}
                </div>
              )}

              {!isLiveRedesignSupported && (
                <div className="dd-banner dd-banner-caution" style={{ marginBottom: 0 }}>
                  Editable reconstruction is not available for this raw raster input, so visual-system changes cannot be applied to an editable tree.
                </div>
              )}
            </div>
          </div>
        )}

        {vm.status === "loading" && (
          <div aria-busy="true" data-testid="design-direction-loading">
            <p style={{ margin: "0 0 12px", fontSize: "13px", color: "#5c6472" }}>
              Analyzing measured color, typography, component, and contextual design signals...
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
              No design direction recommendations available
            </p>
            <p style={{ margin: 0, fontSize: "13px", color: "#5c6472" }}>
              Run or import a design with extractable visual structure to inspect palette, type, and style guidance.
            </p>
          </div>
        )}

        {vm.status === "ready" && (
          <>
            {vm.isLowConfidence && vm.lowConfidenceNotice && (
              <div
                role="status"
                data-testid="design-direction-low-confidence"
                className="dd-banner dd-banner-caution"
              >
                <strong>Conservative guidance ({vm.confidencePercent}% confidence):</strong>{" "}
                {vm.lowConfidenceNotice}
              </div>
            )}

            {(vm.whyThisDirection || vm.advisorRationale) && (
              <div className="dd-advisor-overview" data-testid="advisor-why-section">
                <div>
                  <p className="dd-card-kicker" style={{ marginBottom: "4px" }}>
                    Why This Direction
                  </p>
                  {vm.whyThisDirection && (
                    <p style={{ margin: 0, fontSize: "13.5px", color: "#111622", lineHeight: 1.55 }}>
                      {vm.whyThisDirection}
                    </p>
                  )}
                </div>
                {vm.advisorRationale && (
                  <div className="dd-evidence-block" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px" }}>
                    <div>
                      <strong>Observation:</strong> {vm.advisorRationale.observation}
                    </div>
                    <div>
                      <strong>Why it matters:</strong> {vm.advisorRationale.whyItMatters}
                    </div>
                    <div>
                      <strong>Direction:</strong> {vm.advisorRationale.recommendedDirection}
                    </div>
                    <div>
                      <strong>Expected effect:</strong> {vm.advisorRationale.expectedEffect}
                    </div>
                  </div>
                )}
              </div>
            )}

            {(vm.strengths.length > 0 || vm.avoid.length > 0) && (
              <div className="dd-advisor-pillars">
                {vm.strengths.length > 0 && (
                  <div className="dd-pillar-card dd-pillar-strengths" data-testid="advisor-strengths-card">
                    <p className="dd-card-kicker" style={{ color: "#166534", marginBottom: "8px" }}>
                      Keep These Strengths
                    </p>
                    <ul className="dd-list" style={{ color: "#14532d" }}>
                      {vm.strengths.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {vm.avoid.length > 0 && (
                  <div className="dd-pillar-card dd-pillar-avoid" data-testid="advisor-avoid-card">
                    <p className="dd-card-kicker" style={{ color: "#92400e", marginBottom: "8px" }}>
                      Avoid
                    </p>
                    <ul className="dd-list" style={{ color: "#78350f" }}>
                      {vm.avoid.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="dd-grid">
              {/* 1. Color Direction */}
              {vm.colorDirection && (
                <article
                  className="dd-card dd-card-wide"
                  data-testid="rec-card-color-direction"
                >
                  <div className="dd-card-top">
                    <div>
                      <p className="dd-card-kicker">01 · Color Direction</p>
                      <h3 className="dd-card-heading">
                        {activePalette?.rolesSummary ?? vm.colorDirection.recommendedRolesSummary}
                      </h3>
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {activePalette?.keepCurrentPalette && (
                        <span className="dd-pill dd-pill-accent">Keep Current Palette</span>
                      )}
                      <span className="dd-pill dd-pill-accent">
                        Contrast:{" "}
                        {activeVisualSystem
                          ? `${activeVisualSystem.constraintsVerified.minBodyContrastRatio}:1 body · ${activeVisualSystem.constraintsVerified.minCtaContrastRatio}:1 CTA`
                          : vm.colorDirection.verifiedContrastText}
                      </span>
                      <span className="dd-pill">
                        Confidence{" "}
                        {vm.colorDirection.card.confidenceTier === "high"
                          ? "High"
                          : vm.colorDirection.card.confidenceTier === "medium"
                            ? "Medium"
                            : "Low"}{" "}
                        ({Math.round(vm.colorDirection.card.confidence * 100)}%)
                      </span>
                    </div>
                  </div>

                  {vm.alternatives.length > 1 && (
                    <div
                      className="dd-alt-switcher"
                      role="group"
                      aria-label="Color and visual direction alternatives"
                      data-testid="advisor-alternatives"
                    >
                      {vm.alternatives.map((alt) => {
                        const isSelected = activeAlternative?.id === alt.id;
                        return (
                          <button
                            key={alt.id}
                            type="button"
                            className="dd-alt-btn"
                            aria-pressed={isSelected}
                            data-testid={`alternative-option-${alt.id}`}
                            onClick={() => setSelectedAlternativeId(alt.id)}
                          >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                              <strong style={{ fontSize: "12.5px", color: "#111622" }}>
                                {alt.label}
                              </strong>
                              <div style={{ display: "inline-flex", gap: "3px" }} aria-hidden="true">
                                {[alt.palette.background, alt.palette.surface, alt.palette.primaryAccent].map((hex, idx) => (
                                  <span
                                    key={`${alt.id}-dot-${idx}`}
                                    style={{
                                      width: "11px",
                                      height: "11px",
                                      borderRadius: "999px",
                                      background: hex,
                                      border: "1px solid rgba(17,22,34,0.2)",
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                            <span style={{ fontSize: "11.5px", color: "#3c4453", fontWeight: 600 }}>
                              {alt.summary}
                            </span>
                            <span style={{ fontSize: "11px", color: "#5c6472", lineHeight: 1.35 }}>
                              {alt.whenToChoose}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="dd-palette-compare">
                    <div className="dd-palette-box" data-testid="current-palette-swatches">
                      <p className="dd-palette-box-title">Current Measured Palette</p>
                      <div className="dd-swatch-grid">
                        {vm.colorDirection.currentSwatches.map((swatch) => (
                          <div key={`cur-${swatch.role}-${swatch.hex}`} className="dd-swatch-item">
                            <span
                              className="dd-swatch-chip"
                              style={{ background: swatch.hex }}
                              aria-hidden="true"
                            />
                            <div>
                              <span className="dd-swatch-role">{swatch.role}</span>
                              <span className="dd-swatch-hex">{swatch.hex}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="dd-palette-box" data-testid="recommended-palette-swatches">
                      <p className="dd-palette-box-title">
                        {activeAlternative?.isPrimaryRecommended
                          ? "Recommended Palette"
                          : `Selected Direction (${activeAlternative?.label ?? "Alternative"})`}
                      </p>
                      <div className="dd-swatch-grid">
                        {activeRecommendedSwatches.map((swatch) => (
                          <div key={`rec-${swatch.role}-${swatch.hex}`} className="dd-swatch-item">
                            <span
                              className="dd-swatch-chip"
                              style={{ background: swatch.hex }}
                              aria-hidden="true"
                            />
                            <div>
                              <span className="dd-swatch-role">{swatch.role}</span>
                              <span className="dd-swatch-hex">{swatch.hex}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {activePalette?.tokens && activePalette.tokens.length > 0 && (
                    <div className="dd-token-grid" data-testid="semantic-color-tokens">
                      {activePalette.tokens.map((token) => (
                        <div key={`tok-${token.role}`} className="dd-token-card" title={token.reason}>
                          <span
                            className="dd-swatch-chip"
                            style={{ background: token.hex, width: "20px", height: "20px" }}
                            aria-hidden="true"
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#111622" }}>
                              {token.role} · <span className="dd-swatch-hex" style={{ display: "inline" }}>{token.hex}</span>
                            </div>
                            <div style={{ fontSize: "10.5px", color: "#5c6472" }}>
                              {token.contrastRatio !== undefined ? `${token.contrastRatio}:1 · ` : ""}
                              {token.semanticRole}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="dd-evidence-block">
                    <div>
                      <strong>Measured evidence:</strong> {vm.colorDirection.card.measuredEvidence}
                    </div>
                    <div style={{ marginTop: "4px" }}>
                      <strong>Recommendation:</strong> {vm.colorDirection.card.recommendation}
                    </div>
                    <div style={{ marginTop: "4px" }}>
                      <strong>Why this works:</strong> {vm.colorDirection.card.rationale}
                    </div>
                  </div>
                </article>
              )}

              {/* 2. Typography Direction */}
              {vm.typographyDirection && (
                <article className="dd-card" data-testid="rec-card-typography-direction">
                  <div className="dd-card-top">
                    <div>
                      <p className="dd-card-kicker">02 · Typography Direction</p>
                      <h3 className="dd-card-heading">
                        {vm.typographyDirection.spec.headingScaleRatio}× Type Hierarchy
                      </h3>
                    </div>
                    <span className="dd-pill">
                      Heading {vm.typographyDirection.spec.headingWeight} · Body{" "}
                      {vm.typographyDirection.spec.bodyWeight}
                    </span>
                  </div>

                  <div className="dd-type-specimen">
                    <div
                      style={{
                        fontSize: `${Math.min(30, vm.typographyDirection.spec.recommendedHeadingSize)}px`,
                        fontWeight: vm.typographyDirection.spec.headingWeight,
                        lineHeight: 1.15,
                        color: "#111622",
                      }}
                    >
                      Heading ({vm.typographyDirection.spec.recommendedHeadingSize}px)
                    </div>
                    <div
                      style={{
                        fontSize: `${vm.typographyDirection.spec.recommendedBodySize}px`,
                        fontWeight: vm.typographyDirection.spec.bodyWeight,
                        lineHeight: 1.5,
                        color: "#3c4453",
                      }}
                    >
                      Body copy specimen ({vm.typographyDirection.spec.recommendedBodySize}px) — clear reading rhythm against calm neutral surfaces.
                    </div>
                    <div>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "6px 12px",
                          borderRadius: "7px",
                          background: activePalette?.primaryAccent ?? "#111622",
                          color: activePalette?.primaryAccentText ?? "#FFFFFF",
                          fontSize: `${vm.typographyDirection.spec.recommendedButtonSize}px`,
                          fontWeight: 600,
                        }}
                      >
                        CTA ({vm.typographyDirection.spec.recommendedButtonSize}px)
                      </span>
                    </div>
                  </div>

                  <div className="dd-type-metrics">
                    <span className="dd-pill">
                      Current heading: {vm.typographyDirection.currentHeadingPx !== undefined ? `${vm.typographyDirection.currentHeadingPx}px` : "Unmeasured"}
                    </span>
                    <span className="dd-pill">
                      Current body: {vm.typographyDirection.currentBodyPx !== undefined ? `${vm.typographyDirection.currentBodyPx}px` : "Unmeasured"}
                    </span>
                    {vm.typographyDirection.currentScaleRatio !== undefined && (
                      <span className="dd-pill">
                        Current ratio: {vm.typographyDirection.currentScaleRatio}×
                      </span>
                    )}
                  </div>

                  <div className="dd-evidence-block">
                    <div>
                      <strong>Measured hierarchy:</strong> {vm.typographyDirection.card.measuredEvidence}
                    </div>
                    <div style={{ marginTop: "4px" }}>
                      <strong>Direction:</strong> {vm.typographyDirection.spec.hierarchyRule}
                    </div>
                    {vm.typographyDirection.spec.lineHeightStrategy && (
                      <div style={{ marginTop: "4px" }}>
                        <strong>Line height &amp; weight:</strong> {vm.typographyDirection.spec.lineHeightStrategy} · {vm.typographyDirection.spec.weightStrategy}
                      </div>
                    )}
                    {vm.typographyDirection.spec.fontPairingSuggestion && (
                      <div style={{ marginTop: "4px" }}>
                        <strong>Optional pairing:</strong> {vm.typographyDirection.spec.fontPairingSuggestion}
                      </div>
                    )}
                    <div style={{ marginTop: "4px" }}>
                      <strong>Why this works:</strong> {vm.typographyDirection.card.rationale}
                    </div>
                  </div>
                </article>
              )}

              {/* 3. Visual Style */}
              {vm.visualStyle && (
                <article className="dd-card" data-testid="rec-card-visual-style">
                  <div className="dd-card-top">
                    <div>
                      <p className="dd-card-kicker">03 · Visual Style</p>
                      <h3 className="dd-card-heading">{vm.visualStyle.archetypeLabel}</h3>
                    </div>
                    <span className="dd-pill">
                      Confidence {Math.round(vm.visualStyle.card.confidence * 100)}%
                    </span>
                  </div>

                  <div
                    style={{
                      background: "#ffffff",
                      border: "1px solid #e6e3da",
                      borderRadius: "10px",
                      padding: "12px 14px",
                    }}
                  >
                    <p style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 600, color: "#111622" }}>
                      Observed Fit Signals
                    </p>
                    <ul className="dd-list">
                      {vm.visualStyle.fitSignals.map((sig) => (
                        <li key={sig}>{sig}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="dd-evidence-block">
                    <div>
                      <strong>Current state:</strong> {vm.visualStyle.card.currentState}
                    </div>
                    <div style={{ marginTop: "4px" }}>
                      <strong>Recommendation:</strong> {vm.visualStyle.card.recommendation}
                    </div>
                    <div style={{ marginTop: "4px" }}>
                      <strong>Rationale:</strong> {vm.visualStyle.card.rationale}
                    </div>
                  </div>
                </article>
              )}

              {/* 4. Component Style */}
              {vm.componentStyle && (
                <article
                  className={`dd-card ${vm.brandLogoDirection ? "" : "dd-card-wide"}`}
                  data-testid="rec-card-component-style"
                >
                  <div className="dd-card-top">
                    <div>
                      <p className="dd-card-kicker">04 · Component Style</p>
                      <h3 className="dd-card-heading">Control &amp; Surface Tokens</h3>
                    </div>
                    <span className="dd-pill">
                      {vm.componentStyle.items.length} component targets
                    </span>
                  </div>

                  <div className="dd-component-list">
                    {vm.componentStyle.items.map((comp) => (
                      <div key={comp.targetComponent} className="dd-component-item">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                          <strong style={{ fontSize: "12.5px", color: "#111622" }}>
                            {COMPONENT_DISPLAY_LABELS[comp.targetComponent]}
                          </strong>
                          <span className="dd-swatch-hex">
                            {[
                              comp.borderRadius !== undefined ? `r:${comp.borderRadius}px` : null,
                              comp.minHeightPx !== undefined ? `h:≥${comp.minHeightPx}px` : null,
                              comp.padding !== undefined ? `p:${comp.padding}px` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>
                        <div className="dd-component-preview-stage">
                          <ComponentMiniPreview spec={comp} palette={activePalette} />
                        </div>
                        {comp.spacingNote && (
                          <p style={{ margin: 0, fontSize: "12px", color: "#5c6472", lineHeight: 1.4 }}>
                            {comp.spacingNote}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="dd-evidence-block">
                    <div>
                      <strong>Measured evidence:</strong> {vm.componentStyle.card.measuredEvidence}
                    </div>
                    <div style={{ marginTop: "4px" }}>
                      <strong>Why this works:</strong> {vm.componentStyle.card.rationale}
                    </div>
                  </div>
                </article>
              )}

              {/* 5. Brand / Logo Direction — rendered ONLY when brandLogoDirection exists */}
              {vm.brandLogoDirection && (
                <article className="dd-card" data-testid="rec-card-brand-logo-direction">
                  <div className="dd-card-top">
                    <div>
                      <p className="dd-card-kicker">05 · Brand / Logo Direction</p>
                      <h3 className="dd-card-heading">Header Mark &amp; Clearspace</h3>
                    </div>
                    <span className="dd-pill">
                      Surface: {vm.brandLogoDirection.spec.surfaceCompatibility}
                    </span>
                  </div>

                  <div className="dd-type-metrics">
                    <span className="dd-pill">
                      Placement: {vm.brandLogoDirection.spec.detectedPlacement}
                    </span>
                    <span className="dd-pill">
                      Scale: {vm.brandLogoDirection.spec.measuredScaleNote}
                    </span>
                    <span className="dd-pill">
                      Contrast: {vm.brandLogoDirection.spec.contrastStatus}
                    </span>
                  </div>

                  <div
                    style={{
                      background: "#ffffff",
                      border: "1px solid #e6e3da",
                      borderRadius: "10px",
                      padding: "12px 14px",
                    }}
                  >
                    <p style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 600, color: "#111622" }}>
                      Clear-Space, Balance &amp; Favicon Guidance
                    </p>
                    <ul className="dd-list">
                      {vm.brandLogoDirection.spec.guidance.map((tip) => (
                        <li key={tip}>{tip}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="dd-evidence-block">
                    <div>
                      <strong>Measured evidence:</strong> {vm.brandLogoDirection.card.measuredEvidence}
                    </div>
                    {vm.brandLogoDirection.spec.colorRelationship && (
                      <div style={{ marginTop: "4px" }}>
                        <strong>Color &amp; whitespace:</strong> {vm.brandLogoDirection.spec.colorRelationship} {vm.brandLogoDirection.spec.whitespaceNote}
                      </div>
                    )}
                    <div style={{ marginTop: "4px" }}>
                      <strong>Why this works:</strong> {vm.brandLogoDirection.card.rationale}
                    </div>
                  </div>
                </article>
              )}
            </div>

            {/* Phase 6: AI Visual Redesign Studio */}
            <div className="dd-ai-redesign-box" data-testid="ai-redesign-section">
              <div className="dd-card-top">
                <div>
                  <p className="dd-card-kicker" style={{ color: "#166534" }}>
                    AI Redesign
                  </p>
                  <h3 className="dd-card-heading" style={{ fontSize: "16.5px" }}>
                    Generate a redesign using:{" "}
                    {activeAlternative?.archetypeLabel ?? vm.archetypeLabel ?? "Recommended"} (
                    {vm.confidenceTier === "high"
                      ? "High"
                      : vm.confidenceTier === "medium"
                        ? "Medium"
                        : "Low"}{" "}
                    confidence)
                  </h3>
                  <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "#5c6472" }}>
                    Every proposal is validated against WCAG contrast, interactive touch targets, and your applied accessibility fixes before previewing.
                  </p>
                </div>

                <div className="dd-actions">
                  {aiRedesignState.isOpen && (
                    <button
                      type="button"
                      className="dd-btn-secondary"
                      onClick={() =>
                        setAiRedesignState((prev) => ({
                          ...prev,
                          isOpen: false,
                        }))
                      }
                    >
                      Close AI Redesign
                    </button>
                  )}
                  <button
                    type="button"
                    className="dd-btn-primary"
                    data-testid="generate-ai-redesign-btn"
                    disabled={!activeVisualSystem || aiRedesignState.isGenerating}
                    onClick={() => void handleGenerateAiRedesign()}
                  >
                    {aiRedesignState.isGenerating
                      ? "Planning Safe Redesign..."
                      : activeAiPlan
                        ? "AI Redesign Ready"
                        : "Generate Redesign"}
                  </button>
                </div>
              </div>

              {aiRedesignState.isOpen && aiRedesignState.isGenerating && (
                <p style={{ margin: "12px 0 0", fontSize: "13px", color: "#5c6472" }}>
                  Planning structured changes aligned with {activeAlternative?.label ?? "your selected direction"}...
                </p>
              )}

              {aiRedesignState.isOpen && aiRedesignState.error && (
                <div className="dd-banner dd-banner-caution" style={{ marginTop: "14px", marginBottom: 0 }}>
                  {aiRedesignState.error} Your deterministic Visual System Preview above remains available.
                </div>
              )}

              {aiRedesignState.isOpen && activeAiPlan && aiPreview && (
                <div style={{ marginTop: "16px" }} data-testid="ai-redesign-workspace">
                  {activeAiPlan.provider.warningMessage && (
                    <div
                      role="status"
                      data-testid="ai-redesign-fallback-notice"
                      className="dd-banner dd-banner-caution"
                    >
                      {activeAiPlan.provider.warningMessage} Rejected suggestions stay excluded; review safe accepted items below.
                    </div>
                  )}

                  <div className="dd-preview-compare-grid">
                    {/* BEFORE */}
                    <div className="dd-preview-pane" data-testid="ai-redesign-before-pane">
                      <div className="dd-preview-pane-head">
                        <span className="dd-preview-badge-before">BEFORE · Current Design</span>
                        <span style={{ fontSize: "11.5px", color: "#657082" }}>
                          rev #{aiPreview.beforeSnapshot.revision}
                          {baselineScore > 0 ? ` · ${baselineScore}/100` : ""}
                        </span>
                      </div>
                      <div
                        ref={aiBeforeScrollRef}
                        onScroll={() => handleAiScrollSync("before")}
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
                            background: aiPreview.beforeSnapshot.document.backgroundColor || "#ffffff",
                          }}
                        >
                          <iframe
                            sandbox="allow-scripts"
                            srcDoc={aiPreview.beforeSnapshot.html}
                            title={`AI Redesign Before preview for ${projectName}`}
                            scrolling="no"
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
                        </div>
                      </div>
                    </div>

                    {/* AFTER */}
                    <div className="dd-preview-pane" data-testid="ai-redesign-after-pane">
                      <div className="dd-preview-pane-head">
                        <span className="dd-preview-badge-after">
                          AFTER · AI Redesigned ({aiPreview.keptChanges.length} selected)
                        </span>
                        <span style={{ fontSize: "11.5px", color: "#166534", fontWeight: 600 }}>
                          {baselineScore > 0 ? `Score stays ${baselineScore}/100 until validated` : "Draft preview"}
                        </span>
                      </div>
                      <div
                        ref={aiAfterScrollRef}
                        onScroll={() => handleAiScrollSync("after")}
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
                            background: aiPreview.afterSnapshot.document.backgroundColor || "#ffffff",
                          }}
                        >
                          <iframe
                            sandbox="allow-scripts"
                            srcDoc={aiPreview.afterSnapshot.html}
                            title={`AI Redesign After preview for ${projectName}`}
                            scrolling="no"
                            data-testid="ai-redesign-after-iframe"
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
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Individual & Grouped Change Controls */}
                  <div className="dd-ai-changes-panel">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
                      <div>
                        <h4 style={{ margin: 0, fontSize: "14.5px", fontWeight: 700, color: "#111622" }}>
                          Changes Made ({aiPreview.keptChanges.length} of {activeAiPlan.acceptedChanges.length} kept)
                        </h4>
                        <span style={{ fontSize: "12px", color: "#5c6472" }}>
                          Keep or reject individual edits before staging into Updated Design.
                        </span>
                      </div>
                      <div className="dd-actions">
                        <button
                          type="button"
                          className="dd-btn-secondary"
                          onClick={() =>
                            setAiRedesignState((prev) => ({
                              ...prev,
                              keptIds: new Set(activeAiPlan.acceptedChanges.map((c) => c.id)),
                            }))
                          }
                        >
                          Accept All
                        </button>
                        <button
                          type="button"
                          className="dd-btn-secondary"
                          onClick={() =>
                            setAiRedesignState((prev) => ({
                              ...prev,
                              keptIds: new Set(),
                            }))
                          }
                        >
                          Reject All
                        </button>
                        <button
                          type="button"
                          className="dd-btn-primary"
                          data-testid="apply-ai-redesign-btn"
                          disabled={!isLiveRedesignSupported || aiPreview.keptChanges.length === 0}
                          onClick={() => {
                            if (onApplyAiRedesignChanges && aiPreview.keptChanges.length > 0) {
                              onApplyAiRedesignChanges(
                                aiPreview.keptChanges,
                                activeAiPlan.selectedDirectionLabel,
                              );
                            }
                            setAppliedBannerMessage(
                              `Staged ${aiPreview.keptChanges.length} AI redesign change${aiPreview.keptChanges.length === 1 ? "" : "s"} into Updated Design. Review, approve, and validate above to re-score.`,
                            );
                            setAiRedesignState((prev) => ({ ...prev, isOpen: false }));
                          }}
                        >
                          Apply Selected Changes ({aiPreview.keptChanges.length})
                        </button>
                      </div>
                    </div>

                    {AI_REDESIGN_UI_GROUPS.map((grp) => {
                      const items = activeAiPlan.acceptedChanges.filter(
                        (c) => mapAiChangeCategoryToUiGroup(c.category) === grp.id,
                      );
                      if (items.length === 0) return null;
                      const keptInGroup = items.filter((i) => aiRedesignState.keptIds.has(i.id)).length;

                      return (
                        <div key={grp.id} className="dd-ai-group-card" data-testid={`ai-group-${grp.id}`}>
                          <div className="dd-ai-group-head">
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <strong style={{ fontSize: "13px", color: "#111622" }}>
                                {grp.label}
                              </strong>
                              <span className="dd-pill">
                                {keptInGroup}/{items.length} kept
                              </span>
                            </div>
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="dd-toggle-mini"
                                data-testid={`ai-group-accept-${grp.id}`}
                                onClick={() =>
                                  setAiRedesignState((prev) => {
                                    const next = new Set(prev.keptIds);
                                    for (const item of items) next.add(item.id);
                                    return { ...prev, keptIds: next };
                                  })
                                }
                              >
                                Accept All
                              </button>
                              <button
                                type="button"
                                className="dd-toggle-mini"
                                data-testid={`ai-group-reject-${grp.id}`}
                                onClick={() =>
                                  setAiRedesignState((prev) => {
                                    const next = new Set(prev.keptIds);
                                    for (const item of items) next.delete(item.id);
                                    return { ...prev, keptIds: next };
                                  })
                                }
                              >
                                Reject All
                              </button>
                            </div>
                          </div>

                          {items.map((item) => {
                            const kept = aiRedesignState.keptIds.has(item.id);
                            return (
                              <div
                                key={item.id}
                                className="dd-ai-change-row"
                                data-kept={String(kept)}
                                data-testid={`ai-change-item-${item.id}`}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                    <span className="dd-pill">{item.category}</span>
                                    <strong style={{ fontSize: "12.5px", color: "#111622" }}>
                                      {item.targetElementLabel} · {item.property}
                                    </strong>
                                  </div>
                                  <div style={{ fontSize: "12px", color: "#3c4453", marginTop: "3px" }}>
                                    {String(item.before)} →{" "}
                                    <strong style={{ color: "#166534" }}>{String(item.after)}</strong>
                                  </div>
                                  <div style={{ fontSize: "11.5px", color: "#5c6472", marginTop: "2px" }}>
                                    Reason: {item.reason}
                                  </div>
                                </div>
                                <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                                  <button
                                    type="button"
                                    className="dd-toggle-mini"
                                    data-variant="keep"
                                    aria-pressed={kept}
                                    onClick={() =>
                                      setAiRedesignState((prev) => {
                                        const next = new Set(prev.keptIds);
                                        next.add(item.id);
                                        return { ...prev, keptIds: next };
                                      })
                                    }
                                  >
                                    ✓ Keep change
                                  </button>
                                  <button
                                    type="button"
                                    className="dd-toggle-mini"
                                    data-variant="reject"
                                    aria-pressed={!kept}
                                    onClick={() =>
                                      setAiRedesignState((prev) => {
                                        const next = new Set(prev.keptIds);
                                        next.delete(item.id);
                                        return { ...prev, keptIds: next };
                                      })
                                    }
                                  >
                                    ✕ Reject change
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {vm.limitations.length > 0 && (
              <div className="dd-limitations" data-testid="design-direction-limitations">
                <strong>Scope notes ({vm.providerLabel}):</strong>{" "}
                {vm.limitations.join(" · ")}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
