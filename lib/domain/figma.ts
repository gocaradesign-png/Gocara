import type { ScreenshotMimeType } from "./design-input";

export type FigmaInputStatus = "valid" | "invalid";

export type FigmaConnectionState = "not-connected" | "connected";

/**
 * Truthful state of the server side Figma integration. "not_configured" means no usable
 * credential exists, never that Figma is working.
 */
export type FigmaIntegrationState = "not_configured" | "configured" | "failed" | "unavailable";

export interface FigmaProviderCapabilities {
  canInspectFile: boolean;
  canInspectNode: boolean;
  canImportDesign: boolean;
}

/** Safe status payload. It never contains a credential or any other secret. */
export interface FigmaIntegrationStatus {
  state: FigmaIntegrationState;
  configured: boolean;
  providerId: string;
  capabilities: FigmaProviderCapabilities;
  fallbackReason?: string;
}

/** Minimal, safe description of a Figma file. Signed asset URLs are never included. */
export interface FigmaFileSummary {
  fileKey: string;
  name: string;
  lastModified?: string;
  version?: string;
  editorType?: string;
  linkAccess?: string;
}

/** Minimal, safe description of a single Figma node. */
export interface FigmaNodeSummary {
  nodeId: string;
  name: string;
  type: string;
  visible?: boolean;
  width?: number;
  height?: number;
}

export interface FigmaExtractedNode {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  characters?: string;
  fills: string[];
  strokes: string[];
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: number;
  textAlignHorizontal?: "LEFT" | "CENTER" | "RIGHT";
  isImageAsset?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  cornerRadius?: number;
  layoutMode?: string;
  itemSpacing?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  parentId?: string;
  depth: number;
}

export interface FigmaExtractedFrameData {
  fileKey: string;
  fileName: string;
  pageName?: string;
  rootNodeId: string;
  rootNodeName: string;
  width: number;
  height: number;
  backgroundColor: string;
  nodes: FigmaExtractedNode[];
}

export interface FigmaInspectionResult {
  file: FigmaFileSummary;
  node?: FigmaNodeSummary;
}

/** Rendered design representation. Reserved for the later import step. */
export interface FigmaDesignImage {
  fileName: string;
  mimeType: ScreenshotMimeType;
  bytes: Uint8Array;
  width?: number;
  height?: number;
}

/**
 * The typed result of a Figma import. It is the clean boundary between the Figma provider
 * and everything downstream: it carries the reference, the rendered image bytes and the
 * source metadata needed by the next integration step.
 */
export interface FigmaImportedImage extends FigmaDesignImage {
  source: "figma";
  /** The Figma link exactly as the user supplied it. */
  originalUrl: string;
  /** The canonical Figma link that was imported. */
  normalizedUrl: string;
  fileKey: string;
  /** The node that was actually rendered. */
  nodeId: string;
  /** The node the user asked for, when a node id was supplied. */
  requestedNodeId?: string;
  sizeBytes: number;
  file: { name: string; lastModified?: string; version?: string };
  importedAt: string;
  extractedFrame?: FigmaExtractedFrameData;
}

export const MAX_FIGMA_URL_LENGTH = 2048;

// Figma serves design files under these path segments, always followed by the file key.
const FIGMA_FILE_PATH_SEGMENTS = new Set(["design", "file", "proto", "board", "slides"]);

// File keys are opaque alphanumeric identifiers. The length window stays wide enough for
// community files and branch keys without accepting arbitrary path text.
const FIGMA_FILE_KEY_PATTERN = /^[A-Za-z0-9]{8,128}$/;

// Legacy node ids appear as "1:2" in the API and "1-2" in share links.
const FIGMA_NUMERIC_NODE_ID_PATTERN = /^(\d+)[:-](\d+)$/;

// Newer files can use UUID style node ids.
const FIGMA_UUID_NODE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FIGMA_CANONICAL_ORIGIN = "https://www.figma.com";

export interface FigmaFileReference {
  /** The link exactly as the user supplied it. */
  originalUrl: string;
  /** A canonical https Figma link that points at the same file and node. */
  normalizedUrl: string;
  fileKey: string;
  /** Canonical node id, using the "1:2" form the Figma API expects. */
  nodeId?: string;
}

export interface FigmaInputValidationError {
  originalUrl: string;
  status: "invalid";
  errorMessage: string;
}

export type FigmaInputValidation = ({ status: "valid" } & FigmaFileReference) | FigmaInputValidationError;

function invalidReference(originalUrl: string, errorMessage: string): FigmaInputValidation {
  return { originalUrl, status: "invalid", errorMessage };
}

function decodeSegment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isFigmaFileKey(value: string): boolean {
  return FIGMA_FILE_KEY_PATTERN.test(value);
}

