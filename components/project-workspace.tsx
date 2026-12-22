"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const FIGMA_OAUTH_ERROR_MESSAGES: Record<string, string> = {
  figma_not_configured: "Figma OAuth is not configured on this server yet.",
  figma_cancelled: "Figma authorization was cancelled. Connect Figma when you are ready to import.",
  figma_state_invalid: "Figma authorization verification expired or was invalid. Please try connecting again.",
  figma_auth_failed: "Unable to complete Figma authorization. Please try connecting again.",
};

const emptySubscribe = () => () => {};
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GocaraLogo } from "@/components/brand/gocara-logo";
import { AuthCard } from "@/components/auth/auth-card";
import { useSession } from "@/lib/auth/client";
import {
  DualPaneWorkspace,
  type DualPaneWorkspaceProps,
} from "@/components/workspace/dual-pane-workspace";
import {
  SUPPORTED_SCREENSHOT_MIME_TYPES,
  MAX_SCREENSHOT_BYTES,
  WEBSITE_CAPTURE_VIEWPORTS,
  isWebsiteCaptureViewport,
  normalizeWebsiteUrl,
  parseFigmaUrl,
  type AuditIssue,
  type DualAxisScoreSummary,
  type EditorDocument,
  type FigmaExtractedFrameData,
  type Project,
  type ProjectRole,
  type ScreenshotMimeType,
  type ScreenshotSource,
  type WebsiteCaptureViewport,
} from "@/lib/domain";
import {
  convertFigmaExtractedFrameToEditorDocument,
  convertFigmaFrameToEditorDocument,
} from "@/lib/figma/frame-converter";
import {
  buildEvidenceSnapshotFromEditorDocument,
  buildEvidenceSnapshotFromFigmaFrame,
  type AuditEvidenceSnapshot,
} from "@/lib/audit/dual-axis-engine";
import {
  buildDualPaneFixesFromAudit,
  createSampleDemoBundle,
} from "@/lib/workspace/dual-pane-helpers";
import {
  EARLY_ACCESS_LABEL,
  createBetaErrorRecovery,
  trackBetaEvent,
} from "@/lib/beta/early-access";
import { BetaFeedbackModal } from "@/components/beta/beta-feedback-modal";
import { CheckIcon, SyncIcon, WarningIcon } from "@/components/ui/icons";
import { reconstructScreenshotFile } from "@/lib/reconstruction/screenshot-reconstructor";
import {
  createAuditedWebsitePageEntry,
  createFailedWebsitePageEntry,
  derivePageLabel,
  type WebsiteCrawlProgressItem,
  type WebsitePageAuditEntry,
} from "@/lib/workspace/website-multi-page";

export interface ProjectWorkspaceQuery {
  source?: string;
  captureUrl?: string;
  viewport?: string;
  figmaUrl?: string;
}

export interface PersistedFigmaPluginAudit {
  auditId: string;
  inputId: string;
  sourceLabel: string;
  figmaFrame: FigmaExtractedFrameData;
  imageDataUrl?: string;
  issues: AuditIssue[];
  score?: { overall?: number; dualAxis?: DualAxisScoreSummary };
}

interface AuditApiPayload {
  audit: { id: string; projectId: string };
  issues: AuditIssue[];
  score: { overall?: number; dualAxis?: DualAxisScoreSummary };
  designInput?: { id: string };
}

type IngestionMethod = "upload" | "website" | "figma";
type FigmaSubMethod = "oauth" | "plugin";

function isAuditApiPayload(value: unknown): value is AuditApiPayload {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.issues) &&
    typeof candidate.score === "object" &&
    candidate.score !== null &&
    typeof candidate.audit === "object" &&
    candidate.audit !== null
  );
}

function dataUrlToFile(dataUrl: string, fileName: string, mimeType: string): File {
  const parts = dataUrl.split(",");
  const base64 = parts[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: mimeType || "image/png" });
}

function createBaseEditorDocument(projectId: string, designInputId?: string): EditorDocument {
  return {
    id: `doc-${projectId}-${Date.now()}`,
    width: 1280,
    height: 800,
    backgroundColor: "#ffffff",
    source: "website-raster",
    ...(designInputId ? { sourceDesignInputId: designInputId } : {}),
    elements: [],
  };
}

