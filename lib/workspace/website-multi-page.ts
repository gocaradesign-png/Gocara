import type { AuditIssue, DualAxisScoreSummary } from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
import {
  createDesignSnapshot,
  type DesignArtifactSnapshot,
  type DesignValidationReport,
  type DualPaneFixItem,
} from "./dual-pane-helpers.ts";

export type WebsitePageScanStatus =
  | "pending"
  | "capturing"
  | "auditing"
  | "audited"
  | "failed";

export interface WebsiteCrawlProgressItem {
  id: string;
  url: string;
  route: string;
  title: string;
  status: WebsitePageScanStatus;
  stageLabel: string;
  score?: number;
  errorMessage?: string;
}

export interface WebsitePageAuditEntry {
  id: string;
  url: string;
  route: string;
  title: string;
  status: "audited" | "failed";
  errorMessage?: string;
  screenshotUrl?: string | null;
  sourceLabel?: string;
  baselineScore: number;
  baselineDualAxis?: DualAxisScoreSummary;
  initialDocument: EditorDocument;
  originalDesign: DesignArtifactSnapshot;
  updatedDesign: DesignArtifactSnapshot;
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  fixes: DualPaneFixItem[];
  auditIssues: AuditIssue[];
  canLiveRedesign: boolean;
  isApproved: boolean;
  approvedAt: string | null;
}

export function derivePageLabel(route: string, rawTitle?: string): string {
  const cleanTitle = rawTitle?.replace(/\s+/g, " ").trim();
  const cleanRoute = route || "/";
  if (cleanTitle && cleanTitle.length <= 28 && !cleanTitle.includes("|") && !cleanTitle.includes("—")) {
    return cleanTitle;
  }
  if (cleanRoute === "/") return "Home";
  const lastSegment = cleanRoute.split("/").filter(Boolean).pop() ?? "Page";
  return lastSegment
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function createAuditedWebsitePageEntry(params: {
  url: string;
  route: string;
  title?: string;
  projectName: string;
  screenshotUrl: string;
  sourceLabel: string;
  baselineScore: number;
  baselineDualAxis?: DualAxisScoreSummary;
  initialDocument: EditorDocument;
  fixes: DualPaneFixItem[];
  auditIssues: AuditIssue[];
  canLiveRedesign: boolean;
}): WebsitePageAuditEntry {
  const original = createDesignSnapshot(params.initialDocument, params.projectName, [], [], 0);
  const updated = createDesignSnapshot(params.initialDocument, params.projectName, [], [], 0);
  return {
    id: params.url,
    url: params.url,
    route: params.route,
    title: derivePageLabel(params.route, params.title),
    status: "audited",
    screenshotUrl: params.screenshotUrl,
    sourceLabel: params.sourceLabel,
    baselineScore: params.baselineScore,
    ...(params.baselineDualAxis ? { baselineDualAxis: params.baselineDualAxis } : {}),
    initialDocument: params.initialDocument,
    originalDesign: original,
    updatedDesign: updated,
    approvedDesign: null,
    validationReport: null,
    fixes: params.fixes,
    auditIssues: params.auditIssues,
    canLiveRedesign: params.canLiveRedesign,
    isApproved: false,
    approvedAt: null,
  };
}

export function createFailedWebsitePageEntry(params: {
  url: string;
  route: string;
  title?: string;
  errorMessage: string;
  projectName: string;
}): WebsitePageAuditEntry {
  const emptyDoc: EditorDocument = {
    id: `failed-doc-${encodeURIComponent(params.route)}`,
    width: 1440,
    height: 900,
    backgroundColor: "#fcfbf7",
    elements: [],
  };
  const emptySnapshot = createDesignSnapshot(emptyDoc, params.projectName, [], [], 0);
  return {
    id: params.url,
    url: params.url,
    route: params.route,
    title: derivePageLabel(params.route, params.title),
    status: "failed",
    errorMessage: params.errorMessage,
    screenshotUrl: null,
    baselineScore: 0,
    initialDocument: emptyDoc,
    originalDesign: emptySnapshot,
    updatedDesign: emptySnapshot,
    approvedDesign: null,
    validationReport: null,
    fixes: [],
    auditIssues: [],
    canLiveRedesign: false,
    isApproved: false,
    approvedAt: null,
  };
}

/**
 * Returns the effective UX score of an audited page (validated score if validated, else baseline).
 */
export function getPageEffectiveScore(page: WebsitePageAuditEntry): number | null {
  if (page.status !== "audited") return null;
  return page.validationReport ? page.validationReport.validatedScore : page.baselineScore;
}

/**
 * Deterministic Website UX Score computed across successfully audited pages only.
 * Failed pages never alter or dilute the score.
 */
export function computeOverallWebsiteScore(pages: WebsitePageAuditEntry[]): number | null {
  const scores = pages
    .map(getPageEffectiveScore)
    .filter((score): score is number => typeof score === "number");
  if (scores.length === 0) return null;
  const sum = scores.reduce((acc, s) => acc + s, 0);
  return Math.round(sum / scores.length);
}
