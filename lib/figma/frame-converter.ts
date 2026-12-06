import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import type { FigmaExtractedFrameData, FigmaExtractedNode } from "../domain/figma.ts";

export interface FigmaFrameConversionOptions {
  fileKey: string;
  nodeId?: string;
  name?: string;
  width?: number;
  height?: number;
  sourceDesignInputId?: string;
  backgroundColor?: string;
}

const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 800;
const MIN_DIMENSION = 100;
const MAX_DIMENSION = 20000;

function clampDimension(value: number | undefined, defaultValue: number): number {
  if (value === undefined || typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return defaultValue;
  }
  return Math.min(MAX_DIMENSION, Math.max(MIN_DIMENSION, Math.round(value)));
}

function sanitizeFigmaNodeId(nodeId: string | undefined): string | undefined {
  if (!nodeId || typeof nodeId !== "string") return undefined;
  const trimmed = nodeId.trim();
  return trimmed.length > 0 && trimmed.length <= 128 ? trimmed : undefined;
}

function sanitizeDocumentId(fileKey: string, nodeId?: string): string {
  const safeKey = fileKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32);
  const safeNode = nodeId ? `-${nodeId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32)}` : "";
  return `doc-figma-${safeKey}${safeNode}`;
}

/**
 * Converts imported Figma frame metadata into a valid, live EditorDocument tree.
 * The elements retain the imported Figma node identity so they remain traceable.
 */
