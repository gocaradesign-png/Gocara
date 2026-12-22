import type { AiProvider, AuditRequest, AuditResponse, AiProviderSelectionState } from "../ai/provider.ts";
import { analyzePngBytes } from "../audit/png-pixel-analyzer.ts";
import {
  buildEvidenceSnapshotFromFigmaFrame,
  type AuditEvidenceSnapshot,
} from "../audit/dual-axis-engine.ts";
import { canPerformAction, resolveProjectAccess } from "../collaboration/permissions.ts";
import type { GocaraDatabase } from "../db/database.ts";
import type { FigmaExtractedFrameData, FigmaExtractedNode } from "../domain/figma.ts";
import { MAX_SCREENSHOT_BYTES } from "../domain/design-input.ts";
import { ProjectService } from "../projects/service.ts";
import { isProjectAccessibleToUser } from "../projects/workspace-cookie.ts";
import { convertFigmaExtractedFrameToEditorDocument } from "./frame-converter.ts";
import { issuePluginBrowserHandoff } from "./plugin-handoff.ts";

export const MAX_PLUGIN_IMPORT_PAYLOAD_BYTES = 11 * 1024 * 1024;
export const MAX_PLUGIN_IMAGE_PERSIST_BYTES = 4_500_000;
export const MAX_PLUGIN_NODE_TREE_COUNT = 1500;
const PNG_MAGIC_BYTES = [137, 80, 78, 71, 13, 10, 26, 10] as const;

export interface FigmaPluginNodeInput {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  characters?: string;
  fills?: string[];
  strokes?: string[];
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
  depth?: number;
}

export interface FigmaPluginImportRequestPayload {
  source: "figma-plugin";
  projectId?: string;
  frameName: string;
  fileName?: string;
  fileKey?: string;
  pageName?: string;
  nodeId: string;
  width: number;
  height: number;
  backgroundColor?: string;
  nodeTree: FigmaPluginNodeInput[];
  imageBase64: string;
}

export class FigmaPluginImportError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "FigmaPluginImportError";
    this.status = status;
  }
}

export interface ExecuteFigmaPluginImportDeps {
  db: GocaraDatabase;
  user: { id: string; email: string; name: string };
  handoffOrigin?: string;
  aiSelection: {
    provider: AiProvider;
    state: AiProviderSelectionState;
    fallbackReason?: string;
  };
  validateAuditResponse: (
    response: AuditResponse,
    options: { projectId: string; inputIds: string[] },
  ) => AuditResponse;
}

export interface ExecuteFigmaPluginImportResult {
  ok: true;
  projectId: string;
  auditId: string;
  designInputId: string;
  auditUrl: string;
  handoffUrl: string;
  handoffExpiresAt: string;
  frameName: string;
  score: AuditResponse["score"];
  issuesCount: number;
}

function normalizeOptionalString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

function normalizeHexColor(raw: unknown, fallback?: string): string | undefined {
  if (typeof raw !== "string") return fallback;
  const clean = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      "#" +
      clean[1] +
      clean[1] +
      clean[2] +
      clean[2] +
      clean[3] +
      clean[3]
    ).toUpperCase();
  }
  if (/^#[0-9a-fA-F]{8}$/.test(clean)) return clean.slice(0, 7).toUpperCase();
  return fallback;
}

function normalizeHexArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const item of raw.slice(0, 6)) {
    const normalized = normalizeHexColor(item);
    if (normalized) result.push(normalized);
  }
  return result;
}

function finiteNumberOrUndefined(raw: unknown, min: number, max: number): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  if (raw < min || raw > max) return undefined;
  return raw;
}