export function ProjectWorkspace({
  project,
  initialQuery,
  isDemo = false,
  initialRole = "owner",
  initialPersistedAudit,
}: {
  project: Project;
  initialQuery?: ProjectWorkspaceQuery;
  isDemo?: boolean;
  initialRole?: ProjectRole;
  initialPersistedAudit?: PersistedFigmaPluginAudit;
}) {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useSession();
  const isAuthenticated = Boolean(user && !user.isGuest);

  const [activeWorkspace, setActiveWorkspace] = useState<Omit<DualPaneWorkspaceProps, "onResetInput"> | null>(() => {
    if (isDemo) {
      const demo = createSampleDemoBundle(project.id);
      return {
        projectId: project.id,
        projectName: project.name,
        initialDocument: demo.document,
        initialFixes: demo.fixes,
        baselineScore: demo.baselineScore,
        sourceLabel: "Northstar Studio (Demo Sample)",
        canLiveRedesign: true,
        isDemoMode: true,
      };
    }

    if (initialPersistedAudit) {
      const doc = convertFigmaExtractedFrameToEditorDocument(initialPersistedAudit.figmaFrame, {
        sourceDesignInputId: initialPersistedAudit.inputId,
      });
      const fixes = buildDualPaneFixesFromAudit(initialPersistedAudit.issues, doc);
      const baseline = Math.round(
        initialPersistedAudit.score?.overall ??
          initialPersistedAudit.score?.dualAxis?.overall ??
          100,
      );
      return {
        projectId: project.id,
        projectName: project.name,
        initialDocument: doc,
        initialFixes: fixes,
        baselineScore: baseline,
        baselineDualAxis: initialPersistedAudit.score?.dualAxis,
        screenshotUrl: initialPersistedAudit.imageDataUrl,
        figmaImageDataUrl: initialPersistedAudit.imageDataUrl,
        sourceLabel: initialPersistedAudit.sourceLabel,
        inputSource: "figma-capture",
        canLiveRedesign: true,
        auditIssues: initialPersistedAudit.issues,
        isDemoMode: false,
      };
    }

    return null;
  });

  const [activeMethod, setActiveMethod] = useState<IngestionMethod>(() => {
    if (initialQuery?.source === "website") return "website";
    if (initialQuery?.source === "figma" || initialQuery?.source === "figma-plugin") return "figma";
    return "upload";
  });
  const [figmaSubMethod, setFigmaSubMethod] = useState<FigmaSubMethod>(() => {
    if (initialQuery?.source === "figma-plugin") return "plugin";
    return "oauth";
  });

  const [websiteInputValue, setWebsiteInputValue] = useState(initialQuery?.captureUrl ?? "");
  const [viewport, setViewport] = useState<WebsiteCaptureViewport>(
    isWebsiteCaptureViewport(initialQuery?.viewport) ? initialQuery.viewport : "desktop",
  );
  const [figmaInputValue, setFigmaInputValue] = useState(initialQuery?.figmaUrl ?? "");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [figmaErrorDismissed, setFigmaErrorDismissed] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [figmaConnected, setFigmaConnected] = useState<boolean | null>(null);
  const [figmaAccountLabel, setFigmaAccountLabel] = useState<string | null>(null);
  const [figmaAuthState, setFigmaAuthState] = useState<"connected" | "not-connected" | "authorization-required">("not-connected");
  const [figmaInspectInfo, setFigmaInspectInfo] = useState<{
    fileName: string;
    fileKey: string;
    nodeName?: string;
    nodeType?: string;
    dimensions?: string;
  } | null>(null);
  const [isInspectingFigma, setIsInspectingFigma] = useState(false);
  const [figmaDisconnecting, setFigmaDisconnecting] = useState(false);
  const [pluginToken, setPluginToken] = useState<string | null>(null);
  const [pluginTokenExpiresAt, setPluginTokenExpiresAt] = useState<string | null>(null);
  const [isGeneratingPluginToken, setIsGeneratingPluginToken] = useState(false);
  const [pluginTokenCopied, setPluginTokenCopied] = useState(false);
  const [showPluginGuideModal, setShowPluginGuideModal] = useState(false);
  const [crawlProgress, setCrawlProgress] = useState<WebsiteCrawlProgressItem[]>([]);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackModalType, setFeedbackModalType] = useState<"bug" | "general">("general");

  const figmaOAuthQueryError = useSyncExternalStore(
    emptySubscribe,
    () => {
      const code = new URLSearchParams(window.location.search).get("figma_error");
      return code ? (FIGMA_OAUTH_ERROR_MESSAGES[code] ?? FIGMA_OAUTH_ERROR_MESSAGES.figma_auth_failed) : null;
    },
    () => null,
  );
  const displayedErrorMessage =
    errorMessage ?? (figmaErrorDismissed ? null : figmaOAuthQueryError);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const websiteUrlInputRef = useRef<HTMLInputElement | null>(null);
  const hydratedQueryRef = useRef(false);

  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.replace(`/login?redirect=${encodeURIComponent(`/projects/${project.id}`)}`);
    }
  }, [isAuthLoading, isAuthenticated, project.id, router]);

  useEffect(() => {
    if (!isAuthenticated || activeMethod !== "figma") return;
    let cancelled = false;
    async function loadFigmaStatus() {
      try {
        const res = await fetch("/api/auth/figma/status", { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) setFigmaConnected(false);
          return;
        }
        const data = (await res.json()) as {
          connected?: boolean;
          accountLabel?: string;
          authorizationState?: "connected" | "not-connected" | "authorization-required";
          errorMessage?: string;
        };
        if (!cancelled) {
          const connected = Boolean(data.connected);
          setFigmaConnected(connected);
          setFigmaAccountLabel(connected ? (data.accountLabel ?? "Connected Figma Account") : null);
          setFigmaAuthState(
            data.authorizationState ?? (connected ? "connected" : "not-connected"),
          );
          if (!connected && data.authorizationState === "authorization-required" && data.errorMessage) {
            setErrorMessage(data.errorMessage);
          }
        }
      } catch {
        if (!cancelled) setFigmaConnected(false);
      }
    }
    void loadFigmaStatus();
    return () => {
      cancelled = true;
    };
  }, [activeMethod, isAuthenticated]);

  const executeAuditRequest = useCallback(
    async (options: {
      file: File;
      source: ScreenshotSource;
      previewUrl: string;
      sourceLabel: string;
      editorDocument?: EditorDocument;
      evidenceSnapshot?: AuditEvidenceSnapshot;
      canLiveRedesign?: boolean;
      websiteUrl?: string;
      capturedViewport?: WebsiteCaptureViewport;
      figmaFileKey?: string;
      figmaNodeId?: string;
      figmaImageDataUrl?: string;
    }) => {
      const formData = new FormData();
      formData.append("projectId", project.id);
      formData.append("image", options.file);
      formData.append("source", options.source);

      const resolvedEvidence =
        options.evidenceSnapshot ??
        (options.editorDocument ? buildEvidenceSnapshotFromEditorDocument(options.editorDocument) : undefined);
      if (resolvedEvidence) {
        try {
          formData.append("evidenceSnapshot", JSON.stringify(resolvedEvidence));
        } catch {
          // Optional structured evidence serialization guard
        }
      }

      if (options.source === "website-capture" && options.websiteUrl) {
        formData.append("websiteUrl", options.websiteUrl);
        formData.append("capturedAt", new Date().toISOString());
        if (options.capturedViewport) {
          formData.append("viewport", options.capturedViewport);
        }
      }

      if (options.source === "figma-capture" && options.figmaFileKey) {
        formData.append("fileKey", options.figmaFileKey);
        formData.append("importedAt", new Date().toISOString());
        if (options.figmaNodeId) {
          formData.append("nodeId", options.figmaNodeId);
        }
      }

      const response = await fetch("/api/audits", { method: "POST", body: formData });
      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        throw new Error("Invalid audit server response.");
      }

      if (!response.ok || !isAuditApiPayload(payload)) {
        const message =
          typeof payload === "object" && payload !== null && "error" in payload && typeof (payload as { error: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Could not complete UX audit for this input. Try another screenshot or check your link.";
        throw new Error(message);
      }

      const rawDoc = options.editorDocument ?? createBaseEditorDocument(project.id, payload.designInput?.id);
      const doc: EditorDocument =
        payload.designInput?.id && !rawDoc.sourceDesignInputId
          ? { ...rawDoc, sourceDesignInputId: payload.designInput.id }
          : rawDoc;
      const fixes = buildDualPaneFixesFromAudit(payload.issues, doc);
      const baseline = Math.round(payload.score.overall ?? payload.score.dualAxis?.overall ?? 100);
      const baselineDualAxis = payload.score.dualAxis;

      const canLiveRedesign =
        options.canLiveRedesign ??
        (options.source === "figma-capture" ||
          doc.source === "screenshot-reconstruction" ||
          doc.source === "website-dom");

      return {
        doc,
        fixes,
        baseline,
        baselineDualAxis,
        auditIssues: payload.issues,
        canLiveRedesign,
      };
    },
    [project.id],
  );

  const submitAuditRequest = useCallback(
    async (options: {
      file: File;
      source: ScreenshotSource;
      previewUrl: string;
      sourceLabel: string;
      editorDocument?: EditorDocument;
      evidenceSnapshot?: AuditEvidenceSnapshot;
      canLiveRedesign?: boolean;
      websiteUrl?: string;
      capturedViewport?: WebsiteCaptureViewport;
      figmaFileKey?: string;
      figmaNodeId?: string;
      figmaImageDataUrl?: string;
    }) => {
      setStatusMessage("Running Dual-Axis UI & UX evidence audit...");
      const result = await executeAuditRequest(options);
      trackBetaEvent("audit_completed", { projectId: project.id, isDemo });
      setActiveWorkspace({
        projectId: project.id,
        projectName: project.name,
        initialDocument: result.doc,
        initialFixes: result.fixes,
        baselineScore: result.baseline,
        baselineDualAxis: result.baselineDualAxis,
        screenshotUrl: options.previewUrl,
        figmaImageDataUrl: options.figmaImageDataUrl,
        sourceLabel: options.sourceLabel,
        inputSource: options.source,
        canLiveRedesign: result.canLiveRedesign,
        auditIssues: result.auditIssues,
        isDemoMode: isDemo,
      });
    },
    [executeAuditRequest, isDemo, project.id, project.name],
  );

  const runUploadCollectionPipeline = useCallback(
    async (files: File[]) => {
      if (isProcessing || files.length === 0) return;
      const slice = files.slice(0, 8);
      for (const file of slice) {
        if (!SUPPORTED_SCREENSHOT_MIME_TYPES.includes(file.type as ScreenshotMimeType)) {
          setErrorMessage(`Unsupported file "${file.name}". Choose PNG, JPG, or WEBP screenshots.`);
          return;
        }
        if (file.size === 0 || file.size > MAX_SCREENSHOT_BYTES) {
          setErrorMessage(`"${file.name}" must be under 8 MB.`);
          return;
        }
      }

      setIsProcessing(true);
      setErrorMessage(null);
      trackBetaEvent("screenshot_audit_started", { projectId: project.id, isDemo });
      setCrawlProgress(
        slice.map((f, idx) => ({
          id: `shot-${idx}-${f.name}`,
          url: `screenshot://${idx + 1}`,
          route: `/${f.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: f.name.replace(/\.[^.]+$/, ""),
          status: idx === 0 ? "capturing" : "pending",
          stageLabel: idx === 0 ? "Reconstructing & auditing screen..." : "Queued screen",
        })),
      );

      try {
        const auditedEntries: WebsitePageAuditEntry[] = [];
        for (let i = 0; i < slice.length; i += 1) {
          const file = slice[i]!;
          const itemId = `shot-${i}-${file.name}`;
          const route = `/${file.name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-") || `screen-${i + 1}`}`;
          const title = file.name.replace(/\.[^.]+$/, "");
          setCrawlProgress((prev) =>
            prev.map((item) =>
              item.id === itemId
                ? { ...item, status: "capturing", stageLabel: "Reconstructing layout & running audit..." }
                : item,
            ),
          );
          setStatusMessage(`Analyzing screen ${i + 1} of ${slice.length} (${file.name})...`);
          const recon = await reconstructScreenshotFile(file, {
            projectId: project.id,
            sourceLabel: file.name,
          });
          const previewUrl = URL.createObjectURL(file);
          const result = await executeAuditRequest({
            file,
            source: "uploaded-screenshot",
            previewUrl,
            sourceLabel: file.name,
            ...(recon.supported && recon.document ? { editorDocument: recon.document } : {}),
            canLiveRedesign: Boolean(recon.supported && recon.document),
          });
          auditedEntries.push(
            createAuditedWebsitePageEntry({
              url: `screenshot://${i + 1}/${encodeURIComponent(file.name)}`,
              route,
              title,
              projectName: project.name,
              screenshotUrl: previewUrl,
              sourceLabel: file.name,
              baselineScore: result.baseline,
              baselineDualAxis: result.baselineDualAxis,
              initialDocument: result.doc,
              fixes: result.fixes,
              auditIssues: result.auditIssues,
              canLiveRedesign: result.canLiveRedesign,
            }),
          );
          setCrawlProgress((prev) =>
            prev.map((item) =>
              item.id === itemId
                ? { ...item, status: "audited", score: result.baseline, stageLabel: "Audited" }
                : item,
            ),
          );
        }

        const primary = auditedEntries[0]!;
        trackBetaEvent("audit_completed", { projectId: project.id, isDemo });
        setActiveWorkspace({
          projectId: project.id,
          projectName: project.name,
          initialDocument: primary.initialDocument,
          initialFixes: primary.fixes,
          baselineScore: primary.baselineScore,
          baselineDualAxis: primary.baselineDualAxis,
          screenshotUrl: primary.screenshotUrl,
          sourceLabel: `${auditedEntries.length} Screenshots Collection`,
          inputSource: "uploaded-screenshot",
          canLiveRedesign: primary.canLiveRedesign,
          auditIssues: primary.auditIssues,
          websitePages: auditedEntries,
          activeWebsitePageId: primary.id,
          isDemoMode: isDemo,
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Screenshot collection audit failed.");
      } finally {
        setIsProcessing(false);
        setStatusMessage(null);
      }
    },
    [executeAuditRequest, isDemo, isProcessing, project.id, project.name],
  );

  const runUploadPipeline = useCallback(
    async (file: File, existingPreviewUrl?: string) => {
      if (isProcessing) return;
      if (!SUPPORTED_SCREENSHOT_MIME_TYPES.includes(file.type as ScreenshotMimeType)) {
        setErrorMessage("Unsupported file type. Choose a PNG, JPG, or WEBP screenshot.");
        return;
      }
      if (file.size === 0 || file.size > MAX_SCREENSHOT_BYTES) {
        setErrorMessage("Screenshot must be a non-empty file under 8 MB.");
        return;
      }

      setIsProcessing(true);
      setErrorMessage(null);
      setCrawlProgress([]);
      trackBetaEvent("screenshot_audit_started", { projectId: project.id, isDemo });
      try {
        setStatusMessage("Reconstructing editable layout & surfaces...");
        const recon = await reconstructScreenshotFile(file, {
          projectId: project.id,
          sourceLabel: file.name,
        });
        const previewUrl = existingPreviewUrl ?? URL.createObjectURL(file);
        await submitAuditRequest({
          file,
          source: "uploaded-screenshot",
          previewUrl,
          sourceLabel: file.name,
          ...(recon.supported && recon.document ? { editorDocument: recon.document } : {}),
          canLiveRedesign: Boolean(recon.supported && recon.document),
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Upload audit failed.");
      } finally {
        setIsProcessing(false);
        setStatusMessage(null);
      }
    },
    [isDemo, isProcessing, project.id, submitAuditRequest],
  );

  const runWebsitePipeline = useCallback(
    async (rawUrl: string, targetViewport: WebsiteCaptureViewport) => {
      if (isProcessing) return;
      const normalized = normalizeWebsiteUrl(rawUrl);
      if (!normalized) {
        setErrorMessage("Enter a valid website address beginning with https:// or http://.");
        return;
      }

      setIsProcessing(true);
      setErrorMessage(null);
      setCrawlProgress([]);
      trackBetaEvent("website_audit_started", { projectId: project.id, isDemo });
      const rootUrlObj = new URL(normalized);
      const rootRoute = rootUrlObj.pathname || "/";
      const rootLabel = derivePageLabel(rootRoute);

      setStatusMessage(`Scanning full page on ${rootUrlObj.hostname} (${WEBSITE_CAPTURE_VIEWPORTS[targetViewport].label})...`);
      setCrawlProgress([
        {
          id: normalized,
          url: normalized,
          route: rootRoute,
          title: rootLabel,
          status: "capturing",
          stageLabel: "Loading page & scrolling to load lazy sections...",
        },
      ]);

      const captureAndAuditSinglePage = async (
        targetUrl: string,
        route: string,
        titleHint?: string,
      ): Promise<WebsitePageAuditEntry> => {
        const res = await fetch("/api/website-captures", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: targetUrl,
            viewport: targetViewport,
            includeSnapshot: true,
            projectId: project.id,
          }),
        });

        if (!res.ok) {
          let errText = "Could not capture website page. Verify the URL is publicly reachable.";
          try {
            const errJson = (await res.json()) as { error?: unknown };
            if (typeof errJson.error === "string" && errJson.error.trim()) {
              errText = errJson.error;
            }
          } catch {
            // ignore
          }
          throw new Error(errText);
        }

        setCrawlProgress((prev) =>
          prev.map((item) =>
            item.id === targetUrl ? { ...item, status: "auditing", stageLabel: "Running UX audit..." } : item,
          ),
        );

        const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
        let file: File;
        let previewUrl: string;
        let editorDocument: EditorDocument | undefined;
        let canLiveRedesign = false;
        let pageTitle = titleHint;

        if (contentType.includes("application/json")) {
          const capturePayload = (await res.json()) as {
            mimeType?: string;
            title?: string;
            imageBase64?: string;
            reconstruction?: {
              supported?: boolean;
              source?: string;
              document?: EditorDocument;
            };
          };
          if (!capturePayload.imageBase64) {
            throw new Error("Website capture returned no image bytes.");
          }
          if (capturePayload.title) {
            pageTitle = capturePayload.title;
          }
          const mime = capturePayload.mimeType || "image/png";
          const ext = mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png";
          const dataUrl = `data:${mime};base64,${capturePayload.imageBase64}`;
          file = dataUrlToFile(dataUrl, `capture-${targetViewport}.${ext}`, mime);
          previewUrl = URL.createObjectURL(file);
          if (capturePayload.reconstruction?.supported && capturePayload.reconstruction.document) {
            editorDocument = capturePayload.reconstruction.document;
            canLiveRedesign = true;
          }
        } else {
          const blob = await res.blob();
          const ext = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
          file = new File([blob], `capture-${targetViewport}.${ext}`, { type: blob.type || "image/png" });
          previewUrl = URL.createObjectURL(file);
        }

        const sourceLabel = `${new URL(targetUrl).hostname} · ${derivePageLabel(route, pageTitle)} (${WEBSITE_CAPTURE_VIEWPORTS[targetViewport].label})`;
        const auditResult = await executeAuditRequest({
          file,
          source: "website-capture",
          previewUrl,
          sourceLabel,
          ...(editorDocument ? { editorDocument } : {}),
          canLiveRedesign,
          websiteUrl: targetUrl,
          capturedViewport: targetViewport,
        });

        return createAuditedWebsitePageEntry({
          url: targetUrl,
          route,
          title: pageTitle,
          projectName: project.name,
          screenshotUrl: previewUrl,
          sourceLabel,
          baselineScore: auditResult.baseline,
          baselineDualAxis: auditResult.baselineDualAxis,
          initialDocument: auditResult.doc,
          fixes: auditResult.fixes,
          auditIssues: auditResult.auditIssues,
          canLiveRedesign: auditResult.canLiveRedesign,
        });
      };

      try {
        const primaryEntry = await captureAndAuditSinglePage(normalized, rootRoute, rootLabel);
        setCrawlProgress((prev) =>
          prev.map((item) =>
            item.id === normalized
              ? {
                  ...item,
                  title: primaryEntry.title,
                  status: "audited",
                  stageLabel: "Audited",
                  score: primaryEntry.baselineScore,
                }
              : item,
          ),
        );

        const auditedEntries: WebsitePageAuditEntry[] = [primaryEntry];

        // Discover up to 5 priority same-origin internal pages
        setStatusMessage("Discovering internal navigation pages...");
        let extraPages: Array<{ url: string; pathname: string; title?: string }> = [];
        try {
          const discRes = await fetch("/api/website-discoveries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: normalized }),
          });
          if (discRes.ok) {
            const discJson = (await discRes.json()) as {
              pages?: Array<{ url: string; pathname: string; title?: string }>;
            };
            const discovered = Array.isArray(discJson.pages) ? discJson.pages : [];
            const seenUrls = new Set<string>([normalized]);
            for (const cand of discovered) {
              if (!cand || typeof cand.url !== "string" || seenUrls.has(cand.url)) continue;
              seenUrls.add(cand.url);
              extraPages.push(cand);
              if (extraPages.length >= 5) break;
            }
          }
        } catch {
          extraPages = [];
        }

        if (extraPages.length > 0) {
          setCrawlProgress((prev) => [
            ...prev,
            ...extraPages.map((ep) => ({
              id: ep.url,
              url: ep.url,
              route: ep.pathname || "/",
              title: derivePageLabel(ep.pathname || "/", ep.title),
              status: "pending" as const,
              stageLabel: "Queued",
            })),
          ]);

          for (let idx = 0; idx < extraPages.length; idx += 1) {
            const extra = extraPages[idx]!;
            setStatusMessage(
              `Scanning internal page ${idx + 2} of ${extraPages.length + 1}: ${derivePageLabel(extra.pathname, extra.title)}...`,
            );
            setCrawlProgress((prev) =>
              prev.map((item) =>
                item.id === extra.url
                  ? { ...item, status: "capturing", stageLabel: "Scanning full page & loading lazy content..." }
                  : item,
              ),
            );

            try {
              const entry = await captureAndAuditSinglePage(extra.url, extra.pathname, extra.title);
              auditedEntries.push(entry);
              setCrawlProgress((prev) =>
                prev.map((item) =>
                  item.id === extra.url
                    ? {
                        ...item,
                        title: entry.title,
                        status: "audited",
                        stageLabel: "Audited",
                        score: entry.baselineScore,
                      }
                    : item,
                ),
              );
            } catch (pageErr) {
              const reason =
                pageErr instanceof Error ? pageErr.message : "Capture failed for this internal page.";
              auditedEntries.push(
                createFailedWebsitePageEntry({
                  url: extra.url,
                  route: extra.pathname || "/",
                  title: extra.title,
                  errorMessage: reason,
                  projectName: project.name,
                }),
              );
              setCrawlProgress((prev) =>
                prev.map((item) =>
                  item.id === extra.url
                    ? {
                        ...item,
                        status: "failed",
                        stageLabel: "Capture failed",
                        errorMessage: reason,
                      }
                    : item,
                ),
              );
            }
          }
        }

        trackBetaEvent("audit_completed", { projectId: project.id, isDemo });
        setActiveWorkspace({
          projectId: project.id,
          projectName: project.name,
          initialDocument: primaryEntry.initialDocument,
          initialFixes: primaryEntry.fixes,
          baselineScore: primaryEntry.baselineScore,
          baselineDualAxis: primaryEntry.baselineDualAxis,
          screenshotUrl: primaryEntry.screenshotUrl,
          sourceLabel: primaryEntry.sourceLabel,
          inputSource: "website-capture",
          canLiveRedesign: primaryEntry.canLiveRedesign,
          auditIssues: primaryEntry.auditIssues,
          websitePages: auditedEntries,
          activeWebsitePageId: primaryEntry.id,
          isDemoMode: isDemo,
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Website capture failed.");
      } finally {
        setIsProcessing(false);
        setStatusMessage(null);
      }
    },
    [executeAuditRequest, isDemo, isProcessing, project.id, project.name],
  );

  const handleConnectFigma = useCallback(() => {
    setErrorMessage(null);
    setFigmaErrorDismissed(true);
    const returnUrl = new URL(`/projects/${project.id}`, window.location.origin);
    returnUrl.searchParams.set("source", "figma");
    if (figmaInputValue.trim()) {
      returnUrl.searchParams.set("figmaUrl", figmaInputValue.trim());
    }
    const authUrl = new URL("/api/auth/figma", window.location.origin);
    authUrl.searchParams.set("redirect", `${returnUrl.pathname}${returnUrl.search}`);
    window.location.assign(authUrl.toString());
  }, [figmaInputValue, project.id]);

  const handleDisconnectFigma = useCallback(async () => {
    setFigmaDisconnecting(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/auth/figma/disconnect", { method: "POST" });
      if (res.ok) {
        setFigmaConnected(false);
        setFigmaAccountLabel(null);
        setFigmaAuthState("not-connected");
        setFigmaInspectInfo(null);
        setStatusMessage(null);
      }
    } catch {
      setErrorMessage("Could not disconnect Figma right now. Please try again.");
    } finally {
      setFigmaDisconnecting(false);
    }
  }, []);

  useEffect(() => {
    if (!showPluginGuideModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowPluginGuideModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showPluginGuideModal]);

  const handleGeneratePluginToken = useCallback(async () => {
    setIsGeneratingPluginToken(true);
    setErrorMessage(null);
    setPluginTokenCopied(false);
    try {
      const res = await fetch("/api/figma-plugin/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.id }),
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; token?: string; expiresAt?: string; error?: string }
        | null;
      if (!res.ok || !data?.ok || !data.token) {
        throw new Error(data?.error || "Unable to generate plugin token.");
      }
      setPluginToken(data.token);
      setPluginTokenExpiresAt(data.expiresAt ?? null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to generate plugin token.");
    } finally {
      setIsGeneratingPluginToken(false);
    }
  }, [project.id]);

  const handleCopyPluginToken = useCallback(async () => {
    if (!pluginToken) return;
    try {
      await navigator.clipboard.writeText(pluginToken);
      setPluginTokenCopied(true);
    } catch {
      setPluginTokenCopied(false);
    }
  }, [pluginToken]);

  const renderPluginTokenCard = (variant: "panel" | "modal") => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        minWidth: 0,
        maxWidth: "100%",
        padding: variant === "panel" ? "16px 18px" : "14px",
        borderRadius: variant === "panel" ? "12px" : "10px",
        background: "#fcfbf7",
        border: "1px solid #e6e3da",
        ...(variant === "modal" ? { marginBottom: "18px" } : {}),
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <div style={{ fontSize: variant === "panel" ? "14px" : "13px", fontWeight: 600, color: "#111622" }}>
            Plugin Connection Token
          </div>
          {variant === "panel" && (
            <div style={{ fontSize: "12.5px", color: "#657082" }}>
              No Figma account login required here — connect directly from the Gocara plugin in Figma Desktop.
            </div>
          )}
        </div>
        <button
          type="button"
          data-testid={variant === "panel" ? "generate-figma-plugin-token-btn" : undefined}
          disabled={isGeneratingPluginToken}
          onClick={() => void handleGeneratePluginToken()}
          style={{
            padding: variant === "panel" ? "9px 16px" : "7px 14px",
            borderRadius: "8px",
            border: "none",
            background: "#111622",
            color: "#ffffff",
            fontSize: variant === "panel" ? "13.5px" : "13px",
            fontWeight: 600,
            cursor: isGeneratingPluginToken ? "wait" : "pointer",
          }}
        >
          {isGeneratingPluginToken
            ? "Generating..."
            : pluginToken
            ? "Regenerate Token"
            : "Generate Plugin Token"}
        </button>
      </div>

      {pluginToken && (
        <div
          data-testid={variant === "panel" ? "figma-plugin-token-box" : undefined}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            minWidth: 0,
            maxWidth: "100%",
            overflow: "hidden",
            padding: "12px",
            borderRadius: "8px",
            background: "#ffffff",
            border: "1px solid #d5d1c5",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
              minWidth: 0,
              maxWidth: "100%",
            }}
          >
            <code
              data-testid={variant === "panel" ? "figma-plugin-token-value" : undefined}
              style={{
                flex: "1 1 160px",
                minWidth: 0,
                maxWidth: "100%",
                fontSize: "12px",
                color: "#111622",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {pluginToken}
            </code>
            <button
              type="button"
              data-testid={variant === "panel" ? "copy-figma-plugin-token-btn" : undefined}
              onClick={() => void handleCopyPluginToken()}
              style={{
                flexShrink: 0,
                padding: "6px 12px",
                borderRadius: "6px",
                border: "1px solid #d5d1c5",
                background: "#fcfbf7",
                color: "#111622",
                fontSize: variant === "panel" ? "12.5px" : "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {pluginTokenCopied ? "Copied ✓" : "Copy Token"}
            </button>
          </div>
          <div style={{ fontSize: "12px", color: "#657082", wordBreak: "break-word" }}>
            Target Project ID (optional): <code>{project.id}</code>
            {pluginTokenExpiresAt ? ` · Valid until ${new Date(pluginTokenExpiresAt).toLocaleDateString()}` : ""}
          </div>
        </div>
      )}
    </div>
  );

  const handleInspectFigmaTarget = useCallback(async () => {
    if (isInspectingFigma || isProcessing || figmaConnected !== true) return;
    const parsed = parseFigmaUrl(figmaInputValue);
    if (parsed.status !== "valid") {
      setErrorMessage(parsed.errorMessage);
      return;
    }

    setIsInspectingFigma(true);
    setErrorMessage(null);
    setFigmaInspectInfo(null);
    try {
      const res = await fetch("/api/figma/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: parsed.originalUrl }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            file?: { name: string; fileKey: string };
            node?: { name: string; type: string; width?: number; height?: number };
            error?: string;
          }
        | null;
      if (!res.ok || !data?.file) {
        if (res.status === 401) {
          setFigmaConnected(false);
          setFigmaAuthState("authorization-required");
        }
        throw new Error(data?.error || "Could not inspect this Figma file or frame.");
      }
      setFigmaInspectInfo({
        fileName: data.file.name,
        fileKey: data.file.fileKey,
        ...(data.node
          ? {
              nodeName: data.node.name,
              nodeType: data.node.type,
              ...(data.node.width && data.node.height
                ? { dimensions: `${Math.round(data.node.width)}×${Math.round(data.node.height)}px` }
                : {}),
            }
          : {}),
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not inspect Figma link.");
    } finally {
      setIsInspectingFigma(false);
    }
  }, [figmaConnected, figmaInputValue, isInspectingFigma, isProcessing]);

  const runFigmaPipeline = useCallback(
    async (rawFigmaUrl: string) => {
      if (isProcessing) return;
      const parsed = parseFigmaUrl(rawFigmaUrl);
      if (parsed.status !== "valid") {
        setErrorMessage(parsed.errorMessage);
        return;
      }

      setIsProcessing(true);
      setErrorMessage(null);
      setFigmaErrorDismissed(true);
      setCrawlProgress([]);
      trackBetaEvent("figma_import_started", { projectId: project.id, isDemo });
      setStatusMessage("Importing Figma frame vector structure...");
      try {
        const res = await fetch("/api/figma/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: parsed.originalUrl, includeStructure: true }),
        });

        if (!res.ok) {
          if (res.status === 401) {
            setFigmaConnected(false);
            setFigmaAuthState("authorization-required");
          }
          let message = "Unable to import Figma design. Ensure Figma API access is configured or try a screenshot.";
          try {
            const body: unknown = await res.json();
            if (typeof body === "object" && body !== null && "error" in body && typeof (body as { error: unknown }).error === "string") {
              message = (body as { error: string }).error;
            }
          } catch {
            // Keep default message
          }
          throw new Error(message);
        }

        const contentType = res.headers.get("content-type") ?? "";
        let file: File;
        let nodeId: string | undefined = parsed.nodeId ?? undefined;
        let width = 1280;
        let height = 800;
        let figmaFrame: FigmaExtractedFrameData | undefined;
        let imageDataUrl: string | undefined;

        if (contentType.includes("application/json")) {
          const payload = (await res.json()) as {
            mimeType?: string;
            fileName?: string;
            imageBase64?: string;
            nodeId?: string;
            width?: number;
            height?: number;
            figmaFrame?: FigmaExtractedFrameData;
          };
          if (!payload.imageBase64) {
            throw new Error("Figma import did not return image bytes.");
          }
          const mime = payload.mimeType || "image/png";
          imageDataUrl = `data:${mime};base64,${payload.imageBase64}`;
          file = dataUrlToFile(
            imageDataUrl,
            payload.fileName || "gocara-figma-import.png",
            mime,
          );
          nodeId = payload.nodeId ?? nodeId;
          width = payload.width || payload.figmaFrame?.width || 1280;
          height = payload.height || payload.figmaFrame?.height || 800;
          figmaFrame = payload.figmaFrame;
        } else {
          const blob = await res.blob();
          nodeId = res.headers.get("x-figma-node-id") ?? nodeId;
          width = Number(res.headers.get("x-import-width")) || 1280;
          height = Number(res.headers.get("x-import-height")) || 800;
          file = new File([blob], "gocara-figma-import.png", { type: blob.type || "image/png" });
        }

        const previewUrl = URL.createObjectURL(file);
        const editorDoc = figmaFrame
          ? convertFigmaExtractedFrameToEditorDocument(figmaFrame)
          : convertFigmaFrameToEditorDocument({
              fileKey: parsed.fileKey,
              nodeId,
              width,
              height,
            });
        const evidenceSnapshot = figmaFrame
          ? buildEvidenceSnapshotFromFigmaFrame(figmaFrame)
          : buildEvidenceSnapshotFromEditorDocument(editorDoc);

        await submitAuditRequest({
          file,
          source: "figma-capture",
          previewUrl,
          sourceLabel: figmaFrame?.rootNodeName ? `Figma · ${figmaFrame.rootNodeName}` : `Figma ${parsed.fileKey}`,
          editorDocument: editorDoc,
          evidenceSnapshot,
          figmaFileKey: parsed.fileKey,
          figmaNodeId: nodeId,
          figmaImageDataUrl: imageDataUrl,
        });
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "Figma import failed.");
      } finally {
        setIsProcessing(false);
        setStatusMessage(null);
      }
    },
    [isDemo, isProcessing, project.id, submitAuditRequest],
  );

  // Hydrate handoff triggers from the Landing Page IngestionHub
  useEffect(() => {
    if (hydratedQueryRef.current || activeWorkspace) return;
    hydratedQueryRef.current = true;

    let cancelled = false;
    async function hydrateFromLandingHandoff() {
      await Promise.resolve();
      if (cancelled) return;

      if (initialQuery?.source === "upload") {
        try {
          const storageKey = `gocara-pending-upload-${project.id}`;
          const raw = sessionStorage.getItem(storageKey);
          if (raw) {
            sessionStorage.removeItem(storageKey);
            const parsed = JSON.parse(raw) as { dataUrl?: string; fileName?: string; mimeType?: string };
            if (parsed.dataUrl && parsed.fileName && parsed.mimeType) {
              const file = dataUrlToFile(parsed.dataUrl, parsed.fileName, parsed.mimeType);
              await runUploadPipeline(file, parsed.dataUrl);
            }
          }
        } catch {
          // Allow manual upload on failure
        }
        return;
      }

      if (initialQuery?.source === "website" && initialQuery.captureUrl) {
        const targetViewport = isWebsiteCaptureViewport(initialQuery.viewport)
          ? initialQuery.viewport
          : "desktop";
        await runWebsitePipeline(initialQuery.captureUrl, targetViewport);
        return;
      }

      if (initialQuery?.source === "figma" && initialQuery.figmaUrl) {
        const hasOAuthError =
          typeof window !== "undefined" &&
          Boolean(new URLSearchParams(window.location.search).get("figma_error"));
        if (!hasOAuthError) {
          try {
            const statusRes = await fetch("/api/auth/figma/status", { cache: "no-store" });
            const statusData = statusRes.ok
              ? ((await statusRes.json()) as { connected?: boolean })
              : { connected: false };
            setFigmaConnected(Boolean(statusData.connected));
            if (statusData.connected) {
              await runFigmaPipeline(initialQuery.figmaUrl);
            }
          } catch {
            setFigmaConnected(false);
          }
        }
      }
    }

    void hydrateFromLandingHandoff();
    return () => {
      cancelled = true;
    };
  }, [
    activeWorkspace,
    initialQuery,
    project.id,
    runFigmaPipeline,
    runUploadPipeline,
    runWebsitePipeline,
  ]);

  if (isAuthLoading || !isAuthenticated) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#fcfbf7",
          color: "#111622",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        {isAuthLoading ? (
          <p style={{ fontSize: "15px", color: "#3c4453" }}>Verifying Gocara session...</p>
        ) : (
          <AuthCard initialMode="signin" redirectTo={`/projects/${project.id}`} />
        )}
      </div>
    );
  }

  if (activeWorkspace) {
    return (
      <DualPaneWorkspace
        {...activeWorkspace}
        userRole={initialRole}
        onResetInput={() => {
          const wasFigma = activeWorkspace.inputSource === "figma-capture" || activeWorkspace.initialDocument.source === "figma";
          setActiveWorkspace(null);
          setErrorMessage(null);
          setStatusMessage(null);
          setCrawlProgress([]);
          if (wasFigma) {
            setActiveMethod("figma");
          }
        }}
      />
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#fcfbf7",
        color: "#111622",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* MINIMALIST TOP WORKSPACE BAR */}
      <header
        style={{
          background: "#fcfbf7",
          borderBottom: "1px solid #e6e3da",
          padding: "12px 28px",
        }}
      >
        <div
          style={{
            maxWidth: "1200px",
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <Link href="/" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
              <GocaraLogo variant="compact" size={26} inverted idSuffix="workspace-launcher" />
            </Link>
            <span style={{ color: "#d5d1c5", fontSize: "16px" }} aria-hidden="true">/</span>
            <Link href="/projects" style={{ fontSize: "14px", color: "#657082", textDecoration: "none", fontWeight: 500 }}>
              Projects
            </Link>
            <span style={{ color: "#d5d1c5", fontSize: "16px" }} aria-hidden="true">/</span>
            <span style={{ fontSize: "15px", fontWeight: 500, color: "#111622" }}>
              {project.name}
            </span>
            <span className="early-access-pill" data-testid="early-access-badge">
              {EARLY_ACCESS_LABEL}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="beta-topbar-feedback-btn"
              data-testid="launcher-feedback-btn"
              onClick={() => {
                setFeedbackModalType("general");
                setShowFeedbackModal(true);
              }}
            >
              Give feedback
            </button>
            <Link
              href="/projects"
              style={{
                padding: "8px 16px",
                minHeight: "36px",
                borderRadius: "8px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                color: "#111622",
                fontSize: "14px",
                fontWeight: 500,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                boxShadow: "0 1px 2px rgba(17, 22, 34, 0.04)",
              }}
            >
              All Projects →
            </Link>
          </div>
        </div>
      </header>

      {/* EDITORIAL INGESTION WORKSPACE */}
      <main
        style={{
          flex: 1,
          maxWidth: "820px",
          width: "100%",
          margin: "0 auto",
          padding: "48px 24px",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <h1
            style={{
              margin: "0 0 8px 0",
              fontSize: "32px",
              fontWeight: 500,
              letterSpacing: "-0.025em",
              color: "#111622",
            }}
          >
            Add a design to audit
          </h1>
          <p style={{ margin: 0, fontSize: "15px", color: "#3c4453", lineHeight: 1.6 }}>
            Upload a screenshot, capture a public URL, or import a Figma frame to inspect issues, stage fixes, and export code.
          </p>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            borderRadius: "16px",
            padding: "24px",
            boxShadow: "0 2px 8px rgba(17, 22, 34, 0.04)",
          }}
        >
          {/* Clean 3-Method Selector */}
          <div
            role="tablist"
            aria-label="Design Input Method"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: "8px",
              background: "#f7f5ed",
              border: "1px solid #e6e3da",
              borderRadius: "12px",
              padding: "5px",
              marginBottom: "24px",
            }}
          >
            {(
              [
                { id: "upload", label: "Upload Image" },
                { id: "website", label: "Website URL" },
                { id: "figma", label: "Figma Link" },
              ] as const
            ).map((tab) => {
              const active = activeMethod === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveMethod(tab.id);
                    setErrorMessage(null);
                  }}
                  style={{
                    padding: "11px 14px",
                    borderRadius: "8px",
                    border: active ? "1px solid #e6e3da" : "1px solid transparent",
                    cursor: "pointer",
                    fontSize: "14px",
                    fontWeight: 600,
                    background: active ? "#ffffff" : "transparent",
                    color: active ? "#111622" : "#657082",
                    boxShadow: active ? "0 2px 6px rgba(17, 22, 34, 0.05)" : "none",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {displayedErrorMessage && (() => {
            const sourceKind =
              activeMethod === "website"
                ? "website"
                : activeMethod === "figma"
                ? "figma"
                : "screenshot";
            const recovery = createBetaErrorRecovery(displayedErrorMessage, sourceKind);
            return (
              <div
                role="alert"
                data-testid="beta-error-recovery"
                style={{
                  marginBottom: "20px",
                  padding: "16px 18px",
                  borderRadius: "12px",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#7f1d1d",
                  fontSize: "14px",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "15px", marginBottom: "4px", color: "#991b1b" }}>
                  {recovery.title}
                </div>
                <p style={{ margin: "0 0 8px", color: "#7f1d1d", lineHeight: 1.45 }}>
                  {recovery.message}
                </p>
                <ul style={{ margin: "0 0 12px", paddingLeft: "18px", color: "#991b1b", fontSize: "13px" }}>
                  {recovery.suggestions.map((suggestion) => (
                    <li key={suggestion}>{suggestion}</li>
                  ))}
                </ul>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                  {recovery.canRetry && (
                    <button
                      type="button"
                      className="button button-secondary"
                      data-testid="error-try-again-btn"
                      onClick={() => {
                        if (activeMethod === "website" && websiteInputValue.trim()) {
                          void runWebsitePipeline(websiteInputValue, viewport);
                        } else if (activeMethod === "figma" && figmaInputValue.trim()) {
                          void runFigmaPipeline(figmaInputValue);
                        } else {
                          setErrorMessage(null);
                          fileInputRef.current?.click();
                        }
                      }}
                    >
                      Try again
                    </button>
                  )}
                  {recovery.canChangeUrl && (
                    <button
                      type="button"
                      className="button button-secondary"
                      data-testid="error-use-another-url-btn"
                      onClick={() => {
                        setErrorMessage(null);
                        setWebsiteInputValue("");
                        websiteUrlInputRef.current?.focus();
                      }}
                    >
                      Use another URL
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-button"
                    data-testid="error-report-issue-btn"
                    onClick={() => {
                      setFeedbackModalType("bug");
                      setShowFeedbackModal(true);
                    }}
                    style={{ fontSize: "13px", color: "#991b1b", marginLeft: "auto" }}
                  >
                    Report issue
                  </button>
                </div>
              </div>
            );
          })()}

          {statusMessage && (
            <div
              style={{
                marginBottom: "20px",
                padding: "14px 16px",
                borderRadius: "10px",
                background: "#f0fdf4",
                border: "1px solid #bbf7d0",
                color: "#166534",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              {statusMessage}
            </div>
          )}

          {isProcessing && crawlProgress.length > 0 && (
            <div
              data-testid="website-crawl-progress"
              style={{
                marginBottom: "20px",
                padding: "14px 16px",
                borderRadius: "12px",
                background: "#fcfbf7",
                border: "1px solid #e6e3da",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "13px", fontWeight: 700, color: "#111622" }}>
                <span>Scanning website...</span>
                <span>
                  {crawlProgress.filter((p) => p.status === "audited" || p.status === "failed").length} / {crawlProgress.length} pages
                </span>
              </div>
              {crawlProgress.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "12.5px",
                    color:
                      item.status === "failed"
                        ? "#b91c1c"
                        : item.status === "audited"
                        ? "#166534"
                        : "#3c4453",
                    padding: "4px 6px",
                    borderRadius: "6px",
                    background: item.status === "capturing" || item.status === "auditing" ? "#ffffff" : "transparent",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ display: "inline-flex", alignItems: "center" }}>
                      {item.status === "audited" ? (
                        <CheckIcon size={14} />
                      ) : item.status === "failed" ? (
                        <WarningIcon size={14} />
                      ) : item.status === "capturing" || item.status === "auditing" ? (
                        <SyncIcon size={14} />
                      ) : (
                        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#94a3b8", display: "inline-block" }} />
                      )}
                    </span>
                    <strong style={{ fontWeight: 500 }}>{item.title}</strong>
                    <span style={{ color: "#657082" }}>({item.route})</span>
                  </span>
                  <span>
                    {item.status === "audited" && typeof item.score === "number"
                      ? `Audited · ${item.score}/100`
                      : item.stageLabel}
                  </span>
                </div>
              ))}
            </div>
          )}

          {activeMethod === "upload" && (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const fileList = Array.from(e.dataTransfer.files ?? []);
                if (fileList.length > 1) {
                  void runUploadCollectionPipeline(fileList);
                } else if (fileList[0]) {
                  void runUploadPipeline(fileList[0]);
                }
              }}
              style={{
                border: "2px dashed #d5d1c5",
                borderRadius: "14px",
                padding: "40px 24px",
                textAlign: "center",
                background: "#fcfbf7",
              }}
            >
              <p style={{ margin: "0 0 10px 0", fontSize: "18px", fontWeight: 600, color: "#111622" }}>
                Drop One or More UI Screenshots (PNG, JPG, WEBP)
              </p>
              <p style={{ margin: "0 0 24px 0", fontSize: "14px", color: "#657082" }}>
                Maximum file size: 8 MB each. Select 2+ screens to unlock multi-page Design System Intelligence.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const fileList = Array.from(e.target.files ?? []);
                  if (fileList.length > 1) {
                    void runUploadCollectionPipeline(fileList);
                  } else if (fileList[0]) {
                    void runUploadPipeline(fileList[0]);
                  }
                  e.currentTarget.value = "";
                }}
                style={{ display: "none" }}
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  minHeight: "46px",
                  padding: "12px 28px",
                  borderRadius: "10px",
                  border: "none",
                  background: "#111622",
                  color: "#ffffff",
                  fontSize: "15px",
                  fontWeight: 600,
                  cursor: isProcessing ? "wait" : "pointer",
                  boxShadow: "0 4px 12px rgba(17, 22, 34, 0.14)",
                }}
              >
                {isProcessing ? "Auditing Design..." : "Choose Screenshot"}
              </button>
            </div>
          )}

          {activeMethod === "website" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runWebsitePipeline(websiteInputValue, viewport);
              }}
              style={{ display: "flex", flexDirection: "column", gap: "18px" }}
            >
              <div>
                <label
                  htmlFor="workspace-website-url"
                  style={{ display: "block", fontSize: "14px", fontWeight: 600, color: "#111622", marginBottom: "8px" }}
                >
                  Live Website URL
                </label>
                <input
                  ref={websiteUrlInputRef}
                  id="workspace-website-url"
                  type="url"
                  value={websiteInputValue}
                  onChange={(e) => setWebsiteInputValue(e.target.value)}
                  placeholder="https://example.com"
                  required
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "14px 16px",
                    borderRadius: "10px",
                    background: "#fcfbf7",
                    border: "1px solid #d5d1c5",
                    color: "#111622",
                    fontSize: "15px",
                  }}
                />
                <p style={{ margin: "6px 0 0 0", fontSize: "12.5px", color: "#657082" }}>
                  Scans full scrollable page plus up to 5 discovered internal pages.
                </p>
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {(Object.keys(WEBSITE_CAPTURE_VIEWPORTS) as WebsiteCaptureViewport[]).map((vp) => (
                  <button
                    key={vp}
                    type="button"
                    onClick={() => setViewport(vp)}
                    style={{
                      padding: "9px 16px",
                      borderRadius: "8px",
                      border: viewport === vp ? "1px solid #111622" : "1px solid #e6e3da",
                      background: viewport === vp ? "#111622" : "#ffffff",
                      color: viewport === vp ? "#ffffff" : "#3c4453",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {WEBSITE_CAPTURE_VIEWPORTS[vp].label} ({WEBSITE_CAPTURE_VIEWPORTS[vp].width}px)
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isProcessing}
                style={{
                  minHeight: "48px",
                  padding: "12px 24px",
                  borderRadius: "10px",
                  border: "none",
                  background: "#111622",
                  color: "#ffffff",
                  fontSize: "15px",
                  fontWeight: 600,
                  cursor: isProcessing ? "wait" : "pointer",
                  boxShadow: "0 4px 12px rgba(17, 22, 34, 0.14)",
                }}
              >
                {isProcessing ? "Capturing & Auditing..." : "Capture & Run UX Audit"}
              </button>
            </form>
          )}

          {activeMethod === "figma" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px", minWidth: 0 }}>
              {/* Two side-by-side Figma input options (stacks cleanly on mobile) */}
              <div
                role="radiogroup"
                aria-label="Figma Input Option"
                data-testid="figma-method-cards"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: "12px",
                }}
              >
                <div
                  role="radio"
                  aria-checked={figmaSubMethod === "oauth"}
                  tabIndex={0}
                  data-testid="figma-option-oauth"
                  onClick={() => {
                    setFigmaSubMethod("oauth");
                    setErrorMessage(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFigmaSubMethod("oauth");
                      setErrorMessage(null);
                    }
                  }}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "16px",
                    borderRadius: "12px",
                    border: figmaSubMethod === "oauth" ? "2px solid #111622" : "1px solid #e6e3da",
                    background: figmaSubMethod === "oauth" ? "#ffffff" : "#fcfbf7",
                    boxShadow:
                      figmaSubMethod === "oauth"
                        ? "0 4px 12px rgba(17, 22, 34, 0.06)"
                        : "none",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        marginBottom: "6px",
                      }}
                    >
                      <span style={{ fontSize: "15px", fontWeight: 600, color: "#111622" }}>
                        Figma Design
                      </span>
                      <span
                        style={{
                          fontSize: "11.5px",
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: "999px",
                          background: figmaConnected === true ? "#f0fdf4" : "#f7f5ed",
                          color: figmaConnected === true ? "#166534" : "#657082",
                          border:
                            figmaConnected === true
                              ? "1px solid #bbf7d0"
                              : "1px solid #e6e3da",
                        }}
                      >
                        {figmaConnected === true
                          ? "Figma Connected"
                          : figmaSubMethod === "oauth"
                          ? "Selected"
                          : "OAuth Link"}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: "13px", color: "#3c4453", lineHeight: 1.5 }}>
                      Connect your Figma account and import a design or frame link.
                    </p>
                  </div>
                </div>

                <div
                  role="radio"
                  aria-checked={figmaSubMethod === "plugin"}
                  tabIndex={0}
                  data-testid="figma-option-plugin"
                  onClick={() => {
                    setFigmaSubMethod("plugin");
                    setErrorMessage(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFigmaSubMethod("plugin");
                      setErrorMessage(null);
                    }
                  }}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "12px",
                    padding: "16px",
                    borderRadius: "12px",
                    border: figmaSubMethod === "plugin" ? "2px solid #111622" : "1px solid #e6e3da",
                    background: figmaSubMethod === "plugin" ? "#ffffff" : "#fcfbf7",
                    boxShadow:
                      figmaSubMethod === "plugin"
                        ? "0 4px 12px rgba(17, 22, 34, 0.06)"
                        : "none",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        marginBottom: "6px",
                      }}
                    >
                      <span style={{ fontSize: "15px", fontWeight: 600, color: "#111622" }}>
                        Gocara Plugin
                      </span>
                      <span
                        style={{
                          fontSize: "11.5px",
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: "999px",
                          background: figmaSubMethod === "plugin" ? "#111622" : "#f7f5ed",
                          color: figmaSubMethod === "plugin" ? "#ffffff" : "#657082",
                          border:
                            figmaSubMethod === "plugin"
                              ? "1px solid #111622"
                              : "1px solid #e6e3da",
                        }}
                      >
                        Desktop Plugin
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: "13px", color: "#3c4453", lineHeight: 1.5 }}>
                      Send a selected Figma frame directly to Gocara from the Figma desktop plugin.
                    </p>
                  </div>
                  <div>
                    <button
                      type="button"
                      data-testid="open-gocara-plugin-guide-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFigmaSubMethod("plugin");
                        setErrorMessage(null);
                        setShowPluginGuideModal(true);
                      }}
                      style={{
                        padding: "8px 14px",
                        borderRadius: "8px",
                        border: "1px solid #111622",
                        background: figmaSubMethod === "plugin" ? "#111622" : "#ffffff",
                        color: figmaSubMethod === "plugin" ? "#ffffff" : "#111622",
                        fontSize: "13px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Open Gocara Plugin Guide
                    </button>
                  </div>
                </div>
              </div>

              {figmaSubMethod === "oauth" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (figmaConnected !== true) return;
                    void runFigmaPipeline(figmaInputValue);
                  }}
                  style={{ display: "flex", flexDirection: "column", gap: "18px" }}
                >
              <div
                data-testid="figma-oauth-status-bar"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "12px",
                  padding: "12px 14px",
                  borderRadius: "10px",
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13.5px", color: "#111622" }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: "8px",
                        height: "8px",
                        borderRadius: "50%",
                        background: figmaConnected ? "#166534" : figmaConnected === false ? "#b45309" : "#94a3b8",
                        display: "inline-block",
                      }}
                    />
                    <span style={{ fontWeight: 600 }}>
                      {figmaConnected === true
                        ? `Figma Connected${figmaAccountLabel ? ` · ${figmaAccountLabel}` : ""}`
                        : figmaAuthState === "authorization-required"
                        ? "Figma authorization required"
                        : figmaConnected === false
                        ? "Figma not connected"
                        : "Checking Figma connection..."}
                    </span>
                  </div>
                  {figmaConnected === false && (
                    <span style={{ fontSize: "12.5px", color: "#657082" }}>
                      {figmaAuthState === "authorization-required"
                        ? "Your Figma authorization expired or was revoked. Reconnect Figma to continue."
                        : "Connect your Figma account before importing a frame."}
                    </span>
                  )}
                </div>

                {figmaConnected === true ? (
                  <button
                    type="button"
                    data-testid="disconnect-figma-btn"
                    disabled={figmaDisconnecting || isProcessing}
                    onClick={() => void handleDisconnectFigma()}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      border: "1px solid #e6e3da",
                      background: "#ffffff",
                      color: "#3c4453",
                      fontSize: "13px",
                      fontWeight: 500,
                      cursor: figmaDisconnecting ? "wait" : "pointer",
                    }}
                  >
                    {figmaDisconnecting ? "Disconnecting..." : "Disconnect"}
                  </button>
                ) : figmaConnected === false ? (
                  <button
                    type="button"
                    data-testid="connect-figma-btn"
                    disabled={isProcessing}
                    onClick={handleConnectFigma}
                    style={{
                      padding: "8px 16px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#111622",
                      color: "#ffffff",
                      fontSize: "13.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {figmaAuthState === "authorization-required" ? "Reconnect Figma" : "Connect Figma"}
                  </button>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="workspace-figma-url"
                  style={{ display: "block", fontSize: "14px", fontWeight: 600, color: "#111622", marginBottom: "8px" }}
                >
                  Figma File or Frame Link
                </label>
                <input
                  id="workspace-figma-url"
                  type="url"
                  value={figmaInputValue}
                  onChange={(e) => setFigmaInputValue(e.target.value)}
                  placeholder="https://www.figma.com/design/..."
                  required
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "14px 16px",
                    borderRadius: "10px",
                    background: "#fcfbf7",
                    border: "1px solid #d5d1c5",
                    color: "#111622",
                    fontSize: "15px",
                  }}
                />
                <p style={{ margin: "6px 0 0 0", fontSize: "12.5px", color: "#657082" }}>
                  {figmaConnected === true
                    ? "Your connected Figma account will read and import the linked frame."
                    : "Connect your Figma account first to enable Figma frame import."}
                </p>
                {figmaInspectInfo && (
                  <div
                    data-testid="figma-inspect-preview"
                    style={{
                      marginTop: "10px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      background: "#f0fdf4",
                      border: "1px solid #bbf7d0",
                      fontSize: "12.5px",
                      color: "#166534",
                    }}
                  >
                    <strong>Target Verified:</strong> {figmaInspectInfo.fileName}
                    {figmaInspectInfo.nodeName ? ` → ${figmaInspectInfo.nodeName}` : ""}
                    {figmaInspectInfo.nodeType ? ` (${figmaInspectInfo.nodeType})` : ""}
                    {figmaInspectInfo.dimensions ? ` · ${figmaInspectInfo.dimensions}` : ""}
                  </div>
                )}
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {figmaConnected === true && figmaInputValue.trim() && (
                  <button
                    type="button"
                    data-testid="inspect-figma-btn"
                    disabled={isInspectingFigma || isProcessing}
                    onClick={() => void handleInspectFigmaTarget()}
                    style={{
                      minHeight: "48px",
                      padding: "12px 16px",
                      borderRadius: "10px",
                      border: "1px solid #d5d1c5",
                      background: "#ffffff",
                      color: "#111622",
                      fontSize: "14px",
                      fontWeight: 600,
                      cursor: isInspectingFigma ? "wait" : "pointer",
                    }}
                  >
                    {isInspectingFigma ? "Checking Frame..." : "Inspect File / Frame"}
                  </button>
                )}

                <button
                  type="submit"
                  data-testid="import-figma-btn"
                  disabled={isProcessing || figmaConnected !== true}
                  style={{
                    flex: "1 1 220px",
                    minHeight: "48px",
                    padding: "12px 24px",
                    borderRadius: "10px",
                    border: "none",
                    background: "#111622",
                    color: "#ffffff",
                    fontSize: "15px",
                    fontWeight: 600,
                    opacity: figmaConnected !== true && !isProcessing ? 0.5 : 1,
                    cursor: isProcessing
                      ? "wait"
                      : figmaConnected !== true
                      ? "not-allowed"
                      : "pointer",
                    boxShadow: "0 4px 12px rgba(17, 22, 34, 0.14)",
                  }}
                >
                  {isProcessing ? "Importing & Auditing..." : "Import Frame & Audit"}
                </button>
              </div>
                </form>
              )}

              {figmaSubMethod === "plugin" && (
                <div
                  data-testid="figma-plugin-panel"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "16px",
                    minWidth: 0,
                    maxWidth: "100%",
                  }}
                >
                  {renderPluginTokenCard("panel")}

                  <div
                    style={{
                      padding: "16px 18px",
                      borderRadius: "12px",
                      background: "#ffffff",
                      border: "1px solid #e6e3da",
                      fontSize: "13px",
                      color: "#3c4453",
                      lineHeight: 1.6,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "8px",
                        marginBottom: "8px",
                      }}
                    >
                      <span style={{ fontWeight: 600, color: "#111622" }}>
                        How it works
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPluginGuideModal(true)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: "6px",
                          border: "1px solid #d5d1c5",
                          background: "#fcfbf7",
                          color: "#111622",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Open Gocara Plugin Guide
                      </button>
                    </div>
                    <ol style={{ margin: 0, paddingLeft: "20px", listStyleType: "decimal", display: "grid", gap: "4px" }}>
                      <li>Open the Gocara plugin in Figma Desktop.</li>
                      <li>Select a frame.</li>
                      <li>Send it to Gocara.</li>
                      <li>The audit opens automatically in Gocara.</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <BetaFeedbackModal
        isOpen={showFeedbackModal}
        onClose={() => setShowFeedbackModal(false)}
        initialType={feedbackModalType}
        route={`/projects/${project.id}`}
        workflowStep={activeMethod === "figma" && figmaSubMethod === "plugin" ? "figma-plugin" : activeMethod}
        projectId={isDemo ? undefined : project.id}
      />

      {showPluginGuideModal && (
        <div
          className="dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gocara-plugin-guide-title"
          data-testid="gocara-plugin-guide-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPluginGuideModal(false);
          }}
        >
          <div
            className="dialog"
            style={{
              maxWidth: "520px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              background: "#ffffff",
              borderRadius: "16px",
              border: "1px solid #e6e3da",
              padding: "24px",
              boxShadow: "0 20px 50px rgba(17, 22, 34, 0.16)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "16px" }}>
              <div>
                <h2 id="gocara-plugin-guide-title" style={{ margin: "0 0 4px 0", fontSize: "20px", fontWeight: 600, color: "#111622" }}>
                  Gocara Plugin Guide
                </h2>
                <p style={{ margin: 0, fontSize: "13.5px", color: "#3c4453", lineHeight: 1.5 }}>
                  Send a selected Figma frame directly to Gocara from the Figma desktop plugin.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close plugin guide"
                onClick={() => setShowPluginGuideModal(false)}
                style={{
                  border: "1px solid #e6e3da",
                  background: "#fcfbf7",
                  color: "#111622",
                  borderRadius: "8px",
                  width: "32px",
                  height: "32px",
                  fontSize: "16px",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                ×
              </button>
            </div>

            <ol
              style={{
                margin: "0 0 18px 0",
                paddingLeft: "20px",
                listStyleType: "decimal",
                display: "grid",
                gap: "8px",
                fontSize: "14px",
                color: "#111622",
                lineHeight: 1.55,
              }}
            >
              <li>Open the Gocara plugin in Figma Desktop.</li>
              <li>Select a frame.</li>
              <li>Send it to Gocara.</li>
              <li>The audit opens automatically in Gocara.</li>
            </ol>

            {renderPluginTokenCard("modal")}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setShowPluginGuideModal(false)}
                style={{
                  padding: "9px 18px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#111622",
                  color: "#ffffff",
                  fontSize: "13.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