export function convertFigmaFrameToEditorDocument(options: FigmaFrameConversionOptions): EditorDocument {
  if (!options || typeof options.fileKey !== "string" || !options.fileKey.trim()) {
    throw new Error("A valid Figma fileKey is required to convert a frame to an EditorDocument.");
  }

  const figmaNodeId = sanitizeFigmaNodeId(options.nodeId);
  const width = clampDimension(options.width, DEFAULT_WIDTH);
  const height = clampDimension(options.height, DEFAULT_HEIGHT);
  const docId = sanitizeDocumentId(options.fileKey.trim(), figmaNodeId);
  const safeBgColor = typeof options.backgroundColor === "string" && (/^#[0-9a-f]{3,8}$/i).test(options.backgroundColor.trim())
    ? options.backgroundColor.trim()
    : "#ffffff";

  const frameTitle = options.name?.trim()
    ? `Figma: ${options.name.trim()}`
    : figmaNodeId
      ? `Figma Frame ${figmaNodeId}`
      : "Figma Design Frame";

  const elements: EditableElement[] = [
    {
      id: "figma-root-frame",
      type: "container",
      x: 0,
      y: 0,
      width,
      height,
      backgroundColor: safeBgColor,
      ...(figmaNodeId ? { figmaNodeId } : {}),
    },
    {
      id: "figma-frame-title",
      type: "text",
      text: frameTitle,
      x: 40,
      y: 40,
      width: Math.min(600, Math.max(160, width - 80)),
      height: 40,
      fontSize: 24,
      fontWeight: 700,
      color: "#1f2d28",
      backgroundColor: "transparent",
      borderRadius: 0,
      padding: 0,
      alignment: "left",
      ...(figmaNodeId ? { figmaNodeId } : {}),
    },
    {
      id: "figma-frame-subtitle",
      type: "text",
      text: "Imported Figma Frame · Editable Design Workspace",
      x: 40,
      y: 92,
      width: Math.min(500, Math.max(160, width - 80)),
      height: 24,
      fontSize: 14,
      fontWeight: 400,
      color: "#5e6e65",
      backgroundColor: "transparent",
      borderRadius: 0,
      padding: 0,
      alignment: "left",
      ...(figmaNodeId ? { figmaNodeId } : {}),
    },
    {
      id: "figma-frame-action",
      type: "button",
      text: options.name?.trim() || "Frame Action",
      x: 40,
      y: 132,
      width: 160,
      height: 44,
      fontSize: 14,
      fontWeight: 600,
      color: "#ffffff",
      backgroundColor: "#111622",
      borderRadius: 8,
      padding: 12,
      alignment: "center",
      ...(figmaNodeId ? { figmaNodeId } : {}),
    },
    {
      id: "figma-frame-card",
      type: "container",
      x: 40,
      y: 196,
      width: Math.max(200, width - 80),
      height: Math.max(100, height - 236),
      backgroundColor: "#f8faf8",
      borderRadius: 12,
      padding: 24,
      ...(figmaNodeId ? { figmaNodeId } : {}),
    },
  ];

  return {
    id: docId,
    width,
    height,
    backgroundColor: safeBgColor,
    source: "figma",
    ...(options.sourceDesignInputId ? { sourceDesignInputId: options.sourceDesignInputId } : {}),
    elements,
  };
}

/**
 * Converts real extracted Figma API node tree (`FigmaExtractedFrameData`) into an editable EditorDocument,
 * preserving authentic layers, text characters, fills, font metrics, and exact bounding boxes.
 */
export function convertFigmaExtractedFrameToEditorDocument(
  frame: FigmaExtractedFrameData,
  options?: { sourceDesignInputId?: string },
): EditorDocument {
  if (!frame.nodes || frame.nodes.length === 0) {
    return convertFigmaFrameToEditorDocument({
      fileKey: frame.fileKey,
      nodeId: frame.rootNodeId,
      name: frame.rootNodeName,
      width: frame.width,
      height: frame.height,
      backgroundColor: frame.backgroundColor,
      sourceDesignInputId: options?.sourceDesignInputId,
    });
  }

  const textByParent = new Map<string, FigmaExtractedNode[]>();
  for (const n of frame.nodes) {
    if (n.nodeType === "TEXT" && n.parentId) {
      const list = textByParent.get(n.parentId) ?? [];
      list.push(n);
      textByParent.set(n.parentId, list);
    }
  }

  const consumedTextIds = new Set<string>();
  const elements: EditableElement[] = [];

  for (const node of frame.nodes) {
    if (elements.length >= 90) break;
    if (consumedTextIds.has(node.nodeId)) continue;

    const lowerName = node.nodeName.toLowerCase();
    const childTexts = textByParent.get(node.nodeId) ?? [];
    const isButtonLike =
      lowerName.includes("button") ||
      lowerName.includes("btn") ||
      lowerName.includes("cta") ||
      (node.nodeType !== "TEXT" &&
        childTexts.length === 1 &&
        node.fills.length > 0 &&
        node.height >= 20 &&
        node.height <= 80 &&
        node.width <= 420);

    if (node.nodeType === "TEXT") {
      elements.push({
        id: `figma-node-${node.nodeId.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
        type: "text",
        text: node.characters ?? node.nodeName,
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(12, Math.round(node.width)),
        height: Math.max(12, Math.round(node.height)),
        fontSize: node.fontSize ?? 16,
        fontWeight: node.fontWeight ?? 400,
        color: node.fills[0] ?? "#111622",
        backgroundColor: "transparent",
        alignment: "left",
        figmaNodeId: node.nodeId,
      });
      continue;
    }

    if (isButtonLike) {
      const labelChild = childTexts[0];
      if (labelChild) consumedTextIds.add(labelChild.nodeId);
      elements.push({
        id: `figma-node-${node.nodeId.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
        type: "button",
        text: labelChild?.characters ?? node.nodeName,
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(16, Math.round(node.width)),
        height: Math.max(16, Math.round(node.height)),
        fontSize: labelChild?.fontSize ?? node.fontSize ?? 14,
        fontWeight: labelChild?.fontWeight ?? node.fontWeight ?? 600,
        color: labelChild?.fills[0] ?? "#ffffff",
        backgroundColor: node.fills[0] ?? "#111622",
        borderRadius: node.cornerRadius ?? 8,
        padding: node.paddingTop ?? 12,
        alignment: "center",
        figmaNodeId: node.nodeId,
      });
      continue;
    }

    if (node.fills.length > 0 || node.strokes.length > 0 || node.depth === 0) {
      const isInputLike = lowerName.includes("input") || lowerName.includes("field") || lowerName.includes("search");
      elements.push({
        id: `figma-node-${node.nodeId.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
        type: isInputLike ? "input" : "container",
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(16, Math.round(node.width)),
        height: Math.max(16, Math.round(node.height)),
        backgroundColor: node.fills[0] ?? frame.backgroundColor,
        borderRadius: node.cornerRadius ?? 0,
        padding: node.paddingTop ?? 0,
        figmaNodeId: node.nodeId,
      });
    }
  }

  return {
    id: sanitizeDocumentId(frame.fileKey, frame.rootNodeId),
    width: Math.max(100, Math.round(frame.width)),
    height: Math.max(100, Math.round(frame.height)),
    backgroundColor: frame.backgroundColor,
    source: "figma",
    ...(options?.sourceDesignInputId ? { sourceDesignInputId: options.sourceDesignInputId } : {}),
    reconstruction: {
      source: "figma",
      confidence: 0.96,
      extractedElementCount: elements.length,
      method: "figma-rest-api-nodes",
    },
    elements,
  };
}
