"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { GocaraLogo } from "@/components/brand/gocara-logo";
import { AuditCertificateCard } from "@/components/audit-certificate-card";
import type { IssuedCertificateResponse } from "@/lib/certificates/types";
import { FigmaBridgeModal, type FigmaBridgeSyncData } from "@/components/figma-bridge-modal";
import { UxAuditExportPanel } from "@/components/workspace/ux-audit-export-panel";
import { BetaFeedbackModal } from "@/components/beta/beta-feedback-modal";
import { CheckIcon, ThumbsDownIcon, ThumbsUpIcon } from "@/components/ui/icons";
import {
  EARLY_ACCESS_LABEL,
  hasShownSessionFeedbackPrompt,
  markSessionFeedbackPromptShown,
  trackBetaEvent,
} from "@/lib/beta/early-access";
import type { BetaFeedbackType } from "@/lib/db/schema";
import {
  computeOverallWebsiteScore,
  getPageEffectiveScore,
  type WebsitePageAuditEntry,
} from "@/lib/workspace/website-multi-page";
import {
  uiSubcategoryLabels,
  uxSubcategoryLabels,
  type AuditIssue,
  type DualAxisScoreSummary,
  type EditableElement,
  type EditorDocument,
  type ScreenshotSource,
  type UiSubcategory,
  type UxSubcategory,
} from "@/lib/domain";
import { computeDualAxisScoresFromIssues } from "@/lib/audit/dual-axis-engine";
import { simulateAttentionHeatmap } from "@/lib/ai/attention-simulation";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  validateApprovedDesign,
  validateDesignImprovements,
  type DesignArtifactSnapshot,
  type DesignValidationReport,
  type DualPaneFixItem,
  type DesignValidationSummary,
  type SandboxViewportMode,
} from "@/lib/workspace/dual-pane-helpers";

export type CanvasViewMode = "original" | "heatmap" | "fixed" | "compare";
export type InspectorTab = "ai-fixes" | "manual-editor" | "code";
export type WorkflowStep = "audit" | "improve" | "review" | "validate" | "figma" | "export";

const ZOOM_STEPS = [70, 80, 90, 100, 110, 125, 150, 175, 200] as const;
const DEFAULT_FIT_ZOOM = 100;

export interface DualPaneWorkspaceProps {
  projectId: string;
  projectName: string;
  initialDocument: EditorDocument;
  initialFixes: DualPaneFixItem[];
  baselineScore: number;
  baselineDualAxis?: DualAxisScoreSummary;
  screenshotUrl?: string | null;
  sourceLabel?: string;
  inputSource?: ScreenshotSource;
  canLiveRedesign?: boolean;
  auditIssues?: AuditIssue[];
  websitePages?: WebsitePageAuditEntry[];
  activeWebsitePageId?: string;
  isDemoMode?: boolean;
  onResetInput?: () => void;
}

const SEVERITY_STYLES: Record<string, { bg: string; color: string; border: string; label: string }> = {
  critical: {
    bg: "#fef2f2",
    color: "#b91c1c",
    border: "#fecaca",
    label: "Critical",
  },
  high: {
    bg: "#fff7ed",
    color: "#c2410c",
    border: "#fed7aa",
    label: "High Impact",
  },
  medium: {
    bg: "#fefce8",
    color: "#a16207",
    border: "#fde68a",
    label: "Medium",
  },
  low: {
    bg: "#f8fafc",
    color: "#475569",
    border: "#e2e8f0",
    label: "Polish",
  },
};

const TARGET_HIGHLIGHT_COLORS: Record<
  string,
  { stroke: string; tint: string; activeTint: string; glow: string }
> = {
  critical: {
    stroke: "#dc2626",
    tint: "rgba(220, 38, 38, 0.06)",
    activeTint: "rgba(220, 38, 38, 0.14)",
    glow: "0 0 0 3px rgba(220, 38, 38, 0.18)",
  },
  high: {
    stroke: "#ea580c",
    tint: "rgba(234, 88, 12, 0.06)",
    activeTint: "rgba(234, 88, 12, 0.14)",
    glow: "0 0 0 3px rgba(234, 88, 12, 0.18)",
  },
  medium: {
    stroke: "#d97706",
    tint: "rgba(217, 119, 6, 0.06)",
    activeTint: "rgba(217, 119, 6, 0.14)",
    glow: "0 0 0 3px rgba(217, 119, 6, 0.18)",
  },
  low: {
    stroke: "#475569",
    tint: "rgba(71, 85, 105, 0.05)",
    activeTint: "rgba(71, 85, 105, 0.12)",
    glow: "0 0 0 3px rgba(71, 85, 105, 0.16)",
  },
  resolved: {
    stroke: "#166534",
    tint: "rgba(22, 101, 52, 0.05)",
    activeTint: "rgba(22, 101, 52, 0.13)",
    glow: "0 0 0 3px rgba(22, 101, 52, 0.18)",
  },
};

const WORKFLOW_STEPS: Array<{ id: WorkflowStep; label: string; number: string }> = [
  { id: "audit", label: "Audit", number: "01" },
  { id: "improve", label: "Improve", number: "02" },
  { id: "review", label: "Review", number: "03" },
  { id: "validate", label: "Validate", number: "04" },
  { id: "figma", label: "Figma", number: "05" },
  { id: "export", label: "Export", number: "06" },
];

function DiagnosticAnnotationPin({
  anchorXPercent,
  anchorYPercent,
  label,
  ariaLabel,
  title,
  color,
  isActive,
  isHovered,
  isQuiet,
  testId,
  buttonRef,
  onClick,
  onMouseEnter,
  onMouseLeave,
}: {
  anchorXPercent: number;
  anchorYPercent: number;
  label: string;
  ariaLabel: string;
  title: string;
  color: string;
  isActive: boolean;
  isHovered: boolean;
  isQuiet: boolean;
  testId: string;
  buttonRef?: (el: HTMLElement | null) => void;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}) {
  const goLeft = anchorXPercent > 72;
  const goUp = anchorYPercent > 86;
  const dx = goLeft ? -20 : 20;
  const dy = goUp ? -12 : 12;
  const arrowBaseX = goLeft ? -15 : 15;
  const badgeLeft = goLeft ? -41 : 21;
  const badgeTop = dy - 10;

  return (
    <div
      style={{
        position: "absolute",
        left: `${anchorXPercent}%`,
        top: `${anchorYPercent}%`,
        width: 0,
        height: 0,
        overflow: "visible",
        pointerEvents: "none",
        zIndex: isActive ? 35 : isHovered ? 30 : 24,
        opacity: isQuiet ? 0.45 : 1,
        transition: "opacity 0.15s ease",
      }}
    >
      {/* 7px Target Dot */}
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          left: "-3.5px",
          top: "-3.5px",
          width: "7px",
          height: "7px",
          borderRadius: "999px",
          background: isActive ? "#111622" : color,
          border: "1.5px solid #ffffff",
          boxShadow: "0 1px 3px rgba(17, 22, 34, 0.3)",
          display: "block",
        }}
      />
      {/* Thin SVG Leader Line + Subtle Arrowhead */}
      <svg
        aria-hidden="true"
        width="1"
        height="1"
        viewBox="0 0 1 1"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          overflow: "visible",
          pointerEvents: "none",
        }}
      >
        <path
          d={`M 0 0 L 0 ${dy} L ${dx} ${dy}`}
          fill="none"
          stroke={isActive ? "#111622" : color}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={`M ${arrowBaseX} ${dy - 3} L ${dx} ${dy} L ${arrowBaseX} ${dy + 3}`}
          fill="none"
          stroke={isActive ? "#111622" : color}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {/* Compact ~20px Marker Badge */}
      <button
        ref={buttonRef}
        type="button"
        data-testid={testId}
        data-active={String(isActive)}
        data-hovered={String(isHovered)}
        aria-label={ariaLabel}
        title={title}
        onClick={onClick}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        style={{
          position: "absolute",
          left: `${badgeLeft}px`,
          top: `${badgeTop}px`,
          width: "20px",
          height: "20px",
          padding: 0,
          borderRadius: "999px",
          border: "1.5px solid #ffffff",
          background: isActive ? "#111622" : color,
          color: "#ffffff",
          fontSize: "10px",
          fontWeight: 700,
          lineHeight: 1,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "auto",
          cursor: "pointer",
          boxShadow: isActive
            ? "0 3px 10px rgba(17, 22, 34, 0.28)"
            : "0 2px 6px rgba(17, 22, 34, 0.2)",
          transform: isActive ? "scale(1.1)" : isHovered ? "scale(1.05)" : "scale(1)",
          transition: "transform 0.14s ease, background-color 0.14s ease",
        }}
      >
        {label}
      </button>
    </div>
  );
}

function SandboxedAfterIframe({
  hostRef,
  html,
  title,
  afterViewport,
  isWebsiteCapturedHtml,
  forceProportionalScale,
  targetDesktopWidth,
  targetDesktopHeight,
  afterHostWidth,
  canvasViewportWidth,
  boxHeightPx,
  scaledHeightPx,
  scrollExternally,
  withBoxShadow,
  children,
}: {
  hostRef: React.RefObject<HTMLDivElement | null>;
  html: string;
  title: string;
  afterViewport: SandboxViewportMode;
  isWebsiteCapturedHtml: boolean;
  forceProportionalScale?: boolean;
  targetDesktopWidth: number;
  targetDesktopHeight?: number;
  afterHostWidth: number;
  canvasViewportWidth: number;
  boxHeightPx: number;
  scaledHeightPx?: number;
  scrollExternally?: boolean;
  withBoxShadow?: boolean;
  children?: React.ReactNode;
}) {
  const targetViewportPx =
    afterViewport === "mobile"
      ? 390
      : afterViewport === "tablet"
      ? 768
      : isWebsiteCapturedHtml || forceProportionalScale
      ? Math.max(320, targetDesktopWidth || 1440)
      : 0;
  const measuredHost =
    afterHostWidth ||
    (canvasViewportWidth > 0
      ? withBoxShadow
        ? Math.max(220, Math.floor((canvasViewportWidth - 52) / 2))
        : canvasViewportWidth
      : 0);
  const useScaledViewport =
    (isWebsiteCapturedHtml || Boolean(forceProportionalScale)) &&
    targetViewportPx > 0 &&
    measuredHost > 0;
  const scale = useScaledViewport ? Math.min(1, measuredHost / targetViewportPx) : 1;
  const resolvedBoxHeight = scaledHeightPx ?? boxHeightPx;
  const scaledIframeHeight =
    scrollExternally && targetDesktopHeight
      ? Math.max(Math.round(resolvedBoxHeight / scale), targetDesktopHeight)
      : Math.round(resolvedBoxHeight / scale);

  return (
    <div
      ref={hostRef}
      style={{
        position: "relative",
        width: "100%",
        display: "flex",
        justifyContent: "center",
      }}
    >
      {useScaledViewport ? (
        <div
          style={{
            position: "relative",
            width: `${Math.round(targetViewportPx * scale)}px`,
            maxWidth: "100%",
            height: `${resolvedBoxHeight}px`,
            overflow: "hidden",
            border: "1px solid #d5d1c5",
            borderRadius: "8px",
            background: "#ffffff",
            ...(withBoxShadow ? { boxShadow: "0 4px 14px rgba(17, 22, 34, 0.08)" } : {}),
            transition: "width 0.18s ease",
          }}
        >
          <iframe
            sandbox="allow-scripts"
            srcDoc={html}
            title={title}
            scrolling={scrollExternally ? "no" : "yes"}
            data-testid="after-redesign-iframe"
            data-after-viewport={afterViewport}
            data-viewport-px={String(targetViewportPx)}
            style={{
              width: `${targetViewportPx}px`,
              height: `${scaledIframeHeight}px`,
              border: "none",
              background: "#ffffff",
              display: "block",
              overflow: scrollExternally ? "hidden" : "auto",
              transform: scale < 1 ? `scale(${scale})` : undefined,
              transformOrigin: "top left",
            }}
          />
          {children}
        </div>
      ) : (
        <div
          style={{
            position: "relative",
            width:
              afterViewport === "mobile"
                ? "min(100%, 390px)"
                : afterViewport === "tablet"
                ? "min(100%, 768px)"
                : "100%",
            height: `${resolvedBoxHeight}px`,
            border: "1px solid #d5d1c5",
            borderRadius: "8px",
            background: "#ffffff",
            overflow: "hidden",
            ...(withBoxShadow ? { boxShadow: "0 4px 14px rgba(17, 22, 34, 0.08)" } : {}),
            transition: "width 0.18s ease",
          }}
        >
          <iframe
            sandbox="allow-scripts"
            srcDoc={html}
            title={title}
            scrolling={scrollExternally ? "no" : "yes"}
            data-testid="after-redesign-iframe"
            style={{
              width: "100%",
              height: "100%",
              border: "none",
              background: "#ffffff",
              display: "block",
            }}
          />
          {children}
        </div>
      )}
    </div>
  );
}