function sanitizePngFileName(frameName: string): string {
  const safe = frameName
    .toLowerCase()
    .replaceAll(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${safe || "figma-frame"}.png`;
}

export function decodeValidatedPngBase64(rawImageBase64: string): {
  bytes: Uint8Array;
  normalizedBase64: string;
} {
  if (typeof rawImageBase64 !== "string" || !rawImageBase64.trim()) {
    throw new FigmaPluginImportError("Rendered frame image (imageBase64) is required.", 400);
  }

  let base64Body = rawImageBase64.trim();
  const dataUrlMatch = base64Body.match(/^data:image\/png;base64,(.+)$/i);
  if (dataUrlMatch) {
    base64Body = dataUrlMatch[1] ?? "";
  } else if (/^data:/i.test(base64Body)) {
    throw new FigmaPluginImportError("Only PNG image exports are supported from the Figma plugin.", 415);
  }

  base64Body = base64Body.replaceAll(/\s+/g, "");
  if (!base64Body || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Body)) {
    throw new FigmaPluginImportError("Frame imageBase64 must be valid base64 PNG data.", 400);
  }

  const estimatedBytes = Math.ceil((base64Body.length * 3) / 4);
  if (estimatedBytes > MAX_SCREENSHOT_BYTES) {
    throw new FigmaPluginImportError("Rendered frame PNG exceeds the 8 MB maximum limit.", 413);
  }

  const decoded = Buffer.from(base64Body, "base64");
  const bytes = new Uint8Array(decoded.buffer, decoded.byteOffset, decoded.byteLength);

  if (bytes.byteLength === 0) {
    throw new FigmaPluginImportError("Rendered frame PNG is empty.", 400);
  }
  if (bytes.byteLength > MAX_SCREENSHOT_BYTES) {
    throw new FigmaPluginImportError("Rendered frame PNG exceeds the 8 MB maximum limit.", 413);
  }
  if (
    bytes.byteLength < PNG_MAGIC_BYTES.length ||
    !PNG_MAGIC_BYTES.every((magic, idx) => bytes[idx] === magic)
  ) {
    throw new FigmaPluginImportError("Uploaded image bytes are not a valid PNG file.", 415);
  }

  return { bytes, normalizedBase64: base64Body };
}

export function validateAndNormalizeFigmaPluginPayload(raw: unknown): {
  payload: FigmaPluginImportRequestPayload;
  figmaFrame: FigmaExtractedFrameData;
  imageBytes: Uint8Array;
  normalizedBase64: string;
} {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new FigmaPluginImportError("Invalid JSON payload for Figma plugin import.", 400);
  }

  const obj = raw as Record<string, unknown>;
  if (obj.source !== "figma-plugin") {
    throw new FigmaPluginImportError("Invalid import source; expected 'figma-plugin'.", 400);
  }

  const frameName = normalizeOptionalString(obj.frameName, 200);
  if (!frameName) {
    throw new FigmaPluginImportError("Selected Figma frameName is required.", 400);
  }

  const nodeId = normalizeOptionalString(obj.nodeId, 128);
  if (!nodeId) {
    throw new FigmaPluginImportError("Selected Figma nodeId is required.", 400);
  }

  const width = finiteNumberOrUndefined(obj.width, 10, 20_000);
  const height = finiteNumberOrUndefined(obj.height, 10, 20_000);
  if (width === undefined || height === undefined) {
    throw new FigmaPluginImportError("Valid frame width and height (10–20000) are required.", 400);
  }

  if (!Array.isArray(obj.nodeTree) || obj.nodeTree.length === 0) {
    throw new FigmaPluginImportError("A non-empty Figma nodeTree is required.", 400);
  }
  if (obj.nodeTree.length > MAX_PLUGIN_NODE_TREE_COUNT) {
    throw new FigmaPluginImportError(
      `Selected frame exceeds ${MAX_PLUGIN_NODE_TREE_COUNT} extracted layers. Select a smaller frame or component.`,
      413,
    );
  }

  const fileName = normalizeOptionalString(obj.fileName, 200) ?? "Figma Design";
  const fileKey =
    normalizeOptionalString(obj.fileKey, 128) ??
    `plugin-${nodeId.replaceAll(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32)}`;
  const pageName = normalizeOptionalString(obj.pageName, 200);
  const projectId = normalizeOptionalString(obj.projectId, 200);
  const backgroundColor = normalizeHexColor(obj.backgroundColor, "#FFFFFF") ?? "#FFFFFF";

  const nodes: FigmaExtractedNode[] = [];
  for (let i = 0; i < obj.nodeTree.length; i += 1) {
    const entry = obj.nodeTree[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new FigmaPluginImportError(`Invalid nodeTree entry at index ${i}.`, 400);
    }
    const item = entry as Record<string, unknown>;
    const entryId = normalizeOptionalString(item.nodeId, 128);
    const entryName = normalizeOptionalString(item.nodeName, 200) ?? "Layer";
    const entryType = normalizeOptionalString(item.nodeType, 64);

    if (!entryId || !entryType) {
      throw new FigmaPluginImportError(`nodeTree entry at index ${i} must include nodeId and nodeType.`, 400);
    }
    if (
      typeof item.x !== "number" ||
      !Number.isFinite(item.x) ||
      typeof item.y !== "number" ||
      !Number.isFinite(item.y) ||
      typeof item.width !== "number" ||
      !Number.isFinite(item.width) ||
      item.width < 0 ||
      typeof item.height !== "number" ||
      !Number.isFinite(item.height) ||
      item.height < 0
    ) {
      throw new FigmaPluginImportError(`nodeTree entry '${entryId}' has invalid coordinates or size.`, 400);
    }

    const align =
      item.textAlignHorizontal === "LEFT" ||
      item.textAlignHorizontal === "CENTER" ||
      item.textAlignHorizontal === "RIGHT"
        ? item.textAlignHorizontal
        : undefined;

    const extractedNode: FigmaExtractedNode = {
      nodeId: entryId,
      nodeName: entryName,
      nodeType: entryType,
      fills: normalizeHexArray(item.fills),
      strokes: normalizeHexArray(item.strokes),
      x: Math.round(item.x),
      y: Math.round(item.y),
      width: Math.max(1, Math.round(item.width)),
      height: Math.max(1, Math.round(item.height)),
      depth:
        typeof item.depth === "number" && Number.isFinite(item.depth) && item.depth >= 0
          ? Math.min(20, Math.round(item.depth))
          : 0,
      ...(typeof item.characters === "string" ? { characters: item.characters.slice(0, 4000) } : {}),
      ...(typeof item.fontSize === "number" && Number.isFinite(item.fontSize) && item.fontSize > 0
        ? { fontSize: item.fontSize }
        : {}),
      ...(typeof item.fontWeight === "number" && Number.isFinite(item.fontWeight) && item.fontWeight > 0
        ? { fontWeight: item.fontWeight }
        : {}),
      ...(typeof item.lineHeight === "number" && Number.isFinite(item.lineHeight) && item.lineHeight > 0
        ? { lineHeight: item.lineHeight }
        : {}),
      ...(align ? { textAlignHorizontal: align } : {}),
      ...(typeof item.isImageAsset === "boolean" ? { isImageAsset: item.isImageAsset } : {}),
      ...(typeof item.cornerRadius === "number" && Number.isFinite(item.cornerRadius) && item.cornerRadius >= 0
        ? { cornerRadius: Math.round(item.cornerRadius) }
        : {}),
      ...(typeof item.layoutMode === "string" && item.layoutMode.trim()
        ? { layoutMode: item.layoutMode.trim().slice(0, 32) }
        : {}),
      ...(typeof item.itemSpacing === "number" && Number.isFinite(item.itemSpacing) && item.itemSpacing >= 0
        ? { itemSpacing: Math.round(item.itemSpacing) }
        : {}),
      ...(typeof item.paddingTop === "number" && Number.isFinite(item.paddingTop) && item.paddingTop >= 0
        ? { paddingTop: Math.round(item.paddingTop) }
        : {}),
      ...(typeof item.paddingRight === "number" && Number.isFinite(item.paddingRight) && item.paddingRight >= 0
        ? { paddingRight: Math.round(item.paddingRight) }
        : {}),
      ...(typeof item.paddingBottom === "number" && Number.isFinite(item.paddingBottom) && item.paddingBottom >= 0
        ? { paddingBottom: Math.round(item.paddingBottom) }
        : {}),
      ...(typeof item.paddingLeft === "number" && Number.isFinite(item.paddingLeft) && item.paddingLeft >= 0
        ? { paddingLeft: Math.round(item.paddingLeft) }
        : {}),
      ...(normalizeOptionalString(item.parentId, 128)
        ? { parentId: normalizeOptionalString(item.parentId, 128) }
        : {}),
    };
    nodes.push(extractedNode);
  }

  const rawImageBase64 = typeof obj.imageBase64 === "string" ? obj.imageBase64 : "";
  const { bytes: imageBytes, normalizedBase64 } = decodeValidatedPngBase64(rawImageBase64);

  const figmaFrame: FigmaExtractedFrameData = {
    fileKey,
    fileName,
    ...(pageName ? { pageName } : {}),
    rootNodeId: nodeId,
    rootNodeName: frameName,
    width: Math.round(width),
    height: Math.round(height),
    backgroundColor,
    nodes,
  };

  return {
    payload: {
      source: "figma-plugin",
      ...(projectId ? { projectId } : {}),
      frameName,
      fileName,
      fileKey,
      ...(pageName ? { pageName } : {}),
      nodeId,
      width: Math.round(width),
      height: Math.round(height),
      backgroundColor,
      nodeTree: obj.nodeTree as FigmaPluginNodeInput[],
      imageBase64: normalizedBase64,
    },
    figmaFrame,
    imageBytes,
    normalizedBase64,
  };
}

export async function executeFigmaPluginImport(
  rawPayload: unknown,
  deps: ExecuteFigmaPluginImportDeps,
): Promise<ExecuteFigmaPluginImportResult> {
  const { db, user, aiSelection, validateAuditResponse } = deps;
  const { payload, figmaFrame, imageBytes, normalizedBase64 } =
    validateAndNormalizeFigmaPluginPayload(rawPayload);

  await db.init();
  const projectService = new ProjectService(db);
  const now = new Date().toISOString();

  let projectId = payload.projectId;
  if (projectId) {
    const existing = await db.projects.findById(projectId);
    if (!existing) {
      throw new FigmaPluginImportError("Target project was not found.", 404);
    }
    const isOwner = isProjectAccessibleToUser(existing, user.id);
    if (!isOwner) {
      const access = await resolveProjectAccess(db, projectId, { id: user.id, email: user.email });
      if (!access.allowed || !access.role || !canPerformAction(access.role, "editDesign")) {
        throw new FigmaPluginImportError("You do not have permission to import into this project.", 403);
      }
    }
  } else {
    const inferredType = figmaFrame.width <= 520 ? "MOBILE APP" : "WEBSITE";
    const createdProject = await projectService.createProject({
      name: payload.frameName,
      type: inferredType,
      description: `Imported directly from Figma Plugin (${payload.fileName ?? "Figma"} · ${payload.frameName}).`,
      ownerId: user.id,
      tags: ["figma-plugin"],
    });
    projectId = createdProject.id;
  }

  const fileName = sanitizePngFileName(payload.frameName);
  const pngAnalysis = analyzePngBytes(imageBytes, {
    projectId,
    sourceLabel: fileName,
  });

  const figmaEvidence = buildEvidenceSnapshotFromFigmaFrame(figmaFrame);
  const evidenceSnapshot: AuditEvidenceSnapshot = {
    ...figmaEvidence,
    colorDistribution:
      figmaEvidence.colorDistribution.length > 0
        ? figmaEvidence.colorDistribution
        : pngAnalysis.colorDistribution.map((c) => ({
            hex: c.hex,
            coveragePercent: c.coveragePercent,
            saturation: c.saturation,
            luminance: c.luminance,
          })),
  };

  const persistedInputId = `inp-${projectId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const auditRequest: AuditRequest = {
    projectId,
    image: {
      fileName,
      mimeType: "image/png",
      sizeBytes: imageBytes.byteLength,
      bytes: imageBytes,
    },
    evidenceSnapshot,
    inputs: [
      {
        id: persistedInputId,
        projectId,
        kind: "screenshot",
        status: "ready",
        createdAt: now,
        source: "figma-capture",
        figma: {
          fileKey: figmaFrame.fileKey,
          nodeId: figmaFrame.rootNodeId,
          connectionState: "connected",
        },
        capture: { capturedAt: now },
        file: {
          name: fileName,
          mimeType: "image/png",
          sizeBytes: imageBytes.byteLength,
        },
      },
    ],
  };

  const rawAuditResult = await aiSelection.provider.audit(auditRequest);
  const validatedResult = validateAuditResponse(rawAuditResult, {
    projectId,
    inputIds: [persistedInputId],
  });

  let finalAuditId = validatedResult.audit.id;
  const existingAuditWithSameId = await db.audits.findById(finalAuditId);
  if (existingAuditWithSameId) {
    finalAuditId = `${finalAuditId}-${Date.now().toString(36)}`;
  }

  const editorDoc = convertFigmaExtractedFrameToEditorDocument(figmaFrame, {
    sourceDesignInputId: persistedInputId,
  });

  const persistedImageDataUrl =
    imageBytes.byteLength <= MAX_PLUGIN_IMAGE_PERSIST_BYTES
      ? `data:image/png;base64,${normalizedBase64}`
      : undefined;

  await db.designInputs.create({
    id: persistedInputId,
    projectId,
    kind: "figma",
    status: "ready",
    createdAt: now,
    source: "figma-capture",
    file: {
      name: fileName,
      mimeType: "image/png",
      sizeBytes: imageBytes.byteLength,
    },
    figma: {
      fileKey: figmaFrame.fileKey,
      nodeId: figmaFrame.rootNodeId,
      connectionState: "connected",
      source: "figma-plugin",
      fileName: figmaFrame.fileName,
      ...(figmaFrame.pageName ? { pageName: figmaFrame.pageName } : {}),
      rootNodeName: figmaFrame.rootNodeName,
      width: figmaFrame.width,
      height: figmaFrame.height,
      backgroundColor: figmaFrame.backgroundColor,
      figmaFrame,
      ...(persistedImageDataUrl ? { imageDataUrl: persistedImageDataUrl } : {}),
    },
  });

  await db.versions.saveEditorDocument({
    id: editorDoc.id,
    projectId,
    width: editorDoc.width,
    height: editorDoc.height,
    backgroundColor: editorDoc.backgroundColor,
    elements: editorDoc.elements,
    sourceDesignInputId: persistedInputId,
    updatedAt: now,
  });

  const persistedIssues = validatedResult.issues.map((issue, index) => ({
    id: existingAuditWithSameId ? `${issue.id}-${finalAuditId}-${index}` : issue.id,
    auditId: finalAuditId,
    category: issue.category,
    severity: issue.severity,
    title: issue.title,
    summary: issue.summary,
    problem: issue.problem,
    whyItMatters: issue.whyItMatters,
    ...(issue.evidence ? { evidence: issue.evidence } : {}),
    createdAt: issue.createdAt || now,
  }));

  await db.audits.create({
    id: finalAuditId,
    projectId,
    inputIds: [persistedInputId],
    inputSource: "figma-capture",
    userId: user.id,
    status: validatedResult.audit.status,
    score: validatedResult.score,
    issueIds: persistedIssues.map((issue) => issue.id),
    recommendationIds: validatedResult.recommendations.map((rec) => rec.id),
    provider: aiSelection.provider.id,
    createdAt: now,
    completedAt: new Date().toISOString(),
  });

  if (persistedIssues.length > 0) {
    await db.audits.saveIssues(persistedIssues);
  }

  const handoff = await issuePluginBrowserHandoff(db, {
    userId: user.id,
    projectId,
    auditId: finalAuditId,
    origin: deps.handoffOrigin,
  });

  return {
    ok: true,
    projectId,
    auditId: finalAuditId,
    designInputId: persistedInputId,
    auditUrl: `/projects/${encodeURIComponent(projectId)}?auditId=${encodeURIComponent(finalAuditId)}`,
    handoffUrl: handoff.handoffUrl,
    handoffExpiresAt: handoff.handoffExpiresAt,
    frameName: figmaFrame.rootNodeName,
    score: validatedResult.score,
    issuesCount: persistedIssues.length,
  };
}