/**
 * Normalizes a Figma node id to the canonical "1:2" form. Share links use "1-2" and
 * newer files can use UUID style ids. Returns null when the value is not a node id.
 */
export function normalizeFigmaNodeId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const numeric = FIGMA_NUMERIC_NODE_ID_PATTERN.exec(trimmed);
  if (numeric) return `${numeric[1]}:${numeric[2]}`;
  if (FIGMA_UUID_NODE_ID_PATTERN.test(trimmed)) return trimmed;
  return null;
}

/** Converts a canonical node id back into the hyphenated form used inside Figma links. */
export function formatFigmaNodeIdForUrl(nodeId: string): string {
  return nodeId.replace(":", "-");
}

function buildNormalizedFigmaUrl(fileType: string, fileKey: string, nodeId?: string): string {
  const base = `${FIGMA_CANONICAL_ORIGIN}/${fileType}/${fileKey}`;
  return nodeId ? `${base}?node-id=${encodeURIComponent(formatFigmaNodeIdForUrl(nodeId))}` : base;
}

/**
 * Validates and normalizes a Figma design link. Only figma.com design links are accepted,
 * so an unrelated external URL can never be stored as a Figma design input.
 */
export function parseFigmaUrl(value: string): FigmaInputValidation {
  const originalUrl = value.trim();
  if (!originalUrl) return invalidReference(originalUrl, "Enter a Figma file link to continue.");
  if (originalUrl.length > MAX_FIGMA_URL_LENGTH) {
    return invalidReference(originalUrl, "This Figma link is too long to use.");
  }

  const candidate = /^https?:\/\//i.test(originalUrl) ? originalUrl : `https://${originalUrl}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return invalidReference(originalUrl, "This does not look like a valid Figma file link.");
  }

  if (url.protocol !== "https:") {
    return invalidReference(originalUrl, "Figma links must start with https://.");
  }
  if (url.username || url.password) {
    return invalidReference(originalUrl, "Figma links cannot contain sign-in details.");
  }
  if (url.port && url.port !== "443") {
    return invalidReference(originalUrl, "Figma links must use the standard https port.");
  }

  const hostname = url.hostname.toLowerCase();
  if (hostname !== "figma.com" && !hostname.endsWith(".figma.com")) {
    return invalidReference(originalUrl, "Enter a link that points to figma.com. Gocara only accepts Figma file links.");
  }

  const segments = url.pathname.split("/").filter(Boolean).map(decodeSegment);
  let fileType: string | undefined;
  let fileKey: string | undefined;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const candidateType = segments[index]!.toLowerCase();
    if (!FIGMA_FILE_PATH_SEGMENTS.has(candidateType)) continue;
    const candidateKey = segments[index + 1]!;
    if (!isFigmaFileKey(candidateKey)) continue;
    fileType = candidateType;
    fileKey = candidateKey;
    break;
  }
  if (!fileType || !fileKey) {
    return invalidReference(originalUrl, "This Figma link does not point to a design file. Paste a link that contains /design/, /file/, /proto/, /board/, or /slides/ followed by a file key.");
  }

  const nodeIdValue = url.searchParams.get("node-id");
  let nodeId: string | undefined;
  if (nodeIdValue !== null && nodeIdValue.trim()) {
    const normalizedNodeId = normalizeFigmaNodeId(nodeIdValue);
    if (!normalizedNodeId) {
      return invalidReference(originalUrl, "The node ID in this Figma link is not a valid node reference.");
    }
    nodeId = normalizedNodeId;
  }

  return {
    status: "valid",
    originalUrl,
    normalizedUrl: buildNormalizedFigmaUrl(fileType, fileKey, nodeId),
    fileKey,
    ...(nodeId ? { nodeId } : {}),
  };
}

export type FigmaSyncStatus =
  | "not-connected"
  | "ready"
  | "syncing"
  | "synced"
  | "failed"
  | "stale"
  | "authorization-required";

export interface FigmaSyncRecord {
  id: string;
  projectId: string;
  userId: string;
  versionNumber: number;
  versionLabel: string;
  approvedSnapshotId: string;
  approvedRevision: number;
  approvedDesignHash: string;
  fileKey: string;
  nodeId?: string;
  frameName?: string;
  syncCode: string;
  deepLinkUrl: string | null;
  webUrl: string | null;
  mutationCount: number;
  status: "synced" | "failed";
  errorMessage?: string;
  idempotencyKey: string;
  syncedAt: string;
  expiresAt: string;
}

export interface FigmaSyncStatusSnapshot {
  status: FigmaSyncStatus;
  eligible: boolean;
  reason?: string;
  fileKey?: string;
  nodeId?: string;
  lastSyncedVersion?: number;
  lastSyncedLabel?: string;
  currentApprovedRevision?: number;
  lastSyncedAt?: string;
  latestRecord?: FigmaSyncRecord;
  history: FigmaSyncRecord[];
}