export function DualPaneWorkspace({
  projectId,
  projectName,
  initialDocument: propInitialDocument,
  initialFixes,
  baselineScore: propBaselineScore,
  baselineDualAxis: propBaselineDualAxis,
  screenshotUrl: propScreenshotUrl,
  sourceLabel: propSourceLabel,
  inputSource,
  canLiveRedesign: propCanLiveRedesign,
  auditIssues: propAuditIssues = [],
  websitePages,
  activeWebsitePageId,
  isDemoMode = false,
  onResetInput,
}: DualPaneWorkspaceProps) {
  const [websitePagesState, setWebsitePagesState] = useState<WebsitePageAuditEntry[]>(
    () => websitePages ?? [],
  );
  const [selectedWebsitePageId, setSelectedWebsitePageId] = useState<string | null>(
    () => activeWebsitePageId ?? websitePages?.[0]?.id ?? null,
  );

  const activePageRecord = useMemo(
    () => websitePagesState.find((p) => p.id === selectedWebsitePageId) ?? null,
    [websitePagesState, selectedWebsitePageId],
  );

  const initialDocument = activePageRecord ? activePageRecord.initialDocument : propInitialDocument;
  const baselineScore = activePageRecord ? activePageRecord.baselineScore : propBaselineScore;
  const baselineDualAxis = activePageRecord ? activePageRecord.baselineDualAxis : propBaselineDualAxis;
  const screenshotUrl = activePageRecord ? activePageRecord.screenshotUrl : propScreenshotUrl;
  const sourceLabel = activePageRecord ? activePageRecord.sourceLabel : propSourceLabel;
  const canLiveRedesign = activePageRecord ? activePageRecord.canLiveRedesign : propCanLiveRedesign;
  const auditIssues = activePageRecord ? activePageRecord.auditIssues : propAuditIssues;

  const isLiveRedesignSupported =
    canLiveRedesign ??
    (inputSource === "figma-capture" ||
      initialDocument.source === "screenshot-reconstruction" ||
      initialDocument.source === "website-dom" ||
      !screenshotUrl);

  const isWebsiteCapturedHtml =
    initialDocument.source === "website-dom" &&
    Boolean(initialDocument.reconstruction?.capturedWebsiteSnapshot);

  const reconstructionSourceLabel =
    initialDocument.source === "website-dom"
      ? "Extracted Website DOM"
      : initialDocument.source === "screenshot-reconstruction"
      ? "Reconstructed Screenshot Layout"
      : initialDocument.source === "figma" || inputSource === "figma-capture"
      ? "Imported Figma Frame"
      : "Structured Design";

  // Workflow & View State
  const [workflowStep, setWorkflowStep] = useState<WorkflowStep>("improve");
  const [canvasMode, setCanvasMode] = useState<CanvasViewMode>("fixed");
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("ai-fixes");
  const [afterViewport, setAfterViewport] = useState<SandboxViewportMode>("desktop");
  const [honestFallbackNotice, setHonestFallbackNotice] = useState(false);
  const [zoomPercent, setZoomPercent] = useState<number>(DEFAULT_FIT_ZOOM);
  const [isFitWidth, setIsFitWidth] = useState<boolean>(true);
  const [canvasViewportWidth, setCanvasViewportWidth] = useState<number>(0);
  const [beforeHostWidth, setBeforeHostWidth] = useState<number>(0);
  const [afterHostWidth, setAfterHostWidth] = useState<number>(0);
  const [naturalImageSize, setNaturalImageSize] = useState<{ width: number; height: number } | null>(null);

  // Canonical Shared Design State: originalDesign -> updatedDesign -> approvedDesign -> validationReport
  const originalDesign = useMemo<DesignArtifactSnapshot>(
    () => createDesignSnapshot(initialDocument, projectName, [], [], 0),
    [initialDocument, projectName],
  );
  const [updatedDesign, setUpdatedDesign] = useState<DesignArtifactSnapshot>(() =>
    createDesignSnapshot(initialDocument, projectName, [], [], 0),
  );
  const [approvedDesign, setApprovedDesign] = useState<DesignArtifactSnapshot | null>(null);
  const [validationReport, setValidationReport] = useState<DesignValidationReport | null>(null);
  const [serverCertificateState, setServerCertificateState] = useState<{
    snapshotKey: string;
    issued: IssuedCertificateResponse;
  } | null>(null);
  const [certificateIssueError, setCertificateIssueError] = useState<string | null>(null);
  const [fixes, setFixes] = useState<DualPaneFixItem[]>(initialFixes);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(initialFixes[0]?.id ?? null);
  const [hoveredIssueId, setHoveredIssueId] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string>(
    initialDocument.elements[0]?.id ?? "audit-primary-cta",
  );
  const issueCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const canvasTargetRefs = useRef<Record<string, HTMLElement | null>>({});
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const beforeHostRef = useRef<HTMLDivElement | null>(null);
  const afterHostRef = useRef<HTMLDivElement | null>(null);
  const beforeScrollRef = useRef<HTMLDivElement | null>(null);
  const afterScrollRef = useRef<HTMLDivElement | null>(null);
  const isSyncingCompareScrollRef = useRef<boolean>(false);

  useEffect(() => {
    const container = canvasScrollRef.current;
    if (!container) return;

    const updateViewportWidth = () => {
      const innerWidth = Math.max(240, container.clientWidth - 24);
      setCanvasViewportWidth((prev) => (prev === innerWidth ? prev : innerWidth));
    };

    updateViewportWidth();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateViewportWidth);
      return () => window.removeEventListener("resize", updateViewportWidth);
    }

    const observer = new ResizeObserver(() => {
      updateViewportWidth();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [canvasMode, screenshotUrl]);

  // Approval & Figma State
  const [isApproved, setIsApproved] = useState(false);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showFigmaModal, setShowFigmaModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackModalPrefill, setFeedbackModalPrefill] = useState<{
    type?: BetaFeedbackType;
    rating?: number;
  }>({});
  const [showExperiencePrompt, setShowExperiencePrompt] = useState(false);

  function maybeTriggerSessionFeedbackPrompt() {
    if (isDemoMode || hasShownSessionFeedbackPrompt()) return;
    markSessionFeedbackPromptShown();
    setShowExperiencePrompt(true);
  }

  function handleOpenExportModal() {
    setWorkflowStep("export");
    setShowExportModal(true);
    trackBetaEvent("export_completed", { projectId, isDemo: isDemoMode });
    maybeTriggerSessionFeedbackPrompt();
  }

  useEffect(() => {
    if (!showReviewModal && !showExportModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showExportModal) setShowExportModal(false);
      else if (showReviewModal) setShowReviewModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showReviewModal, showExportModal]);
  const [figmaSyncData, setFigmaSyncData] = useState<FigmaBridgeSyncData | null>(null);
  const [isFigmaLoading, setIsFigmaLoading] = useState(false);
  const [figmaError, setFigmaError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [fixApplicationFeedback, setFixApplicationFeedback] = useState<{
    tone: "info" | "warning" | "error";
    message: string;
  } | null>(null);

  // Canonical active snapshot & computed scores (score ONLY updates from validated results)
  const activeCanonicalDesign = approvedDesign ?? updatedDesign;
  const workingDoc = activeCanonicalDesign.document;

  useEffect(() => {
    const afterHost = afterHostRef.current;
    const beforeHost = beforeHostRef.current;
    if (!afterHost && !beforeHost) return;

    const updateWidths = () => {
      if (afterHost) {
        const w = Math.max(200, Math.round(afterHost.clientWidth));
        setAfterHostWidth((prev) => (prev === w ? prev : w));
      }
      if (beforeHost) {
        const bw = Math.max(200, Math.round(beforeHost.clientWidth));
        setBeforeHostWidth((prev) => (prev === bw ? prev : bw));
      }
    };

    updateWidths();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateWidths);
      return () => window.removeEventListener("resize", updateWidths);
    }

    const observer = new ResizeObserver(() => {
      updateWidths();
    });
    if (afterHost) observer.observe(afterHost);
    if (beforeHost) observer.observe(beforeHost);
    return () => observer.disconnect();
  }, [canvasMode, afterViewport, activeCanonicalDesign.revision, isLiveRedesignSupported]);

  function handleComparePaneScroll(source: "before" | "after") {
    if (isSyncingCompareScrollRef.current) return;
    const from = source === "before" ? beforeScrollRef.current : afterScrollRef.current;
    const to = source === "before" ? afterScrollRef.current : beforeScrollRef.current;
    if (!from || !to) return;
    isSyncingCompareScrollRef.current = true;
    to.scrollTop = from.scrollTop;
    requestAnimationFrame(() => {
      isSyncingCompareScrollRef.current = false;
    });
  }

  const computedBaselineDualAxis = useMemo<DualAxisScoreSummary>(
    () =>
      baselineDualAxis ??
      computeDualAxisScoresFromIssues(
        initialFixes.map((f) => ({
          axis: f.axis,
          category: f.category ?? "consistency",
          severity: f.severity,
          principle: f.principle,
        })),
        initialDocument.elements.length,
      ).dualAxis,
    [baselineDualAxis, initialFixes, initialDocument.elements.length],
  );

  const currentScore = useMemo(
    () => (validationReport ? validationReport.validatedScore : baselineScore),
    [validationReport, baselineScore],
  );

  const currentDualAxis = useMemo<DualAxisScoreSummary>(
    () => validationReport?.validatedDualAxis ?? computedBaselineDualAxis,
    [validationReport, computedBaselineDualAxis],
  );

  const appliedCount = useMemo(
    () => (isLiveRedesignSupported ? updatedDesign.appliedChangeIds.length : 0),
    [isLiveRedesignSupported, updatedDesign.appliedChangeIds.length],
  );

  const resolvedCount = useMemo(
    () => (validationReport ? validationReport.resolvedIssueIds.length : 0),
    [validationReport],
  );

  const resolvedCertificateIssues = useMemo(() => {
    if (!validationReport) return [];
    const resolvedIds = new Set(validationReport.resolvedIssueIds);
    return fixes
      .filter((fix) => resolvedIds.has(fix.id))
      .map((fix) => ({
        id: fix.id,
        title: fix.title,
        category: fix.categoryLabel,
      }));
  }, [validationReport, fixes]);

  const auditedCertificateUrl =
    activePageRecord?.url ?? initialDocument.reconstruction?.pageUrl ?? sourceLabel ?? projectName;

  const validationSummary = useMemo<DesignValidationSummary>(
    () =>
      validationReport
        ? validationReport.summary
        : validateDesignImprovements(activeCanonicalDesign.document, fixes, baselineScore),
    [validationReport, activeCanonicalDesign.document, fixes, baselineScore],
  );

  const displayDoc = canvasMode === "original" ? originalDesign.document : workingDoc;

  const attentionResult = useMemo(
    () => simulateAttentionHeatmap(displayDoc),
    [displayDoc],
  );

  const generatedCode = activeCanonicalDesign.tsx;

  const canZoomOut = zoomPercent > ZOOM_STEPS[0];
  const canZoomIn = zoomPercent < ZOOM_STEPS[ZOOM_STEPS.length - 1];

  const stageWidthCss = useMemo(() => {
    if (isFitWidth && zoomPercent === DEFAULT_FIT_ZOOM) {
      return "100%";
    }
    if (canvasViewportWidth > 0) {
      return `${Math.round(canvasViewportWidth * (zoomPercent / 100))}px`;
    }
    return `${zoomPercent}%`;
  }, [isFitWidth, zoomPercent, canvasViewportWidth]);

  function handleZoomOut() {
    const prevStep = [...ZOOM_STEPS].reverse().find((step) => step < zoomPercent);
    if (prevStep !== undefined) {
      setZoomPercent(prevStep);
      setIsFitWidth(false);
    }
  }

  function handleZoomIn() {
    const nextStep = ZOOM_STEPS.find((step) => step > zoomPercent);
    if (nextStep !== undefined) {
      setZoomPercent(nextStep);
      setIsFitWidth(false);
    }
  }

  function handleZoomFit() {
    setZoomPercent(DEFAULT_FIT_ZOOM);
    setIsFitWidth(true);
  }

  function handleZoomReset100() {
    setZoomPercent(100);
    setIsFitWidth(false);
  }

  // Bidirectional Canvas <-> Audit Card Sync Handlers
  function handleSelectIssueFromPin(issueId: string) {
    setActiveIssueId(issueId);
    if (inspectorTab !== "ai-fixes") {
      setInspectorTab("ai-fixes");
    }
    requestAnimationFrame(() => {
      issueCardRefs.current[issueId]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "nearest",
      });
    });
  }

  function handleSelectIssueFromCard(issueId: string) {
    setActiveIssueId(issueId);
    const matchingFix = fixes.find((item) => item.id === issueId);
    if (matchingFix?.targetElementId) {
      setSelectedElementId(matchingFix.targetElementId);
    }

    // Keep current zoom when reasonable; gently restore readable scale only when tiny/zoomed out
    if (zoomPercent < 90) {
      setZoomPercent(DEFAULT_FIT_ZOOM);
      setIsFitWidth(true);
    } else if (matchingFix?.hasReliableTarget && matchingFix.targetBoxPercent) {
      const renderedWidthPx = (canvasViewportWidth || 620) * (zoomPercent / 100);
      const targetWidthPx = renderedWidthPx * (matchingFix.targetBoxPercent.widthPercent / 100);
      if (targetWidthPx < 72 && zoomPercent < 125) {
        setZoomPercent(zoomPercent < 110 ? 110 : 125);
        setIsFitWidth(false);
      }
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        canvasTargetRefs.current[issueId]?.scrollIntoView({
          behavior: "smooth",
          block: "center",
          inline: "center",
        });
      });
    });
  }

  function handleHoverIssueStart(issueId: string) {
    setHoveredIssueId(issueId);
  }

  function handleHoverIssueEnd(issueId: string) {
    setHoveredIssueId((prev) => (prev === issueId ? null : prev));
  }

  // Handlers
  function handleApplyFix(fixId: string) {
    setActiveIssueId(fixId);
    if (!isLiveRedesignSupported) {
      setHonestFallbackNotice(true);
      setWorkflowStep("review");
      setCanvasMode("compare");
      return;
    }

    const updated = applyFixesToDesignSnapshot(updatedDesign, fixes, [fixId]);
    setUpdatedDesign(updated.snapshot);
    setFixes(updated.fixes);

    if (updated.changedCount === 0) {
      setFixApplicationFeedback({
        tone: "error",
        message: updated.summaryMessage,
      });
      return;
    }

    setFixApplicationFeedback(
      updated.conflicts.length > 0
        ? { tone: "warning", message: updated.summaryMessage }
        : null,
    );
    setApprovedDesign(null);
    setValidationReport(null);
    setIsApproved(false);
    setWorkflowStep("review");
    setCanvasMode("compare");
  }

  function handleApplyAllFixes() {
    if (!isLiveRedesignSupported) {
      setHonestFallbackNotice(true);
      setWorkflowStep("review");
      setCanvasMode("compare");
      return;
    }

    const unappliedIds = fixes.filter((f) => !f.applied).map((f) => f.id);
    if (unappliedIds.length === 0) return;

    const updated = applyFixesToDesignSnapshot(updatedDesign, fixes, unappliedIds);
    setUpdatedDesign(updated.snapshot);
    setFixes(updated.fixes);

    if (updated.failedFixes.length > 0 || updated.conflicts.length > 0) {
      setFixApplicationFeedback({
        tone: updated.changedCount === 0 ? "error" : "warning",
        message: updated.summaryMessage,
      });
    } else {
      setFixApplicationFeedback({
        tone: "info",
        message: updated.summaryMessage,
      });
    }

    if (updated.changedCount > 0) {
      trackBetaEvent("ai_fix_applied", { projectId, isDemo: isDemoMode });
      setApprovedDesign(null);
      setValidationReport(null);
      setIsApproved(false);
      setWorkflowStep("review");
      setCanvasMode("compare");
    }
  }

  function handleManualElementChange(patch: Partial<EditableElement>) {
    if (!isLiveRedesignSupported) {
      setHonestFallbackNotice(true);
      return;
    }

    const nextElements = updatedDesign.document.elements.map((el) => {
      if (el.id === selectedElementId) {
        return { ...el, ...patch };
      }
      return el;
    });
    const nextDoc: EditorDocument = {
      ...updatedDesign.document,
      elements: nextElements,
    };

    const relevantFix = fixes.find((f) => f.targetElementId === selectedElementId);
    const nextAppliedIds = new Set(updatedDesign.appliedChangeIds);
    const nextSummaries = [...updatedDesign.appliedChangesSummary];
    if (relevantFix) {
      nextAppliedIds.add(relevantFix.id);
      if (
        relevantFix.structuredChange &&
        !nextSummaries.some((s) => s.elementId === relevantFix.structuredChange!.elementId)
      ) {
        nextSummaries.push(relevantFix.structuredChange);
      }
      setFixes((prev) =>
        prev.map((f) => (f.id === relevantFix.id ? { ...f, applied: true, status: "fixed" } : f)),
      );
    }

    setUpdatedDesign(
      createDesignSnapshot(
        nextDoc,
        projectName,
        Array.from(nextAppliedIds),
        nextSummaries,
        updatedDesign.revision + 1,
        originalDesign.document,
      ),
    );
    setApprovedDesign(null);
    setValidationReport(null);
    setIsApproved(false);
  }

  function handleApproveChanges() {
    if (!isLiveRedesignSupported) {
      setHonestFallbackNotice(true);
      setShowReviewModal(false);
      return;
    }
    // Freeze updatedDesign as the single canonical approvedDesign without inflating UX score
    setApprovedDesign(updatedDesign);
    setIsApproved(true);
    setApprovedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    setValidationReport(null);
    setWorkflowStep("validate");
    setShowReviewModal(false);
  }

  function handleRunValidation() {
    const targetApproved = approvedDesign;
    if (!targetApproved || !isLiveRedesignSupported) return;
    setCertificateIssueError(null);
    const { report, verifiedFixes } = validateApprovedDesign(
      targetApproved,
      baselineScore,
      fixes,
      originalDesign.document,
      baselineDualAxis,
    );
    setValidationReport(report);
    setFixes(verifiedFixes);
    trackBetaEvent("validation_completed", { projectId, isDemo: isDemoMode });
    maybeTriggerSessionFeedbackPrompt();
  }

  const validatedSnapshotKey =
    validationReport && approvedDesign && isLiveRedesignSupported
      ? `${projectId}:${approvedDesign.id}:${approvedDesign.revision}:${validationReport.validatedAt}`
      : null;

  const activeServerCertificate =
    validatedSnapshotKey && serverCertificateState?.snapshotKey === validatedSnapshotKey
      ? serverCertificateState.issued
      : null;

  const isIssuingCertificate = Boolean(
    validatedSnapshotKey && !activeServerCertificate && !certificateIssueError,
  );

  useEffect(() => {
    if (!validatedSnapshotKey || !validationReport || !approvedDesign || !isLiveRedesignSupported) {
      return;
    }
    if (serverCertificateState?.snapshotKey === validatedSnapshotKey) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    void fetch("/api/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        projectId,
        projectName,
        auditedUrl:
          activePageRecord?.url ?? initialDocument.reconstruction?.pageUrl ?? sourceLabel ?? projectName,
        baselineScore,
        baselineDualAxis,
        originalDocument: originalDesign.document,
        approvedDesign,
        validationReport,
        fixes,
        isDemo: isDemoMode,
      }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | (IssuedCertificateResponse & { error?: string })
          | null;
        if (!active) return;
        if (!res.ok || !data?.certificate) {
          setCertificateIssueError(
            data?.error || "Could not issue server-signed certificate.",
          );
          return;
        }
        setCertificateIssueError(null);
        setServerCertificateState({
          snapshotKey: validatedSnapshotKey,
          issued: data,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setCertificateIssueError("Could not reach certificate issuance service.");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    validatedSnapshotKey,
    validationReport,
    approvedDesign,
    isLiveRedesignSupported,
    serverCertificateState?.snapshotKey,
    projectId,
    projectName,
    activePageRecord?.url,
    initialDocument.reconstruction?.pageUrl,
    sourceLabel,
    baselineScore,
    baselineDualAxis,
    originalDesign.document,
    fixes,
    isDemoMode,
  ]);

  async function handleInitiateFigmaSync() {
    setIsFigmaLoading(true);
    setFigmaError(null);
    setShowFigmaModal(true);

    try {
      const res = await fetch("/api/figma/sync-payload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initialDocument: originalDesign.document,
          modifiedDocument: activeCanonicalDesign.document,
          projectId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to establish Figma sync session.");
      }

      setFigmaSyncData({
        syncCode: data.syncCode,
        deepLinkUrl: data.deepLinkUrl,
        webUrl: data.webUrl,
        expiresAt: data.expiresAt,
        manifest: data.manifest,
      });
      setWorkflowStep("figma");
    } catch (err) {
      setFigmaError(err instanceof Error ? err.message : "Figma sync session error.");
    } finally {
      setIsFigmaLoading(false);
    }
  }

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      setCopiedCode(false);
    }
  }

  const selectedElement = workingDoc.elements.find((el) => el.id === selectedElementId);

  const compareIntrinsicWidth = Math.max(
    320,
    naturalImageSize?.width ?? initialDocument.width ?? 1440,
  );
  const compareIntrinsicHeight = Math.max(
    320,
    naturalImageSize?.height ?? initialDocument.height ?? 900,
  );
  const compareSharedPaneWidth =
    beforeHostWidth > 0 && afterHostWidth > 0
      ? Math.min(beforeHostWidth, afterHostWidth)
      : afterHostWidth ||
        beforeHostWidth ||
        Math.max(220, Math.floor((canvasViewportWidth - 52) / 2));
  const compareFitScale =
    compareSharedPaneWidth > 0 ? Math.min(1, compareSharedPaneWidth / compareIntrinsicWidth) : 1;
  const compareDisplayWidth =
    compareSharedPaneWidth > 0 ? Math.round(compareIntrinsicWidth * compareFitScale) : 280;
  const compareScaledHeight = Math.max(
    240,
    Math.round(compareIntrinsicHeight * compareFitScale),
  );
  const compareViewportHeight = Math.min(580, Math.max(320, compareScaledHeight));
  const compareNeedsVerticalScroll = compareScaledHeight > compareViewportHeight;
  const appliedFixesForAfter = fixes.filter(
    (fix) => fix.applied === true && fix.applyStatus !== "failed",
  );

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#fcfbf7",
        color: "#111622",
        display: "flex",
        flexDirection: "column",
        fontFamily: "var(--gc-font-sans, Inter, -apple-system, BlinkMacSystemFont, sans-serif)",
      }}
    >
      {/* 1. TOP WORKSPACE HEADER & BRAND BAR */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          background: "#fcfbf7",
          borderBottom: "1px solid #e6e3da",
          padding: "12px 24px",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <div
          style={{
            maxWidth: "1440px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          {/* Brand + Breadcrumb */}
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <Link href="/" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
              <GocaraLogo variant="compact" size={26} inverted idSuffix="dual-pane-header" />
            </Link>
            <span style={{ color: "#d5d1c5", fontSize: "16px" }} aria-hidden="true">/</span>
            <Link
              href="/projects"
              style={{
                fontSize: "14px",
                fontWeight: 500,
                color: "#657082",
                textDecoration: "none",
              }}
            >
              Projects
            </Link>
            <span style={{ color: "#d5d1c5", fontSize: "16px" }} aria-hidden="true">/</span>
            <span style={{ fontSize: "14px", fontWeight: 500, color: "#111622" }}>
              {projectName}
            </span>
            {isDemoMode ? (
              <span
                className="beta-demo-badge"
                data-testid="demo-mode-badge"
                title="Interactive sample project — isolated from real user projects and exports."
              >
                Demo sample
              </span>
            ) : (
              <span
                className="early-access-pill"
                data-testid="early-access-badge"
                title="You're using Gocara Early Access."
              >
                {EARLY_ACCESS_LABEL}
              </span>
            )}
            {sourceLabel && (
              <span
                style={{
                  fontFamily: "var(--gc-font-mono)",
                  fontSize: "12px",
                  fontWeight: 400,
                  padding: "4px 8px",
                  borderRadius: "6px",
                  background: "#f7f5ed",
                  border: "1px solid #e6e3da",
                  color: "#3c4453",
                }}
              >
                {sourceLabel}
              </span>
            )}
          </div>

          {/* Center: 6-Step Workflow Progress Indicator */}
          <nav aria-label="Workflow progress" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", maxWidth: "100%" }}>
            {WORKFLOW_STEPS.map((step, idx) => {
              const isCurrent = workflowStep === step.id;
              const isPast =
                WORKFLOW_STEPS.findIndex((s) => s.id === workflowStep) > idx ||
                (step.id === "audit" && appliedCount > 0) ||
                (step.id === "improve" && appliedCount > 0) ||
                (step.id === "validate" && Boolean(validationReport)) ||
                ((step.id === "review" || step.id === "figma") && isApproved);

              return (
                <div key={step.id} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    type="button"
                    data-testid={`workflow-step-${step.id}`}
                    onClick={() => {
                      if (step.id === "review") {
                        setWorkflowStep("review");
                        setCanvasMode("compare");
                      } else if (step.id === "validate") {
                        setWorkflowStep("validate");
                      } else if (step.id === "figma") {
                        void handleInitiateFigmaSync();
                      } else if (step.id === "export") {
                        handleOpenExportModal();
                      } else {
                        setWorkflowStep(step.id);
                      }
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "6px 12px",
                      borderRadius: "8px",
                      border: isCurrent
                        ? "1px solid #111622"
                        : isPast
                        ? "1px solid #e6e3da"
                        : "1px solid transparent",
                      background: isCurrent
                        ? "#ffffff"
                        : isPast
                        ? "#f7f5ed"
                        : "transparent",
                      color: isCurrent ? "#111622" : isPast ? "#3c4453" : "#657082",
                      boxShadow: isCurrent ? "0 1px 4px rgba(17, 22, 34, 0.08)" : "none",
                      fontSize: "13px",
                      fontWeight: isCurrent ? 500 : 400,
                      cursor: "pointer",
                      transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--gc-font-mono, monospace)",
                        fontSize: "11px",
                        fontWeight: 700,
                        opacity: isCurrent ? 1 : 0.65,
                      }}
                    >
                      {step.number}
                    </span>
                    <span>{step.label}</span>
                    {isPast && !isCurrent && (
                      <span style={{ color: "#166534", fontSize: "12px", fontWeight: 700 }}>✓</span>
                    )}
                  </button>
                  {idx < WORKFLOW_STEPS.length - 1 && (
                    <span style={{ color: "#d5d1c5", fontSize: "12px" }}>→</span>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Right: Live UX Score + Page Switcher + Actions */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {websitePagesState.length > 0 && (
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "6px 10px",
                  borderRadius: "10px",
                  background: "#ffffff",
                  border: "1px solid #e6e3da",
                  fontSize: "13px",
                  color: "#3c4453",
                  fontWeight: 600,
                }}
              >
                <span style={{ color: "#657082" }}>Page:</span>
                <select
                  aria-label="Select website page"
                  data-testid="website-page-switcher"
                  value={selectedWebsitePageId ?? ""}
                  onChange={(e) => {
                    const nextPageId = e.target.value;
                    if (!nextPageId || nextPageId === selectedWebsitePageId) return;
                    const targetPage = websitePagesState.find((p) => p.id === nextPageId);
                    if (!targetPage || targetPage.status !== "audited") return;

                    setWebsitePagesState((prev) =>
                      prev.map((p) =>
                        p.id === selectedWebsitePageId
                          ? {
                              ...p,
                              updatedDesign,
                              approvedDesign,
                              validationReport,
                              fixes,
                              isApproved,
                              approvedAt,
                            }
                          : p,
                      ),
                    );
                    setSelectedWebsitePageId(nextPageId);
                    setUpdatedDesign(targetPage.updatedDesign);
                    setApprovedDesign(targetPage.approvedDesign);
                    setValidationReport(targetPage.validationReport);
                    setFixes(targetPage.fixes);
                    setIsApproved(targetPage.isApproved);
                    setApprovedAt(targetPage.approvedAt);
                    setActiveIssueId(targetPage.fixes[0]?.id ?? null);
                    setSelectedElementId(
                      targetPage.initialDocument.elements[0]?.id ?? "audit-primary-cta",
                    );
                    setHoveredIssueId(null);
                    setFixApplicationFeedback(null);
                    setFigmaSyncData(null);
                    setNaturalImageSize(null);
                    if (targetPage.isApproved) {
                      setWorkflowStep("validate");
                      setCanvasMode("compare");
                    } else if (targetPage.updatedDesign.appliedChangeIds.length > 0) {
                      setWorkflowStep("review");
                      setCanvasMode("compare");
                    } else {
                      setWorkflowStep("improve");
                      setCanvasMode("fixed");
                    }
                  }}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "#111622",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                    outline: "none",
                  }}
                >
                  {websitePagesState.map((pg) => {
                    const liveScore =
                      pg.id === selectedWebsitePageId
                        ? currentScore
                        : getPageEffectiveScore(pg);
                    const label =
                      pg.status === "failed"
                        ? `${pg.title} — ⚠ Capture failed`
                        : `${pg.title} — ${liveScore ?? 0}/100`;
                    return (
                      <option
                        key={pg.id}
                        value={pg.id}
                        disabled={pg.status !== "audited"}
                      >
                        {label}
                      </option>
                    );
                  })}
                </select>
              </label>
            )}

            {websitePagesState.length > 1 && (() => {
              const livePagesForScore = websitePagesState.map((pg) =>
                pg.id === selectedWebsitePageId
                  ? { ...pg, updatedDesign, approvedDesign, validationReport, fixes }
                  : pg,
              );
              const overallScore = computeOverallWebsiteScore(livePagesForScore);
              if (overallScore === null) return null;
              return (
                <div
                  data-testid="website-overall-score"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "6px 12px",
                    borderRadius: "8px",
                    background: "#f7f5ed",
                    border: "1px solid #e6e3da",
                    fontSize: "13px",
                    fontWeight: 500,
                    color: "#111622",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  <span style={{ color: "#657082" }}>Website Score</span>
                  <strong style={{ color: overallScore >= 80 ? "#166534" : "#b45309", fontWeight: 600 }}>
                    {overallScore}/100
                  </strong>
                </div>
              );
            })()}

            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "6px 12px",
                borderRadius: "8px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                fontSize: "13px",
                fontWeight: 500,
                color: "#111622",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <span style={{ color: "#657082" }}>Overall</span>
              <span
                data-testid="workspace-ux-score"
                style={{
                  color: currentScore >= 80 ? "#166534" : currentScore >= 65 ? "#b45309" : "#b91c1c",
                  fontWeight: 600,
                  fontSize: "14px",
                }}
              >
                {currentScore}/100
              </span>
              {currentScore > baselineScore && (
                <span style={{ color: "#166534", fontSize: "13px", fontWeight: 600 }}>
                  (+{currentScore - baselineScore})
                </span>
              )}
              <span style={{ color: "#d5d1c5" }}>|</span>
              <span
                data-testid="workspace-ui-score"
                style={{ fontSize: "12px", color: "#3c4453", fontWeight: 500 }}
                title="UI Visual Craft Score"
              >
                UI {currentDualAxis.uiScore}
              </span>
              <span
                data-testid="workspace-ux-subscore"
                style={{ fontSize: "12px", color: "#3c4453", fontWeight: 500 }}
                title="UX Usability Score"
              >
                UX {currentDualAxis.uxScore}
              </span>
            </div>

            {onResetInput && (
              <button
                type="button"
                onClick={onResetInput}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  background: "#ffffff",
                  border: "1px solid #e6e3da",
                  color: "#3c4453",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Switch Input
              </button>
            )}

            <button
              type="button"
              className="beta-topbar-feedback-btn"
              data-testid="workspace-feedback-btn"
              onClick={() => {
                setFeedbackModalPrefill({});
                setShowFeedbackModal(true);
              }}
            >
              Give Feedback
            </button>

            {!isApproved ? (
              <button
                type="button"
                onClick={() => {
                  setWorkflowStep("review");
                  setCanvasMode("compare");
                }}
                style={{
                  padding: "9px 18px",
                  borderRadius: "8px",
                  background: "#111622",
                  border: "1px solid #111622",
                  color: "#ffffff",
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "pointer",
                  boxShadow: "0 2px 10px rgba(17, 22, 34, 0.14)",
                }}
              >
                Review Changes ({appliedCount}/{fixes.length}) →
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenExportModal}
                style={{
                  padding: "9px 20px",
                  borderRadius: "8px",
                  background: "#111622",
                  border: "1px solid #111622",
                  color: "#ffffff",
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "pointer",
                  boxShadow: "0 2px 12px rgba(17, 22, 34, 0.18)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span>Export &amp; Sync</span>
                <span>→</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 2. MAIN 2-PANE WORKSPACE: LEFT CANVAS + RIGHT INSPECTOR */}
      <main
        style={{
          flex: 1,
          maxWidth: "1440px",
          width: "100%",
          boxSizing: "border-box",
          margin: "0 auto",
          padding: "clamp(14px, 2.5vw, 24px) clamp(12px, 3vw, 28px)",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))",
          gap: "24px",
          alignItems: "start",
        }}
      >
        {/* LEFT PANE: VISUAL DESIGN CANVAS */}
        <section
          aria-label="Visual Design Canvas"
          style={{
            minWidth: 0,
            maxWidth: "100%",
            boxSizing: "border-box",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "18px",
            padding: "12px 14px 14px",
            boxShadow: "0 12px 32px -8px rgba(17, 22, 34, 0.06)",
          }}
        >
          {/* Compact Canvas Title Line */}
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "6px 12px",
              marginBottom: "8px",
            }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600, letterSpacing: "-0.015em", color: "#111622" }}>
              {canvasMode === "original"
                ? "Original Design (Baseline)"
                : canvasMode === "heatmap"
                ? "Cognitive Attention Heatmap"
                : canvasMode === "compare"
                ? "Before / After Comparison"
                : "Redesigned Preview"}
            </h2>
            <span style={{ fontSize: "12px", color: "#657082" }}>
              {!isLiveRedesignSupported && (canvasMode === "fixed" || canvasMode === "compare")
                ? "Editable reconstruction unavailable · original capture active"
                : canvasMode === "fixed" && appliedCount > 0
                ? `${reconstructionSourceLabel} · ${appliedCount} staged (rev #${activeCanonicalDesign.revision})`
                : canvasMode === "compare"
                ? `${reconstructionSourceLabel} · Original vs live output`
                : `${reconstructionSourceLabel} · Friction pins`}
            </span>
          </div>

          {/* Single Consolidated Compact Canvas Toolbar: VIEW · COMPARE · ZOOM */}
          <div
            data-testid="canvas-controls-toolbar"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "4px",
              maxWidth: "100%",
              boxSizing: "border-box",
              background: "#f7f5ed",
              border: "1px solid #e6e3da",
              borderRadius: "9px",
              padding: "3px 4px",
              marginBottom: "10px",
            }}
          >
            {/* VIEW Group */}
            <div
              role="group"
              aria-label="View controls"
              style={{
                display: "inline-flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "2px",
                maxWidth: "100%",
              }}
            >
              <span
                style={{
                  fontSize: "8.5px",
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                  color: "#657082",
                  textTransform: "uppercase",
                  fontFamily: "var(--gc-font-mono, monospace)",
                }}
              >
                VIEW
              </span>
              <div
                role="tablist"
                aria-label="Canvas View Mode"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "1px",
                  background: "rgba(255, 255, 255, 0.55)",
                  border: "1px solid #e6e3da",
                  borderRadius: "6px",
                  padding: "1px",
                }}
              >
                {(
                  [
                    { id: "original", label: "Original" },
                    { id: "heatmap", label: "Heatmap" },
                    { id: "fixed", label: "Updated Preview" },
                  ] as const
                ).map((tab) => {
                  const active = canvasMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCanvasMode(tab.id)}
                      className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                      style={{
                        padding: "3px 4.5px",
                        borderRadius: "4px",
                        border: active ? "1px solid #d5d1c5" : "1px solid transparent",
                        cursor: "pointer",
                        fontSize: "10.5px",
                        fontWeight: 600,
                        lineHeight: 1.2,
                        whiteSpace: "nowrap",
                        background: active ? "#ffffff" : "transparent",
                        color: active ? "#111622" : "#657082",
                        boxShadow: active ? "0 1px 2px rgba(17, 22, 34, 0.06)" : "none",
                        transition: "background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* COMPARE Group */}
            <div
              role="group"
              aria-label="Compare controls"
              style={{
                display: "inline-flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "2px",
                maxWidth: "100%",
                paddingLeft: "4px",
                borderLeft: "1px solid #dedad0",
              }}
            >
              <span
                style={{
                  fontSize: "8.5px",
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                  color: "#657082",
                  textTransform: "uppercase",
                  fontFamily: "var(--gc-font-mono, monospace)",
                }}
              >
                COMPARE
              </span>
              <button
                type="button"
                aria-pressed={canvasMode === "compare"}
                onClick={() => setCanvasMode("compare")}
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                style={{
                  padding: "3px 5px",
                  borderRadius: "5px",
                  border: canvasMode === "compare" ? "1px solid #d5d1c5" : "1px solid #e6e3da",
                  cursor: "pointer",
                  fontSize: "10.5px",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  whiteSpace: "nowrap",
                  background: canvasMode === "compare" ? "#ffffff" : "rgba(255, 255, 255, 0.55)",
                  color: canvasMode === "compare" ? "#111622" : "#657082",
                  boxShadow: canvasMode === "compare" ? "0 1px 2px rgba(17, 22, 34, 0.06)" : "none",
                  transition: "background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease",
                }}
              >
                Before / After
              </button>

              <button
                type="button"
                aria-pressed={showAnnotations}
                onClick={() => setShowAnnotations((prev) => !prev)}
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "3px 5.5px",
                  borderRadius: "5px",
                  border: showAnnotations ? "1px solid #111622" : "1px solid #e6e3da",
                  background: showAnnotations ? "#111622" : "#ffffff",
                  color: showAnnotations ? "#ffffff" : "#657082",
                  fontSize: "10.5px",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  whiteSpace: "nowrap",
                  cursor: "pointer",
                  transition: "background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease",
                }}
              >
                <span>Show Annotations</span>
              </button>
            </div>

            {/* ZOOM Group */}
            <div
              role="group"
              aria-label="Canvas Zoom Controls"
              data-testid="canvas-zoom-toolbar"
              style={{
                display: "inline-flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "2px",
                maxWidth: "100%",
                paddingLeft: "4px",
                borderLeft: "1px solid #dedad0",
              }}
            >
              <span
                style={{
                  fontSize: "8.5px",
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                  color: "#657082",
                  textTransform: "uppercase",
                  fontFamily: "var(--gc-font-mono, monospace)",
                }}
              >
                ZOOM
              </span>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  background: "rgba(255, 255, 255, 0.7)",
                  border: "1px solid #e6e3da",
                  borderRadius: "6px",
                  padding: "1px",
                  gap: "1px",
                }}
              >
                <button
                  type="button"
                  data-testid="canvas-zoom-level"
                  aria-label={`Reset zoom to 100% (current ${zoomPercent}%)`}
                  aria-pressed={!isFitWidth && zoomPercent === 100}
                  onClick={handleZoomReset100}
                  className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  style={{
                    height: "21px",
                    minWidth: "30px",
                    padding: "0 4px",
                    borderRadius: "4px",
                    border: !isFitWidth && zoomPercent === 100 ? "1px solid #d5d1c5" : "1px solid transparent",
                    background: !isFitWidth && zoomPercent === 100 ? "#ffffff" : "transparent",
                    color: "#111622",
                    fontSize: "10.5px",
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {zoomPercent}%
                </button>
                <button
                  type="button"
                  data-testid="canvas-zoom-fit"
                  aria-label="Fit width"
                  aria-pressed={isFitWidth}
                  onClick={handleZoomFit}
                  className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  style={{
                    height: "21px",
                    padding: "0 4.5px",
                    borderRadius: "4px",
                    border: isFitWidth ? "1px solid #d5d1c5" : "1px solid transparent",
                    background: isFitWidth ? "#ffffff" : "transparent",
                    color: isFitWidth ? "#111622" : "#657082",
                    fontSize: "10.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                    boxShadow: isFitWidth ? "0 1px 2px rgba(17, 22, 34, 0.06)" : "none",
                  }}
                >
                  Fit
                </button>
                <button
                  type="button"
                  data-testid="canvas-zoom-out"
                  aria-label="Zoom out"
                  disabled={!canZoomOut}
                  onClick={handleZoomOut}
                  className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  style={{
                    width: "18px",
                    height: "21px",
                    borderRadius: "4px",
                    border: "1px solid transparent",
                    background: "transparent",
                    color: canZoomOut ? "#111622" : "#a3aab6",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: canZoomOut ? "pointer" : "not-allowed",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  −
                </button>
                <button
                  type="button"
                  data-testid="canvas-zoom-in"
                  aria-label="Zoom in"
                  disabled={!canZoomIn}
                  onClick={handleZoomIn}
                  className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  style={{
                    width: "18px",
                    height: "21px",
                    borderRadius: "4px",
                    border: "1px solid transparent",
                    background: "transparent",
                    color: canZoomIn ? "#111622" : "#a3aab6",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: canZoomIn ? "pointer" : "not-allowed",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Compact Single-Line Step 03 · Review Before/After Approval Bar */}
          {workflowStep === "review" && (
            <div
              data-testid="review-step-banner"
              style={{
                marginBottom: "10px",
                padding: "6px 10px",
                borderRadius: "9px",
                background: "#f7f5ed",
                border: "1px solid #d5d1c5",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  minWidth: 0,
                  flex: "1 1 240px",
                }}
              >
                <span
                  style={{
                    fontSize: "10.5px",
                    fontWeight: 700,
                    color: "#111622",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    fontFamily: "var(--gc-font-mono, monospace)",
                    background: "#ffffff",
                    border: "1px solid #d5d1c5",
                    borderRadius: "5px",
                    padding: "2px 6px",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  Step 03
                </span>
                <span
                  style={{
                    fontSize: "12px",
                    color: "#3c4453",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={
                    isLiveRedesignSupported
                      ? `Comparing Original Design against Updated Design (rev #${updatedDesign.revision} · ${appliedCount} staged edit${appliedCount === 1 ? "" : "s"}). Score remains ${baselineScore}/100 until validated.`
                      : "Editable reconstruction is not available for this input yet. Original capture remains unchanged."
                  }
                >
                  {isLiveRedesignSupported
                    ? `Review Before & After · rev #${updatedDesign.revision} · ${appliedCount} staged · ${baselineScore}/100 until validated`
                    : "Review Original · Editable reconstruction unavailable"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => setWorkflowStep("improve")}
                  className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                  style={{
                    padding: "4px 10px",
                    borderRadius: "6px",
                    background: "#ffffff",
                    border: "1px solid #d5d1c5",
                    color: "#111622",
                    fontSize: "11.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  Back to Edit
                </button>
                {isLiveRedesignSupported && (
                  <button
                    type="button"
                    data-testid="approve-next-btn"
                    onClick={handleApproveChanges}
                    className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                    style={{
                      padding: "5px 11px",
                      borderRadius: "6px",
                      background: "#111622",
                      border: "none",
                      color: "#ffffff",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Approve &amp; Next →
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Honest Fallback Notice when raster input cannot generate editable UI */}
          {!isLiveRedesignSupported && honestFallbackNotice && workflowStep !== "review" && (
            <div
              data-testid="live-redesign-fallback-banner"
              style={{
                marginBottom: "14px",
                padding: "12px 16px",
                borderRadius: "12px",
                background: "#fff7ed",
                border: "1px solid #fed7aa",
                color: "#9a3412",
                fontSize: "13px",
                fontWeight: 500,
              }}
            >
              <strong>Editable reconstruction is not available for this input yet.</strong> Original capture stays intact; issues remain unresolved until an editable structure is available.
            </div>
          )}

          {/* Interactive Canvas Surface (Single Scroll Viewport for Long Pages & Zoom) */}
          <div
            ref={canvasScrollRef}
            data-testid="canvas-scroll-container"
            style={{
              position: "relative",
              borderRadius: "14px",
              overflowY: "auto",
              overflowX: zoomPercent > 100 ? "auto" : "hidden",
              background: "#f7f5ed",
              border:
                canvasMode === "fixed" && appliedCount > 0
                  ? "1px solid #d5d1c5"
                  : "1px solid #e6e3da",
              minHeight: "500px",
              maxHeight: "72vh",
              padding: "12px",
              boxSizing: "border-box",
            }}
          >
            {/* COMPARE MODE: Side-by-Side Split */}
            {canvasMode === "compare" ? (
                <div
                  data-testid="before-after-compare-grid"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
                    gap: "12px",
                    width: stageWidthCss,
                    margin: zoomPercent <= 100 ? "0 auto" : "0",
                    alignItems: "start",
                  }}
                >
                  {/* Left: Original (BEFORE) */}
                  <div
                    data-testid="compare-before-pane"
                    style={{
                      position: "relative",
                      minWidth: 0,
                      background: "#fcfbf7",
                      borderRadius: "10px",
                      padding: "10px",
                      border: "1px solid #e6e3da",
                      boxSizing: "border-box",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        minHeight: "28px",
                        marginBottom: "8px",
                        gap: "6px",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-block",
                          padding: "3px 8px",
                          borderRadius: "6px",
                          background: "#fef2f2",
                          border: "1px solid #fecaca",
                          color: "#b91c1c",
                          fontSize: "11.5px",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                        }}
                      >
                        BEFORE ({baselineScore}/100)
                      </span>
                      <span style={{ fontSize: "11px", color: "#657082", whiteSpace: "nowrap" }}>
                        {fixes.length} issue{fixes.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    <div
                      ref={beforeHostRef}
                      style={{ width: "100%", boxSizing: "border-box" }}
                    >
                      <div
                        ref={beforeScrollRef}
                        data-testid="compare-before-viewport"
                        onScroll={() => handleComparePaneScroll("before")}
                        style={{
                          width: "100%",
                          height: `${compareViewportHeight}px`,
                          overflowY: compareNeedsVerticalScroll ? "auto" : "hidden",
                          overflowX: "hidden",
                          display: "flex",
                          justifyContent: "center",
                          alignItems: "flex-start",
                          borderRadius: "8px",
                          background: "#ffffff",
                        }}
                      >
                        <div
                          style={{
                            position: "relative",
                            width: `${compareDisplayWidth}px`,
                            height: `${compareScaledHeight}px`,
                            flexShrink: 0,
                            border: "1px solid #d5d1c5",
                            borderRadius: "8px",
                            overflow: screenshotUrl ? "visible" : "hidden",
                            background: "#ffffff",
                            boxShadow: "0 4px 14px rgba(17, 22, 34, 0.08)",
                          }}
                        >
                          {screenshotUrl ? (
                            <Image
                              src={screenshotUrl}
                              alt="Original capture"
                              width={compareIntrinsicWidth}
                              height={compareIntrinsicHeight}
                              unoptimized
                              style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "contain",
                                display: "block",
                                borderRadius: "7px",
                              }}
                            />
                          ) : (
                            <iframe
                              sandbox="allow-scripts"
                              srcDoc={originalDesign.html}
                              title={`Original baseline design for ${projectName}`}
                              scrolling="no"
                              data-testid="before-design-iframe"
                              style={{
                                width: `${compareIntrinsicWidth}px`,
                                height: `${Math.round(compareScaledHeight / compareFitScale)}px`,
                                border: "none",
                                background: "#ffffff",
                                display: "block",
                                overflow: "hidden",
                                transform: compareFitScale < 1 ? `scale(${compareFitScale})` : undefined,
                                transformOrigin: "top left",
                              }}
                            />
                          )}
                          {showAnnotations &&
                            fixes.map((fix) => {
                              const isActive = activeIssueId === fix.id;
                              const isHovered = hoveredIssueId === fix.id;
                              const isQuiet = activeIssueId !== null && !isActive && !isHovered;
                              const palette =
                                TARGET_HIGHLIGHT_COLORS[fix.severity] ??
                                TARGET_HIGHLIGHT_COLORS.medium;
                              const hasBox = Boolean(
                                fix.hasReliableTarget && fix.targetBoxPercent,
                              );
                              const box = fix.targetBoxPercent;
                              const anchorX =
                                hasBox && box
                                  ? Math.min(
                                      96,
                                      Math.max(4, box.leftPercent + box.widthPercent * 0.5),
                                    )
                                  : fix.pinPosition.xPercent;
                              const anchorY =
                                hasBox && box
                                  ? box.topPercent + box.heightPercent > 88
                                    ? Math.max(4, box.topPercent)
                                    : Math.min(96, box.topPercent + box.heightPercent)
                                  : fix.pinPosition.yPercent;

                              return (
                                <React.Fragment key={`compare-orig-${fix.id}`}>
                                  {hasBox && box && (
                                    <div
                                      ref={(el) => {
                                        canvasTargetRefs.current[fix.id] = el;
                                      }}
                                      data-testid={`issue-target-${fix.number}`}
                                      data-active={String(isActive)}
                                      data-hovered={String(isHovered)}
                                      onClick={() => handleSelectIssueFromPin(fix.id)}
                                      onMouseEnter={() => handleHoverIssueStart(fix.id)}
                                      onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                                      style={{
                                        position: "absolute",
                                        left: `${box.leftPercent}%`,
                                        top: `${box.topPercent}%`,
                                        width: `${box.widthPercent}%`,
                                        height: `${box.heightPercent}%`,
                                        border: `${isActive || isHovered ? 1.5 : 1}px solid ${palette.stroke}`,
                                        background:
                                          isActive || isHovered
                                            ? palette.activeTint
                                            : "transparent",
                                        boxShadow:
                                          isActive || isHovered ? palette.glow : "none",
                                        borderRadius: "4px",
                                        cursor: "pointer",
                                        opacity: isQuiet ? 0.55 : 1,
                                        zIndex: isActive ? 25 : isHovered ? 22 : 18,
                                      }}
                                    />
                                  )}
                                  <DiagnosticAnnotationPin
                                    anchorXPercent={anchorX}
                                    anchorYPercent={anchorY}
                                    label={String(fix.number)}
                                    ariaLabel={`Issue #${fix.number}: ${fix.title}`}
                                    title={`#${fix.number}: ${fix.title}`}
                                    color={palette.stroke}
                                    isActive={isActive}
                                    isHovered={isHovered}
                                    isQuiet={isQuiet}
                                    testId={`issue-pin-${fix.number}`}
                                    buttonRef={
                                      !hasBox
                                        ? (el) => {
                                            canvasTargetRefs.current[fix.id] = el;
                                          }
                                        : undefined
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSelectIssueFromPin(fix.id);
                                    }}
                                    onMouseEnter={() => handleHoverIssueStart(fix.id)}
                                    onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                                  />
                                </React.Fragment>
                              );
                            })}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Sandboxed Redesigned UI (AFTER) */}
                  <div
                    data-testid="compare-after-pane"
                    style={{
                      position: "relative",
                      minWidth: 0,
                      background: "#fcfbf7",
                      borderRadius: "10px",
                      padding: "10px",
                      border: "1px solid #e6e3da",
                      boxSizing: "border-box",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "6px",
                        minHeight: "28px",
                        marginBottom: "8px",
                      }}
                    >
                      <div
                        style={{
                          display: "inline-block",
                          padding: "3px 8px",
                          borderRadius: "6px",
                          background: isLiveRedesignSupported ? "#f0fdf4" : "#fff7ed",
                          border: isLiveRedesignSupported ? "1px solid #bbf7d0" : "1px solid #fed7aa",
                          color: isLiveRedesignSupported ? "#166534" : "#9a3412",
                          fontSize: "11.5px",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {isLiveRedesignSupported
                          ? validationReport
                            ? `AFTER · ${currentScore}/100 · ${currentScore >= baselineScore ? `+${currentScore - baselineScore}` : `${currentScore - baselineScore}`}`
                            : `AFTER · rev #${activeCanonicalDesign.revision} (${appliedCount} staged)`
                          : "AFTER · Unavailable"}
                      </div>

                      {isLiveRedesignSupported && (
                        <div
                          style={{
                            display: "inline-flex",
                            gap: "2px",
                            background: "#f7f5ed",
                            padding: "2px",
                            borderRadius: "6px",
                            border: "1px solid #e6e3da",
                            flexShrink: 0,
                          }}
                        >
                          {(["desktop", "tablet", "mobile"] as const).map((vp) => (
                            <button
                              key={`cmp-vp-${vp}`}
                              type="button"
                              data-testid={`after-viewport-${vp}`}
                              aria-pressed={afterViewport === vp}
                              onClick={() => setAfterViewport(vp)}
                              style={{
                                padding: "2px 6px",
                                borderRadius: "4px",
                                border: "none",
                                background: afterViewport === vp ? "#111622" : "transparent",
                                color: afterViewport === vp ? "#ffffff" : "#657082",
                                fontSize: "10.5px",
                                fontWeight: 600,
                                cursor: "pointer",
                                textTransform: "capitalize",
                              }}
                            >
                              {vp}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {isLiveRedesignSupported ? (
                      <div
                        ref={afterScrollRef}
                        data-testid="compare-after-viewport"
                        onScroll={() => handleComparePaneScroll("after")}
                        style={{
                          width: "100%",
                          height: `${compareViewportHeight}px`,
                          overflowY: compareNeedsVerticalScroll ? "auto" : "hidden",
                          overflowX: "hidden",
                          borderRadius: "8px",
                          background: "#ffffff",
                        }}
                      >
                        <SandboxedAfterIframe
                          hostRef={afterHostRef}
                          html={activeCanonicalDesign.html}
                          title={`Live redesigned UI for ${projectName}`}
                          afterViewport={afterViewport}
                          isWebsiteCapturedHtml={isWebsiteCapturedHtml}
                          forceProportionalScale
                          targetDesktopWidth={compareIntrinsicWidth}
                          targetDesktopHeight={compareIntrinsicHeight}
                          afterHostWidth={compareSharedPaneWidth}
                          canvasViewportWidth={canvasViewportWidth}
                          boxHeightPx={compareScaledHeight}
                          scaledHeightPx={compareScaledHeight}
                          scrollExternally
                          withBoxShadow
                        >
                          {showAnnotations &&
                            appliedFixesForAfter.map((fix) => {
                              const isActive = activeIssueId === fix.id;
                              const isHovered = hoveredIssueId === fix.id;
                              const isQuiet = activeIssueId !== null && !isActive && !isHovered;
                              const hasBox = Boolean(
                                fix.hasReliableTarget && fix.targetBoxPercent,
                              );
                              const box = fix.targetBoxPercent;
                              const anchorX =
                                hasBox && box
                                  ? Math.min(
                                      96,
                                      Math.max(4, box.leftPercent + box.widthPercent * 0.5),
                                    )
                                  : fix.pinPosition.xPercent;
                              const anchorY =
                                hasBox && box
                                  ? box.topPercent + box.heightPercent > 88
                                    ? Math.max(4, box.topPercent)
                                    : Math.min(96, box.topPercent + box.heightPercent)
                                  : fix.pinPosition.yPercent;

                              return (
                                <React.Fragment key={`compare-after-${fix.id}`}>
                                  {hasBox && box && (
                                    <div
                                      data-testid={`after-applied-target-${fix.number}`}
                                      data-active={String(isActive)}
                                      data-hovered={String(isHovered)}
                                      onClick={() => handleSelectIssueFromPin(fix.id)}
                                      onMouseEnter={() => handleHoverIssueStart(fix.id)}
                                      onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                                      style={{
                                        position: "absolute",
                                        left: `${box.leftPercent}%`,
                                        top: `${box.topPercent}%`,
                                        width: `${box.widthPercent}%`,
                                        height: `${box.heightPercent}%`,
                                        border:
                                          isActive || isHovered
                                            ? "1.5px solid #10b981"
                                            : "1px dashed rgba(16, 185, 129, 0.5)",
                                        background:
                                          isActive || isHovered
                                            ? "rgba(16, 185, 129, 0.12)"
                                            : "transparent",
                                        boxShadow:
                                          isActive || isHovered
                                            ? "0 0 0 3px rgba(16, 185, 129, 0.18)"
                                            : "none",
                                        borderRadius: "4px",
                                        cursor: "pointer",
                                        opacity: isQuiet ? 0.5 : 1,
                                        zIndex: isActive ? 25 : isHovered ? 22 : 18,
                                      }}
                                    />
                                  )}
                                  <DiagnosticAnnotationPin
                                    anchorXPercent={anchorX}
                                    anchorYPercent={anchorY}
                                    label="✓"
                                    ariaLabel={`Applied fix #${fix.number}: ${fix.title}`}
                                    title={`Fixed #${fix.number}: ${fix.title}`}
                                    color="#10b981"
                                    isActive={isActive}
                                    isHovered={isHovered}
                                    isQuiet={isQuiet}
                                    testId={`after-applied-pin-${fix.number}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSelectIssueFromPin(fix.id);
                                    }}
                                    onMouseEnter={() => handleHoverIssueStart(fix.id)}
                                    onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                                  />
                                </React.Fragment>
                              );
                            })}
                        </SandboxedAfterIframe>
                      </div>
                    ) : (
                      <div
                        data-testid="live-redesign-fallback"
                        style={{
                          height: `${compareViewportHeight}px`,
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "center",
                          gap: "10px",
                          padding: "24px",
                          borderRadius: "10px",
                          background: "#ffffff",
                          border: "1px dashed #d5d1c5",
                          color: "#111622",
                          boxSizing: "border-box",
                        }}
                      >
                        <span style={{ fontSize: "12px", fontWeight: 700, color: "#9a3412", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                          No Editable Source Tree
                        </span>
                        <h3 style={{ margin: 0, fontSize: "17px", fontWeight: 700, color: "#111622" }}>
                          Editable reconstruction is not available for this input yet.
                        </h3>
                        <p style={{ margin: 0, fontSize: "13px", color: "#657082", lineHeight: 1.55 }}>
                          Structural confidence was too low to reconstruct reliable UI components cleanly without inventing content. Your original capture stays visible with zero unresolved changes faked.
                        </p>
                        <div style={{ fontSize: "12px", fontWeight: 600, color: "#3c4453" }}>
                          Score unchanged: {baselineScore}/100 · Resolved: 0/{fixes.length}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
            ) : isLiveRedesignSupported && canvasMode === "fixed" && activeCanonicalDesign.revision > 0 ? (
              /* LIVE SANDBOXED AFTER PREVIEW (When editable fixes exist in Updated Preview) */
              <div
                data-testid="canvas-design-stage"
                style={{
                  position: "relative",
                  width: stageWidthCss,
                  margin: zoomPercent <= 100 ? "0 auto" : "0",
                  borderRadius: "10px",
                  background: "#ffffff",
                  padding: "12px",
                  boxShadow: "0 4px 16px rgba(17, 22, 34, 0.06)",
                  boxSizing: "border-box",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "12px", fontWeight: 600, color: "#166534" }}>
                    Live Redesigned Render · {activeCanonicalDesign.id}
                  </span>
                  <div style={{ display: "inline-flex", gap: "4px", background: "#f7f5ed", padding: "2px", borderRadius: "7px", border: "1px solid #e6e3da" }}>
                    {(["desktop", "tablet", "mobile"] as const).map((vp) => (
                      <button
                        key={`single-vp-${vp}`}
                        type="button"
                        data-testid={`after-viewport-${vp}`}
                        aria-pressed={afterViewport === vp}
                        onClick={() => setAfterViewport(vp)}
                        style={{
                          padding: "3px 8px",
                          borderRadius: "5px",
                          border: "none",
                          background: afterViewport === vp ? "#111622" : "transparent",
                          color: afterViewport === vp ? "#ffffff" : "#657082",
                          fontSize: "11px",
                          fontWeight: 600,
                          cursor: "pointer",
                          textTransform: "capitalize",
                        }}
                      >
                        {vp}
                      </button>
                    ))}
                  </div>
                </div>
                <SandboxedAfterIframe
                  hostRef={afterHostRef}
                  html={activeCanonicalDesign.html}
                  title={`Live redesigned preview for ${projectName}`}
                  afterViewport={afterViewport}
                  isWebsiteCapturedHtml={isWebsiteCapturedHtml}
                  targetDesktopWidth={initialDocument.width}
                  afterHostWidth={afterHostWidth}
                  canvasViewportWidth={canvasViewportWidth}
                  boxHeightPx={isWebsiteCapturedHtml ? 620 : 540}
                >
                  {showAnnotations && initialDocument.source !== "website-dom" && (
                    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                      {fixes.map((fix) => {
                        const isActive = activeIssueId === fix.id;
                        const isHovered = hoveredIssueId === fix.id;
                        const isQuiet = activeIssueId !== null && !isActive && !isHovered;
                        const isAppliedClean = fix.applied && fix.applyStatus !== "failed";
                        const palette =
                          TARGET_HIGHLIGHT_COLORS[
                            isAppliedClean || fix.status === "validated" ? "resolved" : fix.severity
                          ] ?? TARGET_HIGHLIGHT_COLORS.medium;
                        const box = fix.hasReliableTarget ? fix.targetBoxPercent : undefined;
                        const anchorX = box ? box.leftPercent + box.widthPercent * 0.5 : fix.pinPosition.xPercent;
                        const anchorY = box ? box.topPercent + box.heightPercent * 0.5 : fix.pinPosition.yPercent;

                        return (
                          <DiagnosticAnnotationPin
                            key={`iframe-pin-${fix.id}`}
                            anchorXPercent={anchorX}
                            anchorYPercent={anchorY}
                            label={isAppliedClean ? "✓" : String(fix.number)}
                            ariaLabel={`Issue #${fix.number}: ${fix.title}`}
                            title={`#${fix.number}: ${fix.title}`}
                            color={isAppliedClean ? "#10b981" : palette.stroke}
                            isActive={isActive}
                            isHovered={isHovered}
                            isQuiet={isQuiet}
                            testId={`issue-pin-${fix.number}`}
                            buttonRef={(el) => {
                              canvasTargetRefs.current[fix.id] = el;
                            }}
                            onClick={() => handleSelectIssueFromPin(fix.id)}
                            onMouseEnter={() => handleHoverIssueStart(fix.id)}
                            onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                          />
                        );
                      })}
                    </div>
                  )}
                </SandboxedAfterIframe>
              </div>
            ) : screenshotUrl ? (
              /* SCREENSHOT WORKSPACE CANVAS (Fit Width by default, vertically scrollable, aspect-locked overlays) */
              <div
                data-testid="canvas-design-stage"
                style={{
                  position: "relative",
                  width: stageWidthCss,
                  margin: zoomPercent <= 100 ? "0 auto" : "0",
                  borderRadius: "10px",
                  background: "#ffffff",
                  boxShadow: "0 4px 16px rgba(17, 22, 34, 0.06)",
                }}
              >
                <Image
                  src={screenshotUrl}
                  alt={`${projectName} visual UI capture`}
                  width={naturalImageSize?.width ?? 1440}
                  height={naturalImageSize?.height ?? 900}
                  unoptimized
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                      setNaturalImageSize((prev) =>
                        prev?.width === img.naturalWidth && prev?.height === img.naturalHeight
                          ? prev
                          : { width: img.naturalWidth, height: img.naturalHeight },
                      );
                    }
                  }}
                  style={{
                    width: "100%",
                    height: "auto",
                    display: "block",
                    borderRadius: "10px",
                  }}
                />

                {/* INVISIBLE TARGET ANCHORS WHEN ANNOTATIONS ARE OFF (Allows Card -> Canvas scroll with 0 visible overlays) */}
                {!showAnnotations &&
                  canvasMode !== "heatmap" &&
                  fixes.map((fix) => (
                    <span
                      key={`anchor-${fix.id}`}
                      ref={(el) => {
                        canvasTargetRefs.current[fix.id] = el;
                      }}
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        left: `${
                          fix.hasReliableTarget && fix.targetBoxPercent
                            ? fix.targetBoxPercent.leftPercent + fix.targetBoxPercent.widthPercent / 2
                            : fix.pinPosition.xPercent
                        }%`,
                        top: `${
                          fix.hasReliableTarget && fix.targetBoxPercent
                            ? fix.targetBoxPercent.topPercent + fix.targetBoxPercent.heightPercent / 2
                            : fix.pinPosition.yPercent
                        }%`,
                        width: "1px",
                        height: "1px",
                        pointerEvents: "none",
                        visibility: "hidden",
                      }}
                    />
                  ))}

                  {/* COGNITIVE ATTENTION HEATMAP OVERLAY */}
                  {canvasMode === "heatmap" && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        pointerEvents: "none",
                        zIndex: 18,
                        background:
                          "radial-gradient(circle at 48% 54%, rgba(239, 68, 68, 0.36) 0%, rgba(245, 158, 11, 0.22) 28%, rgba(16, 185, 129, 0.1) 58%, transparent 75%)",
                      }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          top: "16px",
                          left: "16px",
                          background: "rgba(255, 255, 255, 0.95)",
                          border: "1px solid #e6e3da",
                          borderRadius: "10px",
                          padding: "10px 14px",
                          boxShadow: "0 6px 18px rgba(17, 22, 34, 0.1)",
                        }}
                      >
                        <p style={{ margin: "0 0 4px 0", fontSize: "13px", fontWeight: 600, color: "#111622" }}>
                          Cognitive Attention Saliency Flow
                        </p>
                        <p style={{ margin: 0, fontSize: "12px", color: "#657082" }}>
                          Focal density concentrated on Primary Conversion Action ({attentionResult.summary.overallClarityScore}/100 saliency).
                        </p>
                      </div>
                    </div>
                  )}

                  {/* TARGET BOUNDING BOXES & DIAGNOSTIC LEADER PINS (Hidden when Show Annotations is OFF) */}
                  {showAnnotations &&
                    canvasMode !== "heatmap" &&
                    fixes.map((fix) => {
                      const isActive = activeIssueId === fix.id;
                      const isHovered = hoveredIssueId === fix.id;
                      const isQuiet = activeIssueId !== null && !isActive && !isHovered;
                      const isAppliedClean = fix.applied && fix.applyStatus !== "failed";
                      const palette =
                        TARGET_HIGHLIGHT_COLORS[isAppliedClean ? "resolved" : fix.severity] ??
                        TARGET_HIGHLIGHT_COLORS.medium;
                      const markerColor = isAppliedClean ? "#10b981" : palette.stroke;

                      if (fix.hasReliableTarget && fix.targetBoxPercent) {
                        const box = fix.targetBoxPercent;
                        const anchorX = box.leftPercent + box.widthPercent * 0.5;
                        const anchorY = box.topPercent + box.heightPercent * 0.5;
                        return (
                          <React.Fragment key={fix.id}>
                            <div
                              data-testid={`issue-target-${fix.number}`}
                              data-active={String(isActive)}
                              data-hovered={String(isHovered)}
                              onClick={() => handleSelectIssueFromPin(fix.id)}
                              onMouseEnter={() => handleHoverIssueStart(fix.id)}
                              onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                              title={`#${fix.number}: ${fix.title}`}
                              style={{
                                position: "absolute",
                                left: `${box.leftPercent}%`,
                                top: `${box.topPercent}%`,
                                width: `${box.widthPercent}%`,
                                height: `${box.heightPercent}%`,
                                borderRadius: "6px",
                                border: `${isActive || isHovered ? 2 : 1}px solid ${markerColor}`,
                                background: isActive || isHovered ? palette.activeTint : "transparent",
                                boxShadow: isActive || isHovered ? palette.glow : "none",
                                opacity: isQuiet ? 0.6 : 1,
                                zIndex: isActive ? 30 : isHovered ? 27 : 22,
                                cursor: "pointer",
                                transition: "border-color 0.16s ease, background-color 0.16s ease, opacity 0.16s ease",
                              }}
                            />
                            <DiagnosticAnnotationPin
                              anchorXPercent={anchorX}
                              anchorYPercent={anchorY}
                              label={isAppliedClean ? "✓" : String(fix.number)}
                              ariaLabel={`Issue #${fix.number}: ${fix.title}`}
                              title={`#${fix.number}: ${fix.title}`}
                              color={markerColor}
                              isActive={isActive}
                              isHovered={isHovered}
                              isQuiet={isQuiet}
                              testId={`issue-pin-${fix.number}`}
                              buttonRef={(el) => {
                                canvasTargetRefs.current[fix.id] = el;
                              }}
                              onClick={() => handleSelectIssueFromPin(fix.id)}
                              onMouseEnter={() => handleHoverIssueStart(fix.id)}
                              onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                            />
                          </React.Fragment>
                        );
                      }

                      return (
                        <DiagnosticAnnotationPin
                          key={fix.id}
                          anchorXPercent={fix.pinPosition.xPercent}
                          anchorYPercent={fix.pinPosition.yPercent}
                          label={isAppliedClean ? "✓" : String(fix.number)}
                          ariaLabel={`Issue #${fix.number}: ${fix.title}`}
                          title={`#${fix.number}: ${fix.title}`}
                          color={markerColor}
                          isActive={isActive}
                          isHovered={isHovered}
                          isQuiet={isQuiet}
                          testId={`issue-pin-${fix.number}`}
                          buttonRef={(el) => {
                            canvasTargetRefs.current[fix.id] = el;
                          }}
                          onClick={() => handleSelectIssueFromPin(fix.id)}
                          onMouseEnter={() => handleHoverIssueStart(fix.id)}
                          onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                        />
                      );
                    })}
              </div>
            ) : (
              /* VECTOR DOCUMENT CANVAS */
              <div
                data-testid="canvas-design-stage"
                style={{
                  background: displayDoc.backgroundColor || "#ffffff",
                  borderRadius: "14px",
                  padding: "28px",
                  minHeight: "440px",
                  width: stageWidthCss,
                  margin: zoomPercent <= 100 ? "0 auto" : "0",
                  display: "flex",
                  flexDirection: "column",
                  gap: "18px",
                  boxSizing: "border-box",
                }}
              >
                {displayDoc.elements.map((el) => {
                  const isSelected = selectedElementId === el.id;
                  const matchingFixes = fixes.filter((f) => f.targetElementId === el.id);
                  const activeMatchingFix = matchingFixes.find((f) => f.id === activeIssueId);
                  const hoveredMatchingFix = matchingFixes.find((f) => f.id === hoveredIssueId);
                  const primaryFix = activeMatchingFix ?? hoveredMatchingFix ?? matchingFixes[0];
                  const hasHighlight = Boolean(showAnnotations && primaryFix);
                  const palette = primaryFix
                    ? TARGET_HIGHLIGHT_COLORS[primaryFix.applied ? "resolved" : primaryFix.severity] ??
                      TARGET_HIGHLIGHT_COLORS.medium
                    : null;
                  const isEmphasized = Boolean(activeMatchingFix || hoveredMatchingFix);

                  const elementNode =
                    el.type === "text" ? (
                      <div
                        onClick={() => {
                          setSelectedElementId(el.id);
                          if (primaryFix) {
                            handleSelectIssueFromPin(primaryFix.id);
                          }
                        }}
                        style={{
                          fontSize: `${el.fontSize ?? 16}px`,
                          fontWeight: el.fontWeight ?? 600,
                          color: el.color ?? "#ffffff",
                          textAlign: el.alignment ?? "left",
                          cursor: "pointer",
                          outline: !hasHighlight && isSelected ? "2px dashed #111622" : "none",
                          outlineOffset: "4px",
                          padding: "4px",
                        }}
                      >
                        {el.text}
                      </div>
                    ) : el.type === "button" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedElementId(el.id);
                          if (primaryFix) {
                            handleSelectIssueFromPin(primaryFix.id);
                          }
                        }}
                        style={{
                          alignSelf: "flex-start",
                          minHeight: `${el.height ?? 46}px`,
                          padding: `${el.padding ?? 12}px 24px`,
                          borderRadius: `${el.borderRadius ?? 10}px`,
                          background: el.backgroundColor ?? "#111622",
                          color: el.color ?? "#ffffff",
                          fontSize: `${el.fontSize ?? 16}px`,
                          fontWeight: el.fontWeight ?? 600,
                          border: !hasHighlight && isSelected ? "2px solid #111622" : "none",
                          cursor: "pointer",
                          boxShadow: "0 4px 16px rgba(17, 22, 34, 0.14)",
                        }}
                      >
                        {el.text}
                      </button>
                    ) : (
                      <div
                        onClick={() => {
                          setSelectedElementId(el.id);
                          if (primaryFix) {
                            handleSelectIssueFromPin(primaryFix.id);
                          }
                        }}
                        style={{
                          background: el.backgroundColor ?? "#f7f5ed",
                          borderRadius: `${el.borderRadius ?? 12}px`,
                          padding: `${el.padding ?? 20}px`,
                          outline: !hasHighlight && isSelected ? "2px dashed #111622" : "none",
                        }}
                      >
                        Container Element
                      </div>
                    );

                  return (
                    <div
                      key={el.id}
                      ref={(node) => {
                        for (const mf of matchingFixes) {
                          canvasTargetRefs.current[mf.id] = node;
                        }
                      }}
                      data-testid={primaryFix ? `issue-target-${primaryFix.number}` : undefined}
                      data-active={primaryFix ? String(Boolean(activeMatchingFix)) : undefined}
                      onMouseEnter={() => {
                        if (primaryFix) handleHoverIssueStart(primaryFix.id);
                      }}
                      onMouseLeave={() => {
                        if (primaryFix) handleHoverIssueEnd(primaryFix.id);
                      }}
                      style={{
                        position: "relative",
                        borderRadius: "10px",
                        padding: hasHighlight ? "6px" : "0px",
                        border:
                          hasHighlight && palette
                            ? `${isEmphasized ? 2 : 1.5}px solid ${palette.stroke}`
                            : "none",
                        background:
                          hasHighlight && palette
                            ? isEmphasized
                              ? palette.activeTint
                              : palette.tint
                            : "transparent",
                        boxShadow:
                          hasHighlight && isEmphasized && palette ? palette.glow : "none",
                        transition: "all 0.16s ease",
                      }}
                    >
                      {elementNode}

                      {showAnnotations && matchingFixes.length > 0 && (
                        <div
                          style={{
                            position: "absolute",
                            top: "-11px",
                            right: "-4px",
                            display: "inline-flex",
                            gap: "4px",
                            zIndex: isEmphasized ? 30 : 20,
                          }}
                        >
                          {matchingFixes.map((mf) => {
                            const mfActive = activeIssueId === mf.id;
                            const mfHovered = hoveredIssueId === mf.id;
                            const mfPalette =
                              TARGET_HIGHLIGHT_COLORS[mf.applied ? "resolved" : mf.severity] ??
                              TARGET_HIGHLIGHT_COLORS.medium;

                            return (
                              <button
                                key={`vec-pin-${mf.id}`}
                                type="button"
                                data-testid={`issue-pin-${mf.number}`}
                                data-active={String(mfActive)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectIssueFromPin(mf.id);
                                }}
                                onMouseEnter={() => handleHoverIssueStart(mf.id)}
                                onMouseLeave={() => handleHoverIssueEnd(mf.id)}
                                aria-label={`Issue #${mf.number}: ${mf.title}`}
                                title={`#${mf.number}: ${mf.title}`}
                                style={{
                                  minWidth: "28px",
                                  height: "24px",
                                  padding: "0 8px",
                                  borderRadius: "999px",
                                  border: "2px solid #ffffff",
                                  background: mfActive ? "#111622" : mfPalette.stroke,
                                  color: "#ffffff",
                                  fontSize: "11px",
                                  fontWeight: 700,
                                  cursor: "pointer",
                                  boxShadow: mfActive
                                    ? "0 6px 16px rgba(17, 22, 34, 0.28)"
                                    : "0 3px 10px rgba(17, 22, 34, 0.16)",
                                  transform: mfActive
                                    ? "scale(1.08)"
                                    : mfHovered
                                    ? "scale(1.04)"
                                    : "scale(1)",
                                  transition: "all 0.16s ease",
                                }}
                              >
                                {mf.applied ? `✓ #${mf.number}` : `#${mf.number}`}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Non-overlapping Bottom Canvas Status Bar */}
          {isLiveRedesignSupported && canvasMode === "fixed" && appliedCount > 0 && (
            <div
              data-testid="canvas-status-bar"
              style={{
                marginTop: "14px",
                background: "#f7f5ed",
                border: "1px solid #d5d1c5",
                borderRadius: "12px",
                padding: "12px 16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ color: "#166534", display: "inline-flex" }}>
                  <CheckIcon size={16} />
                </span>
                <div>
                  <span style={{ fontSize: "14px", fontWeight: 500, color: "#111622" }}>
                    {validationReport
                      ? `${resolvedCount} of ${fixes.length} issues verified resolved (rev #${activeCanonicalDesign.revision})`
                      : `${appliedCount} change${appliedCount === 1 ? "" : "s"} staged in Updated Design (rev #${updatedDesign.revision})`}
                  </span>
                  <span style={{ fontSize: "13px", color: "#657082", display: "block" }}>
                    {validationReport
                      ? `Validated UX Score: ${currentScore}/100 (+${currentScore - baselineScore} pts)`
                      : `UX Score: ${baselineScore}/100 · Approve & Validate to verify issue resolution`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWorkflowStep("review");
                  setCanvasMode("compare");
                }}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  background: "#111622",
                  border: "none",
                  color: "#ffffff",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Review Before &amp; After →
              </button>
            </div>
          )}
        </section>

        {/* RIGHT PANE: INSPECTOR & REMEDIATION ENGINE */}
        <section
          aria-label="Inspector & Remediation Engine"
          style={{
            minWidth: 0,
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "18px",
            padding: "20px",
            boxShadow: "0 12px 32px -8px rgba(17, 22, 34, 0.06)",
            display: "flex",
            flexDirection: "column",
            gap: "20px",
          }}
        >
          {/* Step 04 · Validate Approved Design Panel */}
          {workflowStep === "validate" && (
            <div
              data-testid="validate-panel"
              style={{
                borderRadius: "14px",
                background: "#fcfbf7",
                border: "1px solid #d5d1c5",
                padding: "16px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                <div>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#111622", textTransform: "uppercase", letterSpacing: "0.06em", fontFamily: "var(--gc-font-mono, monospace)" }}>
                    Step 04 · Validate Approved Design
                  </span>
                  <h3 style={{ margin: "2px 0 0 0", fontSize: "16px", fontWeight: 700, color: "#111622" }}>
                    Inspect Approved Snapshot
                  </h3>
                </div>
                <span
                  data-testid="validate-snapshot-id"
                  style={{
                    fontSize: "11px",
                    fontFamily: "var(--gc-font-mono, monospace)",
                    padding: "3px 8px",
                    borderRadius: "6px",
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    color: "#3c4453",
                  }}
                >
                  {approvedDesign ? `${approvedDesign.id} (rev #${approvedDesign.revision})` : "Not approved yet"}
                </span>
              </div>

              {!isLiveRedesignSupported ? (
                <div style={{ fontSize: "13px", color: "#9a3412", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "8px", padding: "10px 12px" }}>
                  Editable reconstruction is not available for this input yet. Validation keeps UX Score at {baselineScore}/100 with 0 issues resolved.
                </div>
              ) : !approvedDesign ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "13px", color: "#657082" }}>
                    Approve the Before / After comparison in Step 03 before validating.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setWorkflowStep("review");
                      setCanvasMode("compare");
                    }}
                    style={{
                      padding: "7px 14px",
                      borderRadius: "8px",
                      background: "#111622",
                      border: "none",
                      color: "#ffffff",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Go to 03 Review →
                  </button>
                </div>
              ) : !validationReport ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                  <div style={{ fontSize: "13px", color: "#3c4453" }}>
                    Approved design matches Review snapshot (rev #{approvedDesign.revision}). Current score stays at <strong>{baselineScore}/100</strong> until validated.
                  </div>
                  <button
                    type="button"
                    data-testid="run-validation-btn"
                    onClick={handleRunValidation}
                    style={{
                      padding: "8px 16px",
                      borderRadius: "8px",
                      background: "#111622",
                      border: "none",
                      color: "#ffffff",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Validate Approved Design →
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div
                    data-testid="validation-results-summary"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: "8px",
                    }}
                  >
                    <div style={{ background: "#ffffff", border: "1px solid #e6e3da", borderRadius: "8px", padding: "8px 10px" }}>
                      <span style={{ fontSize: "11px", color: "#657082", display: "block" }}>Verified Score</span>
                      <strong style={{ fontSize: "16px", color: "#166534" }}>{validationReport.validatedScore}/100</strong>
                    </div>
                    <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", padding: "8px 10px" }}>
                      <span style={{ fontSize: "11px", color: "#166534", display: "block" }}>Resolved</span>
                      <strong style={{ fontSize: "16px", color: "#166534" }}>{validationReport.resolvedIssueIds.length}</strong>
                    </div>
                    <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "8px", padding: "8px 10px" }}>
                      <span style={{ fontSize: "11px", color: "#9a3412", display: "block" }}>Unresolved</span>
                      <strong style={{ fontSize: "16px", color: "#9a3412" }}>{validationReport.unresolvedIssueIds.length}</strong>
                    </div>
                  </div>
                  <div
                    data-testid="dual-axis-breakdown"
                    style={{
                      background: "#ffffff",
                      border: "1px solid #e6e3da",
                      borderRadius: "10px",
                      padding: "10px 12px",
                      fontSize: "12px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "8px", fontWeight: 700, color: "#111622" }}>
                      <span>UI Visual Craft: {currentDualAxis.uiScore}/100</span>
                      <span>UX Usability: {currentDualAxis.uxScore}/100</span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", color: "#4f4e48" }}>
                      <div>
                        {(Object.keys(uiSubcategoryLabels) as UiSubcategory[]).map((key) => (
                          <div key={key} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
                            <span>{uiSubcategoryLabels[key]}</span>
                            <strong style={{ color: "#111622" }}>{currentDualAxis.uiSubcategories[key]}</strong>
                          </div>
                        ))}
                      </div>
                      <div>
                        {(Object.keys(uxSubcategoryLabels) as UxSubcategory[]).map((key) => (
                          <div key={key} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
                            <span>{uxSubcategoryLabels[key]}</span>
                            <strong style={{ color: "#111622" }}>{currentDualAxis.uxSubcategories[key]}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      disabled={isFigmaLoading}
                      onClick={() => void handleInitiateFigmaSync()}
                      style={{
                        padding: "7px 14px",
                        borderRadius: "8px",
                        background: "#ffffff",
                        border: "1px solid #d5d1c5",
                        color: "#111622",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: isFigmaLoading ? "wait" : "pointer",
                      }}
                    >
                      {isFigmaLoading ? "Connecting to Figma..." : "Continue to Figma →"}
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenExportModal}
                      style={{
                        padding: "7px 14px",
                        borderRadius: "8px",
                        background: "#111622",
                        border: "none",
                        color: "#ffffff",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Export Approved Design →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {/* Inspector Tabs: Path A vs Path B vs Code */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "1px solid #e6e3da",
              paddingBottom: "14px",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setInspectorTab("ai-fixes")}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  border: inspectorTab === "ai-fixes" ? "1px solid #111622" : "1px solid transparent",
                  background: inspectorTab === "ai-fixes" ? "#111622" : "#f7f5ed",
                  color: inspectorTab === "ai-fixes" ? "#ffffff" : "#3c4453",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                AI Fixes ({fixes.filter((f) => !f.applied).length} open)
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("manual-editor")}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  border: inspectorTab === "manual-editor" ? "1px solid #111622" : "1px solid transparent",
                  background: inspectorTab === "manual-editor" ? "#111622" : "#f7f5ed",
                  color: inspectorTab === "manual-editor" ? "#ffffff" : "#3c4453",
                  fontSize: "13px",
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                Manual Editor
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("code")}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  border: inspectorTab === "code" ? "1px solid #111622" : "1px solid transparent",
                  background: inspectorTab === "code" ? "#111622" : "#f7f5ed",
                  color: inspectorTab === "code" ? "#ffffff" : "#3c4453",
                  fontSize: "13px",
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                Updated TSX
              </button>
            </div>

            {inspectorTab === "ai-fixes" && fixes.some((f) => !f.applied) && (
              <button
                type="button"
                onClick={handleApplyAllFixes}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  border: "1px solid #b9ec61",
                  background: "#ccf381",
                  color: "#111622",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Apply All AI Fixes
              </button>
            )}
          </div>

          {/* TAB 1: PATH A — AI FIXES LIST */}
          {inspectorTab === "ai-fixes" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "14px", maxHeight: "640px", overflowY: "auto", paddingRight: "4px" }}>
              {fixApplicationFeedback && (
                <div
                  data-testid="fix-engine-feedback"
                  style={{
                    borderRadius: "10px",
                    padding: "10px 12px",
                    fontSize: "12.5px",
                    lineHeight: 1.45,
                    fontWeight: 600,
                    background:
                      fixApplicationFeedback.tone === "error"
                        ? "#fef2f2"
                        : fixApplicationFeedback.tone === "warning"
                        ? "#fffbeb"
                        : "#f0fdf4",
                    color:
                      fixApplicationFeedback.tone === "error"
                        ? "#b91c1c"
                        : fixApplicationFeedback.tone === "warning"
                        ? "#92400e"
                        : "#166534",
                    border:
                      fixApplicationFeedback.tone === "error"
                        ? "1px solid #fecaca"
                        : fixApplicationFeedback.tone === "warning"
                        ? "1px solid #fde68a"
                        : "1px solid #bbf7d0",
                  }}
                >
                  {fixApplicationFeedback.message}
                </div>
              )}

              {fixes.map((fix) => {
                const isActive = activeIssueId === fix.id;
                const isHovered = hoveredIssueId === fix.id;
                const isQuiet = activeIssueId !== null && !isActive && !isHovered;
                const severity = SEVERITY_STYLES[fix.severity] ?? SEVERITY_STYLES.medium;
                const targetColors =
                  TARGET_HIGHLIGHT_COLORS[fix.applied ? "resolved" : fix.severity] ??
                  TARGET_HIGHLIGHT_COLORS.medium;

                return (
                  <div
                    key={fix.id}
                    ref={(node) => {
                      issueCardRefs.current[fix.id] = node;
                    }}
                    data-testid={`issue-card-${fix.number}`}
                    data-active={String(isActive)}
                    data-hovered={String(isHovered)}
                    onClick={() => handleSelectIssueFromCard(fix.id)}
                    onMouseEnter={() => handleHoverIssueStart(fix.id)}
                    onMouseLeave={() => handleHoverIssueEnd(fix.id)}
                    style={{
                      borderRadius: "14px",
                      background: isActive ? "#f4f1e6" : isHovered ? "#f7f5ed" : "#fcfbf7",
                      border: isActive
                        ? "2px solid #111622"
                        : isHovered
                        ? "1.5px solid #475569"
                        : "1px solid #e6e3da",
                      boxShadow: isActive
                        ? "0 8px 22px rgba(17, 22, 34, 0.09)"
                        : isHovered
                        ? "0 4px 12px rgba(17, 22, 34, 0.05)"
                        : "none",
                      opacity: isQuiet ? 0.86 : 1,
                      padding: "16px",
                      cursor: "pointer",
                      transition: "all 0.16s ease",
                    }}
                  >
                    {/* Card Top: Number + Title + Badges */}
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", marginBottom: "10px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span
                          style={{
                            width: "26px",
                            height: "26px",
                            borderRadius: "50%",
                            background: isActive ? "#111622" : targetColors.stroke,
                            color: "#ffffff",
                            fontSize: "12px",
                            fontWeight: 700,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                            boxShadow: isActive ? targetColors.glow : "none",
                          }}
                        >
                          {fix.applied ? "✓" : fix.number}
                        </span>
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginBottom: "2px" }}>
                            <span
                              style={{
                                fontSize: "10.5px",
                                fontWeight: 700,
                                padding: "2px 6px",
                                borderRadius: "5px",
                                background: fix.axis === "UI" ? "#f4f1e6" : "#edf5ef",
                                border: fix.axis === "UI" ? "1px solid #dfd9c7" : "1px solid #c5decb",
                                color: fix.axis === "UI" ? "#4f4e48" : "#166534",
                              }}
                            >
                              [{fix.axis ?? "UX"}]
                            </span>
                            <span style={{ fontSize: "11.5px", fontWeight: 600, color: "#4f4e48" }}>
                              {fix.principle ?? fix.categoryLabel}
                            </span>
                          </div>
                          <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "#111622" }}>
                            {fix.title}
                          </h3>
                          <span style={{ fontSize: "12px", color: "#657082" }}>
                            {fix.categoryLabel} · Issue #{fix.number}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            padding: "3px 8px",
                            borderRadius: "6px",
                            background: severity.bg,
                            color: severity.color,
                            border: `1px solid ${severity.border}`,
                          }}
                        >
                          {severity.label}
                        </span>
                        <span
                          data-testid={`issue-status-${fix.number}`}
                          style={{
                            fontSize: "11px",
                            fontWeight: 700,
                            padding: "3px 8px",
                            borderRadius: "6px",
                            background:
                              fix.status === "validated"
                                ? "#f0fdf4"
                                : fix.status === "fixed"
                                ? "#eef2ff"
                                : fix.applyStatus === "failed"
                                ? "#fef2f2"
                                : "#fff7ed",
                            color:
                              fix.status === "validated"
                                ? "#166534"
                                : fix.status === "fixed"
                                ? "#3730a3"
                                : fix.applyStatus === "failed"
                                ? "#b91c1c"
                                : "#c2410c",
                            border:
                              fix.status === "validated"
                                ? "1px solid #bbf7d0"
                                : fix.status === "fixed"
                                ? "1px solid #c7d2fe"
                                : fix.applyStatus === "failed"
                                ? "1px solid #fecaca"
                                : "1px solid #fed7aa",
                          }}
                        >
                          {fix.status === "validated"
                            ? "Resolved"
                            : fix.status === "fixed"
                            ? "Applied ✓"
                            : fix.applyStatus === "failed"
                            ? "Not Applied"
                            : validationReport
                            ? "Unresolved"
                            : "Detected"}
                        </span>
                      </div>
                    </div>

                    {/* Evidence & Location Context */}
                    {(fix.affectedElementName || fix.measuredValue || fix.locationLabel || fix.evidenceSummary) && (
                      <div
                        data-testid={`issue-location-${fix.number}`}
                        style={{
                          marginBottom: "10px",
                          padding: "8px 10px",
                          borderRadius: "8px",
                          background: "#ffffff",
                          border: "1px solid #e6e3da",
                          fontSize: "12px",
                          color: "#475569",
                          display: "flex",
                          flexDirection: "column",
                          gap: "3px",
                        }}
                      >
                        {(fix.affectedElementName || fix.locationLabel) && (
                          <div>
                            <strong style={{ color: "#111622" }}>Affected: </strong>
                            <span>{fix.affectedElementName ?? fix.locationLabel}</span>
                          </div>
                        )}
                        {fix.measuredValue && (
                          <div>
                            <strong style={{ color: "#111622" }}>Measured: </strong>
                            <span>{fix.measuredValue}</span>
                          </div>
                        )}
                        {fix.evidenceSummary && (
                          <div>
                            <strong style={{ color: "#111622" }}>Evidence: </strong>
                            <span>{fix.evidenceSummary}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Problem Description */}
                    <div style={{ marginBottom: "8px" }}>
                      <span style={{ fontSize: "11px", fontWeight: 700, color: "#b91c1c", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        Problem:
                      </span>
                      <p style={{ margin: "2px 0 0 0", fontSize: "13px", color: "#3c4453", lineHeight: 1.5 }}>
                        {fix.whatIsWrong}
                      </p>
                    </div>

                    {/* Why It Matters */}
                    <div style={{ marginBottom: "8px" }}>
                      <span style={{ fontSize: "11px", fontWeight: 700, color: "#a16207", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                        Why it matters:
                      </span>
                      <p style={{ margin: "2px 0 0 0", fontSize: "13px", color: "#657082", lineHeight: 1.5 }}>
                        {fix.whyItHurtsConversion}
                      </p>
                    </div>

                    {/* Recommended Fix */}
                    {fix.recommendation && (
                      <div style={{ marginBottom: "10px" }}>
                        <span style={{ fontSize: "11px", fontWeight: 700, color: "#166534", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                          Recommended Fix:
                        </span>
                        <p style={{ margin: "2px 0 0 0", fontSize: "13px", color: "#111622", lineHeight: 1.5 }}>
                          {fix.recommendation}
                        </p>
                      </div>
                    )}

                    {/* Actual Design Changes (Before -> After from EditorDocument) */}
                    {fix.changes && fix.changes.length > 0 ? (
                      <div
                        data-testid={`issue-changes-${fix.number}`}
                        style={{
                          marginBottom: "10px",
                          padding: "9px 12px",
                          borderRadius: "8px",
                          background: "#ffffff",
                          border: "1px solid #e6e3da",
                          fontSize: "12px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "5px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                          <span style={{ fontWeight: 700, color: "#111622", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                            Actual Change (Before → After)
                          </span>
                          {fix.structuredChange && (
                            <code style={{ color: "#4338ca", fontSize: "11px", fontFamily: "var(--gc-font-mono, monospace)" }}>
                              {fix.structuredChange.propertyPath}
                            </code>
                          )}
                        </div>
                        {fix.changes.map((chg, chgIdx) => (
                          <div
                            key={`${fix.id}-chg-${chgIdx}`}
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "baseline",
                              justifyContent: "space-between",
                              gap: "6px",
                              color: "#3c4453",
                            }}
                          >
                            <span style={{ fontWeight: 600, color: "#475569" }}>{chg.label}:</span>
                            <span>
                              <span style={{ color: "#b91c1c" }}>{chg.from}</span>
                              {" → "}
                              <span style={{ color: "#166534", fontWeight: 700 }}>{chg.to}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      fix.structuredChange && (
                        <div
                          style={{
                            marginBottom: "10px",
                            padding: "8px 12px",
                            borderRadius: "8px",
                            background: "#ffffff",
                            border: "1px solid #e6e3da",
                            fontSize: "12px",
                          }}
                        >
                          <span style={{ color: "#657082" }}>Figma Property: </span>
                          <code style={{ color: "#4338ca", fontFamily: "var(--gc-font-mono, monospace)" }}>{fix.structuredChange.propertyPath}</code>
                          <div style={{ marginTop: "3px", color: "#3c4453" }}>
                            <span style={{ color: "#b91c1c" }}>{fix.structuredChange.originalValue}</span>
                            {" → "}
                            <span style={{ color: "#166534", fontWeight: 600 }}>{fix.structuredChange.updatedValue}</span>
                          </div>
                        </div>
                      )
                    )}

                    {/* Expected Impact Badges (Qualitative Only) */}
                    {fix.expectedImpact && fix.expectedImpact.length > 0 && (
                      <div
                        data-testid={`issue-impact-${fix.number}`}
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: "6px",
                          marginBottom: "12px",
                        }}
                      >
                        <span style={{ fontSize: "11px", fontWeight: 700, color: "#657082", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                          Expected impact:
                        </span>
                        {fix.expectedImpact.map((tag) => (
                          <span
                            key={tag}
                            style={{
                              fontSize: "11px",
                              fontWeight: 600,
                              padding: "2px 8px",
                              borderRadius: "999px",
                              background: "#f3f6f0",
                              color: "#166534",
                              border: "1px solid #d7e6cf",
                            }}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Failure or Conflict Notice */}
                    {(fix.applyError || (fix.conflicts && fix.conflicts.length > 0)) && (
                      <div
                        data-testid={`issue-error-${fix.number}`}
                        style={{
                          marginBottom: "10px",
                          padding: "8px 10px",
                          borderRadius: "8px",
                          fontSize: "12px",
                          lineHeight: 1.4,
                          background: fix.applyError ? "#fef2f2" : "#fffbeb",
                          color: fix.applyError ? "#b91c1c" : "#92400e",
                          border: fix.applyError ? "1px solid #fecaca" : "1px solid #fde68a",
                        }}
                      >
                        {fix.applyError ?? fix.conflicts?.[0]?.resolution}
                      </div>
                    )}

                    {/* Action Button */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: "13px", color: "#166534", fontWeight: 600 }}>
                        +{fix.scoreBoost} pts potential
                      </span>

                      {!fix.applied ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleApplyFix(fix.id);
                          }}
                          style={{
                            padding: "8px 16px",
                            borderRadius: "8px",
                            background: "#111622",
                            border: "none",
                            color: "#ffffff",
                            fontSize: "13px",
                            fontWeight: 600,
                            cursor: "pointer",
                            boxShadow: "0 2px 8px rgba(17, 22, 34, 0.14)",
                          }}
                        >
                          Apply AI Fix
                        </button>
                      ) : (
                        <span
                          style={{
                            fontSize: "13px",
                            fontWeight: 600,
                            color: fix.status === "validated" ? "#166534" : "#3730a3",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          <span>✓</span>
                          <span>{fix.status === "validated" ? "Validated Resolved" : "Applied"}</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 2: PATH B — MANUAL EDITOR */}
          {inspectorTab === "manual-editor" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#3c4453", marginBottom: "6px" }}>
                  Selected Canvas Element
                </label>
                <select
                  value={selectedElementId}
                  onChange={(e) => setSelectedElementId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "#fcfbf7",
                    border: "1px solid #d5d1c5",
                    color: "#111622",
                    fontSize: "14px",
                  }}
                >
                  {workingDoc.elements.map((el) => (
                    <option key={el.id} value={el.id}>
                      {el.type.toUpperCase()}: {el.text ? el.text.slice(0, 30) : el.id}
                    </option>
                  ))}
                </select>
              </div>

              {selectedElement && (
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  {selectedElement.text !== undefined && (
                    <div>
                      <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#3c4453", marginBottom: "6px" }}>
                        Text Content
                      </label>
                      <input
                        type="text"
                        value={selectedElement.text}
                        onChange={(e) => handleManualElementChange({ text: e.target.value })}
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          borderRadius: "8px",
                          background: "#fcfbf7",
                          border: "1px solid #d5d1c5",
                          color: "#111622",
                          fontSize: "14px",
                        }}
                      />
                    </div>
                  )}

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    {selectedElement.fontSize !== undefined && (
                      <div>
                        <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#3c4453", marginBottom: "6px" }}>
                          Font Size (px)
                        </label>
                        <input
                          type="number"
                          value={selectedElement.fontSize}
                          onChange={(e) => handleManualElementChange({ fontSize: Number(e.target.value) })}
                          style={{
                            width: "100%",
                            padding: "10px 12px",
                            borderRadius: "8px",
                            background: "#fcfbf7",
                            border: "1px solid #d5d1c5",
                            color: "#111622",
                            fontSize: "14px",
                          }}
                        />
                      </div>
                    )}

                    {selectedElement.height !== undefined && (
                      <div>
                        <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#3c4453", marginBottom: "6px" }}>
                          Height / Target (px)
                        </label>
                        <input
                          type="number"
                          value={selectedElement.height}
                          onChange={(e) => handleManualElementChange({ height: Number(e.target.value) })}
                          style={{
                            width: "100%",
                            padding: "10px 12px",
                            borderRadius: "8px",
                            background: "#fcfbf7",
                            border: "1px solid #d5d1c5",
                            color: "#111622",
                            fontSize: "14px",
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#3c4453", marginBottom: "6px" }}>
                        Text Color Hex
                      </label>
                      <input
                        type="text"
                        value={selectedElement.color ?? "#111622"}
                        onChange={(e) => handleManualElementChange({ color: e.target.value })}
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          borderRadius: "8px",
                          background: "#fcfbf7",
                          border: "1px solid #d5d1c5",
                          color: "#111622",
                          fontSize: "14px",
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#3c4453", marginBottom: "6px" }}>
                        Background Fill Hex
                      </label>
                      <input
                        type="text"
                        value={selectedElement.backgroundColor ?? "#111622"}
                        onChange={(e) => handleManualElementChange({ backgroundColor: e.target.value })}
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          borderRadius: "8px",
                          background: "#fcfbf7",
                          border: "1px solid #d5d1c5",
                          color: "#111622",
                          fontSize: "14px",
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      padding: "12px",
                      borderRadius: "8px",
                      background: "#f7f5ed",
                      border: "1px solid #e6e3da",
                      color: "#166534",
                      fontSize: "13px",
                      fontWeight: 500,
                    }}
                  >
                    ✓ Manual adjustments instantly update the shared design state, TSX code, and Figma mutation manifest.
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: UPDATED TSX CODE */}
          {inspectorTab === "code" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "13px", color: "#657082", fontWeight: 600 }}>
                  Generated React 19 + Tailwind CSS Component
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  style={{
                    padding: "6px 14px",
                    borderRadius: "8px",
                    background: copiedCode ? "#166534" : "#111622",
                    border: "none",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {copiedCode ? "✓ Copied to Clipboard" : "Copy Code"}
                </button>
              </div>

              <pre
                style={{
                  margin: 0,
                  padding: "16px",
                  borderRadius: "12px",
                  background: "#111622",
                  border: "1px solid #1e293b",
                  color: "#e2e8f0",
                  fontSize: "13px",
                  fontFamily: "var(--gc-font-mono, monospace)",
                  lineHeight: 1.55,
                  overflowX: "auto",
                  maxHeight: "460px",
                }}
              >
                <code>{generatedCode}</code>
              </pre>
            </div>
          )}
        </section>
      </main>

      {/* 3. REVIEW CHANGES MODAL (Step 03) */}
      {showReviewModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(17, 22, 34, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 120,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              border: "1px solid #e6e3da",
              borderRadius: "18px",
              padding: "28px",
              maxWidth: "720px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 25px 60px rgba(17, 22, 34, 0.2)",
              color: "#111622",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "20px" }}>
              <div>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#166534", textTransform: "uppercase", letterSpacing: "0.08em", fontFamily: "var(--gc-font-mono, monospace)" }}>
                  Step 03 · Review &amp; Approval
                </span>
                <h2 style={{ margin: "4px 0 0 0", fontSize: "24px", fontWeight: 700, letterSpacing: "-0.02em", color: "#111622" }}>
                  Review Design Improvements
                </h2>
                <p style={{ margin: "4px 0 0 0", fontSize: "14px", color: "#657082" }}>
                  Confirm the resolved issues and score progression before carrying changes into Figma.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close review dialog"
                onClick={() => setShowReviewModal(false)}
                style={{
                  background: "#f7f5ed",
                  border: "1px solid #e6e3da",
                  borderRadius: "8px",
                  width: "32px",
                  height: "32px",
                  color: "#111622",
                  fontSize: "16px",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            {/* Score Lift Summary Banner */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "14px",
                marginBottom: "24px",
              }}
            >
              <div style={{ background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "12px", padding: "16px" }}>
                <span style={{ fontSize: "12px", color: "#657082", fontWeight: 600 }}>UX Score Lift</span>
                <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginTop: "4px" }}>
                  <span style={{ fontSize: "24px", fontWeight: 700, color: "#dc2626" }}>{baselineScore}</span>
                  <span style={{ color: "#657082" }}>→</span>
                  <span style={{ fontSize: "28px", fontWeight: 700, color: "#166534" }}>{currentScore}</span>
                  <span style={{ fontSize: "14px", fontWeight: 700, color: "#166534" }}>(+{currentScore - baselineScore})</span>
                </div>
              </div>

              <div style={{ background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "12px", padding: "16px" }}>
                <span style={{ fontSize: "12px", color: "#657082", fontWeight: 600 }}>Issues Remediated</span>
                <div style={{ display: "flex", alignItems: "baseline", gap: "6px", marginTop: "4px" }}>
                  <span style={{ fontSize: "28px", fontWeight: 700, color: "#111622" }}>{appliedCount}</span>
                  <span style={{ fontSize: "15px", color: "#657082" }}>of {fixes.length} resolved</span>
                </div>
              </div>

              <div
                style={{
                  background: validationSummary.wcagContrastPass ? "#f0fdf4" : "#fff7ed",
                  border: validationSummary.wcagContrastPass ? "1px solid #bbf7d0" : "1px solid #fed7aa",
                  borderRadius: "12px",
                  padding: "16px",
                }}
              >
                <span
                  style={{
                    fontSize: "12px",
                    color: validationSummary.wcagContrastPass ? "#166534" : "#9a3412",
                    fontWeight: 600,
                  }}
                >
                  Contrast Check
                </span>
                <div style={{ marginTop: "4px" }}>
                  <span
                    style={{
                      fontSize: "18px",
                      fontWeight: 700,
                      color: validationSummary.wcagContrastPass ? "#166534" : "#9a3412",
                    }}
                  >
                    {validationSummary.wcagContrastPass ? "WCAG AA Pass" : "Needs Contrast Fix"}
                  </span>
                  <span
                    style={{
                      fontSize: "12px",
                      color: validationSummary.wcagContrastPass ? "#15803d" : "#9a3412",
                      display: "block",
                    }}
                  >
                    {validationReport
                      ? `${validationReport.resolvedIssueIds.length} verified resolved`
                      : `${appliedCount} staged · validate to score`}
                  </span>
                </div>
              </div>
            </div>

            {/* Automated UX & Accessibility Verification */}
            <div style={{ marginBottom: "24px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 600, color: "#111622" }}>
                  Automated UX &amp; Accessibility Verification
                </h4>
                {approvedAt && (
                  <span style={{ fontSize: "12px", color: "#166534", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "2px 8px", borderRadius: "6px" }}>
                    Approved at {approvedAt}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {validationSummary.checks.map((check) => (
                  <div
                    key={check.name}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "8px",
                      background: check.status === "pass" ? "#f0fdf4" : "#fef2f2",
                      border: check.status === "pass" ? "1px solid #bbf7d0" : "1px solid #fecaca",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ color: check.status === "pass" ? "#166534" : "#dc2626", fontWeight: 700 }}>
                        {check.status === "pass" ? "✓" : "⚠"}
                      </span>
                      <span style={{ fontSize: "13px", fontWeight: 600, color: "#111622" }}>{check.name}</span>
                    </div>
                    <span style={{ fontSize: "12px", color: "#3c4453" }}>{check.detail}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* List of Applied Changes */}
            <div style={{ marginBottom: "24px" }}>
              <h4 style={{ margin: "0 0 10px 0", fontSize: "15px", fontWeight: 600, color: "#111622" }}>
                Structured Changes Made ({appliedCount})
              </h4>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {fixes
                  .filter((f) => f.applied)
                  .map((f) => (
                    <div
                      key={`review-item-${f.id}`}
                      style={{
                        padding: "12px 16px",
                        borderRadius: "10px",
                        background: "#fcfbf7",
                        border: "1px solid #e6e3da",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <span style={{ fontSize: "14px", fontWeight: 600, color: "#111622" }}>
                          {f.title}
                        </span>
                        <div style={{ fontSize: "12px", color: "#657082", marginTop: "2px" }}>
                          {f.structuredChange ? (
                            <>
                              <span style={{ color: "#b91c1c" }}>{f.structuredChange.originalValue}</span>
                              {" → "}
                              <span style={{ color: "#166534", fontWeight: 600 }}>{f.structuredChange.updatedValue}</span>
                            </>
                          ) : (
                            f.whatIsWrong
                          )}
                        </div>
                      </div>
                      <span style={{ fontSize: "12px", fontWeight: 700, color: "#166534", whiteSpace: "nowrap" }}>
                        +{f.scoreBoost} pts
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
              <button
                type="button"
                aria-label="Close review dialog"
                onClick={() => setShowReviewModal(false)}
                style={{
                  padding: "10px 18px",
                  borderRadius: "8px",
                  background: "#ffffff",
                  border: "1px solid #d5d1c5",
                  color: "#111622",
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Continue Editing
              </button>
              <button
                type="button"
                onClick={handleApproveChanges}
                style={{
                  padding: "10px 24px",
                  borderRadius: "8px",
                  background: "#111622",
                  border: "none",
                  color: "#ffffff",
                  fontSize: "14px",
                  fontWeight: 600,
                  cursor: "pointer",
                  boxShadow: "0 4px 12px rgba(17, 22, 34, 0.16)",
                }}
              >
                Approve Changes &amp; Continue →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. FIGMA BRIDGE MODAL (Step 05) */}
      <FigmaBridgeModal
        isOpen={showFigmaModal}
        onClose={() => setShowFigmaModal(false)}
        isLoading={isFigmaLoading}
        error={figmaError}
        data={figmaSyncData}
        onRetry={() => handleInitiateFigmaSync()}
      />

      {/* 5. PDF EXPORT & CERTIFICATE MODAL (Step 06) */}
      {showExportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(17, 22, 34, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 120,
            padding: "20px",
          }}
        >
          <div
            style={{
              maxWidth: "860px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              background: "#fcfbf7",
              border: "1px solid #e6e3da",
              borderRadius: "18px",
              padding: "24px",
              boxShadow: "0 24px 60px rgba(17, 22, 34, 0.2)",
              color: "#111622",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "16px" }}>
              <div>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "#166534", textTransform: "uppercase", letterSpacing: "0.08em", fontFamily: "var(--gc-font-mono, monospace)" }}>
                  Step 06 · Export &amp; Sync
                </span>
                <h2 id="export-modal-title" style={{ margin: "4px 0 0 0", fontSize: "22px", fontWeight: 700, letterSpacing: "-0.02em", color: "#111622" }}>
                  Export Certificate &amp; Production Code
                </h2>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab("code");
                    setShowExportModal(false);
                  }}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #d5d1c5",
                    color: "#111622",
                    padding: "7px 14px",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Inspect Updated TSX
                </button>
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    color: "#111622",
                    padding: "7px 12px",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  ✕ Close
                </button>
              </div>
            </div>
            <div
              data-testid="export-snapshot-summary"
              style={{
                marginBottom: "16px",
                padding: "10px 14px",
                borderRadius: "10px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "12px",
                color: "#3c4453",
              }}
            >
              <span>
                <strong>Canonical Design:</strong>{" "}
                <code style={{ fontFamily: "var(--gc-font-mono, monospace)" }}>
                  {activeCanonicalDesign.id}
                </code>{" "}
                (rev #{activeCanonicalDesign.revision})
              </span>
              <span style={{ fontWeight: 600, color: approvedDesign ? "#166534" : "#b45309" }}>
                {approvedDesign ? "✓ Approved Snapshot" : "Draft Preview (Not Yet Approved)"}
              </span>
            </div>

            <UxAuditExportPanel
              projectName={projectName}
              approvedDesign={approvedDesign}
              validationReport={validationReport}
              onGoToValidate={() => {
                setShowExportModal(false);
                if (!approvedDesign) {
                  setWorkflowStep("review");
                  setCanvasMode("compare");
                } else {
                  setWorkflowStep("validate");
                }
              }}
            />

            <AuditCertificateCard
              projectId={projectId}
              projectName={projectName}
              auditedUrl={auditedCertificateUrl}
              auditDate={validationReport?.validatedAt}
              isValidated={Boolean(validationReport)}
              resolvedCount={resolvedCount}
              totalIssuesCount={fixes.length}
              resolvedIssues={resolvedCertificateIssues}
              baselineScore={baselineScore}
              currentScore={currentScore}
              baselineDualAxis={computedBaselineDualAxis}
              currentDualAxis={currentDualAxis}
              auditIssues={auditIssues}
              serverCertificate={activeServerCertificate}
              isIssuingCertificate={isIssuingCertificate}
              certificateIssueError={certificateIssueError}
            />
          </div>
        </div>
      )}

      {showExperiencePrompt && !isDemoMode && (
        <aside
          className="beta-session-prompt"
          aria-label="Session experience check"
          data-testid="session-experience-prompt"
        >
          <div className="beta-session-prompt-top">
            <strong>How was your experience?</strong>
            <button
              type="button"
              className="beta-session-prompt-close"
              aria-label="Dismiss experience prompt"
              onClick={() => setShowExperiencePrompt(false)}
            >
              ✕
            </button>
          </div>
          <p>Quick Early Access check-in — optional &amp; saved locally.</p>
          <div className="beta-session-prompt-actions">
            <button
              type="button"
              className="button button-secondary"
              aria-label="Thumbs up"
              onClick={() => {
                setShowExperiencePrompt(false);
                setFeedbackModalPrefill({ type: "general", rating: 5 });
                setShowFeedbackModal(true);
              }}
            >
              <ThumbsUpIcon size={16} />
            </button>
            <button
              type="button"
              className="button button-secondary"
              aria-label="Thumbs down"
              onClick={() => {
                setShowExperiencePrompt(false);
                setFeedbackModalPrefill({ type: "ux-problem", rating: 2 });
                setShowFeedbackModal(true);
              }}
            >
              <ThumbsDownIcon size={16} />
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setShowExperiencePrompt(false);
                setFeedbackModalPrefill({});
                setShowFeedbackModal(true);
              }}
            >
              Give Feedback
            </button>
          </div>
        </aside>
      )}

      <BetaFeedbackModal
        isOpen={showFeedbackModal}
        onClose={() => setShowFeedbackModal(false)}
        initialType={feedbackModalPrefill.type}
        initialRating={feedbackModalPrefill.rating}
        route={`/projects/${projectId}`}
        workflowStep={workflowStep}
        projectId={isDemoMode ? undefined : projectId}
      />
    </div>
  );
}
