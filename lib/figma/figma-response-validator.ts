import "server-only";

import type {
  FigmaExtractedFrameData,
  FigmaExtractedNode,
  FigmaFileSummary,
  FigmaNodeSummary,
} from "@/lib/domain";

export class FigmaResponseValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FigmaResponseValidationError";
  }
}

/** Node types the Figma image export endpoint can render. */
const FIGMA_RENDERABLE_NODE_TYPES = new Set([
  "FRAME",
  "COMPONENT",
  "COMPONENT_SET",
  "INSTANCE",
  "GROUP",
  "SECTION",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedString(value: unknown, maxLength = 2_000): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

function isOptionalBoundedString(value: unknown, maxLength = 2_000): string | undefined {
  return isBoundedString(value, maxLength) ? value : undefined;
}

function isOptionalTimestamp(value: unknown): string | undefined {
  if (!isBoundedString(value, 64)) return undefined;
  return Number.isFinite(Date.parse(value)) ? value : undefined;
}

function isOptionalFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function isOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

/**
 * Reads the file level metadata that both the file response and the node response carry.
 * Signed asset URLs are intentionally ignored so they can never reach a client.
 */
export function readFigmaFileMetadata(payload: unknown): {
  name: string;
  lastModified?: string;
  version?: string;
  editorType?: string;
  linkAccess?: string;
} {
  if (!isRecord(payload)) {
    throw new FigmaResponseValidationError("The Figma file response must be an object.");
  }
  if (!isBoundedString(payload.name, 500)) {
    throw new FigmaResponseValidationError("The Figma file response has no valid name.");
  }

  const lastModified = isOptionalTimestamp(payload.lastModified);
  const version = isOptionalBoundedString(payload.version, 100);
  const editorType = isOptionalBoundedString(payload.editorType, 100);
  const linkAccess = isOptionalBoundedString(payload.linkAccess, 100);

  return {
    name: payload.name,
    ...(lastModified ? { lastModified } : {}),
    ...(version ? { version } : {}),
    ...(editorType ? { editorType } : {}),
    ...(linkAccess ? { linkAccess } : {}),
  };
}

/**
 * Validates a Figma file payload and returns a sanitized summary. Signed asset URLs are
 * intentionally dropped so they can never reach a client.
 */
export function validateFigmaFileResponse(payload: unknown, fileKey: string): FigmaFileSummary {
  const metadata = readFigmaFileMetadata(payload);
  return { fileKey, ...metadata };
}

/** Returns the raw node document for a node id, or undefined when Figma returned none. */
export function readFigmaNodePayload(payload: unknown, nodeId: string): unknown {
  if (!isRecord(payload) || !isRecord(payload.nodes)) return undefined;
  const node = payload.nodes[nodeId];
  return node === null || node === undefined ? undefined : node;
}

/**
 * Validates a single Figma node payload and returns a sanitized summary.
 */
export function validateFigmaNodeResponse(payload: unknown, nodeId: string): FigmaNodeSummary {
  if (!isRecord(payload)) {
    throw new FigmaResponseValidationError("The Figma node response must be an object.");
  }
  const document = payload.document;
  if (!isRecord(document)) {
    throw new FigmaResponseValidationError("The Figma node response has no document.");
  }
  if (!isBoundedString(document.id, 200)) {
    throw new FigmaResponseValidationError("The Figma node response has no valid id.");
  }
  if (!isBoundedString(document.name, 500)) {
    throw new FigmaResponseValidationError("The Figma node response has no valid name.");
  }
  if (!isBoundedString(document.type, 100)) {
    throw new FigmaResponseValidationError("The Figma node response has no valid type.");
  }

  const boundingBox = isRecord(document.absoluteBoundingBox) ? document.absoluteBoundingBox : undefined;
  const width = boundingBox ? isOptionalFiniteNumber(boundingBox.width) : undefined;
  const height = boundingBox ? isOptionalFiniteNumber(boundingBox.height) : undefined;
  const visible = isOptionalBoolean(document.visible);

  return {
    nodeId,
    name: document.name,
    type: document.type,
    ...(visible !== undefined ? { visible } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
  };
}

/**
 * Reads the rendered image location that the Figma image export endpoint returns.
 * The value is a temporary signed asset URL. It is never returned to a client: the
 * server downloads the image and only exposes the validated bytes.
 */
export function readFigmaImageUrl(payload: unknown, nodeId: string): string | null {
  if (!isRecord(payload) || !isRecord(payload.images)) return null;
  const value = payload.images[nodeId];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4096) return null;
  return trimmed;
}

/**
 * Finds the first top level node that the Figma image export endpoint can render.
 * Used for a file level import, where the user did not choose a specific node.
 */
export function findFirstRenderableNode(payload: unknown): { nodeId: string; name: string } | null {
  if (!isRecord(payload) || !isRecord(payload.document)) return null;
  const canvases = payload.document.children;
  if (!Array.isArray(canvases)) return null;

  for (const canvas of canvases) {
    if (!isRecord(canvas) || !Array.isArray(canvas.children)) continue;
    for (const node of canvas.children) {
      if (!isRecord(node)) continue;
      if (typeof node.type !== "string" || !FIGMA_RENDERABLE_NODE_TYPES.has(node.type)) continue;
      if (!isBoundedString(node.id, 200) || !isBoundedString(node.name, 500)) continue;
      return { nodeId: node.id, name: node.name };
    }
  }
  return null;
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
}

function figmaPaintArrayToHexes(paints: unknown): string[] {
  if (!Array.isArray(paints)) return [];
  const hexes: string[] = [];
  for (const paint of paints) {
    if (!isRecord(paint)) continue;
    if (paint.visible === false) continue;
    if (paint.type !== "SOLID" || !isRecord(paint.color)) continue;
    const { r, g, b } = paint.color;
    const opacity = typeof paint.opacity === "number" && Number.isFinite(paint.opacity) ? paint.opacity : 1;
    const alpha = typeof paint.color.a === "number" && Number.isFinite(paint.color.a) ? paint.color.a : 1;
    if (opacity * alpha <= 0.05) continue;
    if (typeof r === "number" && typeof g === "number" && typeof b === "number") {
      hexes.push(`#${toHexByte(r * 255)}${toHexByte(g * 255)}${toHexByte(b * 255)}`);
    }
  }
  return hexes;
}

/**
 * Recursively extracts real Figma node properties (IDs, names, text characters, fills, strokes,
 * font sizes/weights, bounding boxes, and auto-layout spacing) for deterministic Layer A audits.
 */
export function extractFigmaFrameData(params: {
  payload: unknown;
  fileKey: string;
  fileName: string;
  rootNodeId: string;
  fromNodeEndpoint: boolean;
}): FigmaExtractedFrameData | undefined {
  const { payload, fileKey, fileName, rootNodeId, fromNodeEndpoint } = params;
  let rootDoc: Record<string, unknown> | undefined;
  let pageName: string | undefined;

  if (fromNodeEndpoint) {
    const nodePayload = readFigmaNodePayload(payload, rootNodeId);
    if (isRecord(nodePayload) && isRecord(nodePayload.document)) {
      rootDoc = nodePayload.document;
    }
  } else if (isRecord(payload) && isRecord(payload.document) && Array.isArray(payload.document.children)) {
    for (const canvas of payload.document.children) {
      if (!isRecord(canvas) || !Array.isArray(canvas.children)) continue;
      const match = canvas.children.find(
        (child) => isRecord(child) && child.id === rootNodeId,
      );
      if (isRecord(match)) {
        rootDoc = match;
        pageName = isOptionalBoundedString(canvas.name, 200);
        break;
      }
    }
  }

  if (!rootDoc) return undefined;
  const rootBox = isRecord(rootDoc.absoluteBoundingBox) ? rootDoc.absoluteBoundingBox : undefined;
  const originX = rootBox && typeof rootBox.x === "number" ? rootBox.x : 0;
  const originY = rootBox && typeof rootBox.y === "number" ? rootBox.y : 0;
  const frameWidth = rootBox && typeof rootBox.width === "number" && rootBox.width > 0 ? Math.round(rootBox.width) : 1280;
  const frameHeight = rootBox && typeof rootBox.height === "number" && rootBox.height > 0 ? Math.round(rootBox.height) : 800;

  const rootFills = figmaPaintArrayToHexes(rootDoc.fills);
  const bgFills = figmaPaintArrayToHexes(
    isRecord(rootDoc.backgroundColor) ? [{ type: "SOLID", color: rootDoc.backgroundColor }] : undefined,
  );
  const frameBg = rootFills[0] ?? bgFills[0] ?? "#FFFFFF";

  const nodes: FigmaExtractedNode[] = [];

  function walk(node: unknown, parentId: string | undefined, depth: number) {
    if (!isRecord(node) || nodes.length >= 320 || depth > 10) return;
    if (node.visible === false) return;

    const id = isOptionalBoundedString(node.id, 200);
    const name = isOptionalBoundedString(node.name, 500);
    const type = isOptionalBoundedString(node.type, 100);
    if (!id || !name || !type) return;

    const box = isRecord(node.absoluteBoundingBox) ? node.absoluteBoundingBox : undefined;
    const rawX = box && typeof box.x === "number" ? box.x - originX : 0;
    const rawY = box && typeof box.y === "number" ? box.y - originY : 0;
    const w = box && typeof box.width === "number" ? Math.max(1, Math.round(box.width)) : frameWidth;
    const h = box && typeof box.height === "number" ? Math.max(1, Math.round(box.height)) : frameHeight;

    const style = isRecord(node.style) ? node.style : undefined;
    const fontSize = style ? isOptionalFiniteNumber(style.fontSize) : undefined;
    const fontWeight = style ? isOptionalFiniteNumber(style.fontWeight) : undefined;
    const lineHeight = style ? isOptionalFiniteNumber(style.lineHeightPx) : undefined;
    const rawAlign = style && typeof style.textAlignHorizontal === "string"
      ? style.textAlignHorizontal.toUpperCase()
      : undefined;
    const textAlignHorizontal =
      rawAlign === "LEFT" || rawAlign === "CENTER" || rawAlign === "RIGHT"
        ? (rawAlign as "LEFT" | "CENTER" | "RIGHT")
        : undefined;
    const hasImagePaint =
      Array.isArray(node.fills) &&
      node.fills.some((fill) => isRecord(fill) && fill.visible !== false && fill.type === "IMAGE");
    const isImageAsset =
      hasImagePaint ||
      type === "VECTOR" ||
      (depth > 0 && /\b(logo|brand|avatar|photo|illustration)\b/i.test(name));
    const characters = isOptionalBoundedString(node.characters, 1000);

    nodes.push({
      nodeId: id,
      nodeName: name,
      nodeType: type,
      ...(characters !== undefined ? { characters } : {}),
      fills: figmaPaintArrayToHexes(node.fills),
      strokes: figmaPaintArrayToHexes(node.strokes),
      ...(fontSize !== undefined ? { fontSize } : {}),
      ...(fontWeight !== undefined ? { fontWeight } : {}),
      ...(lineHeight !== undefined ? { lineHeight } : {}),
      ...(textAlignHorizontal ? { textAlignHorizontal } : {}),
      ...(isImageAsset ? { isImageAsset: true } : {}),
      x: Math.round(rawX),
      y: Math.round(rawY),
      width: w,
      height: h,
      ...(typeof node.cornerRadius === "number" && Number.isFinite(node.cornerRadius)
        ? { cornerRadius: Math.round(node.cornerRadius) }
        : {}),
      ...(typeof node.layoutMode === "string" ? { layoutMode: node.layoutMode } : {}),
      ...(typeof node.itemSpacing === "number" && Number.isFinite(node.itemSpacing)
        ? { itemSpacing: Math.round(node.itemSpacing) }
        : {}),
      ...(typeof node.paddingTop === "number" && Number.isFinite(node.paddingTop)
        ? { paddingTop: Math.round(node.paddingTop) }
        : {}),
      ...(typeof node.paddingRight === "number" && Number.isFinite(node.paddingRight)
        ? { paddingRight: Math.round(node.paddingRight) }
        : {}),
      ...(typeof node.paddingBottom === "number" && Number.isFinite(node.paddingBottom)
        ? { paddingBottom: Math.round(node.paddingBottom) }
        : {}),
      ...(typeof node.paddingLeft === "number" && Number.isFinite(node.paddingLeft)
        ? { paddingLeft: Math.round(node.paddingLeft) }
        : {}),
      ...(parentId ? { parentId } : {}),
      depth,
    });

    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        if (nodes.length >= 320) break;
        walk(child, id, depth + 1);
      }
    }
  }

  walk(rootDoc, undefined, 0);

  return {
    fileKey,
    fileName,
    ...(pageName ? { pageName } : {}),
    rootNodeId,
    rootNodeName: isOptionalBoundedString(rootDoc.name, 500) ?? fileName,
    width: frameWidth,
    height: frameHeight,
    backgroundColor: frameBg,
    nodes,
  };
}
