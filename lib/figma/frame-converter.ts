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

const BUTTON_NAME_PATTERN = /\b(button|btn|cta|submit)\b/i;
const SECONDARY_ACTION_TEXT_PATTERN =
  /^(cancel(\s+order)?|close|back|dismiss|skip|decline|no\s+thanks|remove|delete|discard|reset|clear)$/i;
const PRIMARY_ACTION_TEXT_PATTERN =
  /^(log ?in|sign ?in|sign ?up|register|submit|continue|proceed|save|send|confirm|create|get started|upgrade|buy|checkout|place\s+order|complete(\s+order)?|pay(\s+now)?(\s+[₹$€£].*)?)$/i;
const DISABLED_CONTROL_PATTERN =
  /\b(disabled|unavailable|coming\s+soon|inactive|locked|pay\s+later)\b/i;
const INPUT_NAME_PATTERN =
  /\b(input|field|textfield|text[-_]?field|textbox|text[-_]?box|search|email|e-mail|password|passcode|username|user[-_]?name|phone|mobile|otp|pin|cvv|cvc|upi|promo|coupon|voucher|expiry|card[-_\s]?number|zip|postal|textarea|dropdown|select|combobox)\b/i;
const LOGO_NAME_PATTERN = /\b(logo|brandmark|brand[-_\s]?mark|wordmark|brand)\b/i;
const NON_LOGO_ROW_PATTERN =
  /\b(card|visa|mastercard|rupay|amex|hdfc|icici|sbi|axis|upi|wallet|method|option|row|item|tile|summary|cvv|cvc|expiry|promo|coupon|pay\s*later|payment)\b/i;
const MEDIA_NAME_PATTERN = /\b(avatar|photo|illustration|image|picture|thumbnail|banner)\b/i;
const EMAIL_PLACEHOLDER_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const INPUT_PLACEHOLDER_PATTERN =
  /^(enter |type |your |search|select |choose |name@|you@|email|e-mail|password|username|phone|mobile|promo\s*code|coupon\s*code|referral\s*code|upi\s*id|cvv|cvc|mm\s*\/\s*yy|card\s*number|\*{3,}|•{3,})/i;
const ACTION_BUTTON_TEXT_PATTERN =
  /^(log ?in|sign ?in|sign ?up|register|submit|continue|next|save|send|confirm|create|get started|upgrade|try|start|buy|checkout|place\s+order|pay(\s+now)?(\s+[₹$€£].*)?|apply|redeem|verify|edit|change|cancel(\s+order)?|close|back|done|ok|yes|no)$/i;
const TEXT_LINK_TEXT_PATTERN = /^(forgot\s+password\??|reset\s+password|need\s+help\??|terms|privacy)$/i;
const GENERIC_LAYER_NAME_PATTERN = /^(rectangle|frame|group|box|shape|vector|input|field)\s*\d*$/i;

function isLightNeutralFill(hex: string | undefined): boolean {
  if (!hex) return true;
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (![r, g, b].every(Number.isFinite)) return false;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const maxChannel = Math.max(r, g, b);
  const minChannel = Math.min(r, g, b);
  const saturation = maxChannel === 0 ? 0 : (maxChannel - minChannel) / maxChannel;
  return lum >= 0.8 && saturation <= 0.25;
}

/**
 * Converts real extracted Figma API node tree (`FigmaExtractedFrameData`) into an editable EditorDocument,
 * preserving authentic layers, parent-child hierarchy, semantic roles, fills, font metrics, and exact bounding boxes.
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

  const nodesById = new Map<string, FigmaExtractedNode>();
  const childrenByParent = new Map<string, FigmaExtractedNode[]>();
  const textByParent = new Map<string, FigmaExtractedNode[]>();
  for (const n of frame.nodes) {
    nodesById.set(n.nodeId, n);
    if (n.parentId) {
      const children = childrenByParent.get(n.parentId) ?? [];
      children.push(n);
      childrenByParent.set(n.parentId, children);
      if (n.nodeType === "TEXT") {
        const list = textByParent.get(n.parentId) ?? [];
        list.push(n);
        textByParent.set(n.parentId, list);
      }
    }
  }

  const collectDescendants = (rootId: string): FigmaExtractedNode[] => {
    const result: FigmaExtractedNode[] = [];
    const queue = [...(childrenByParent.get(rootId) ?? [])];
    while (queue.length > 0) {
      const current = queue.shift()!;
      result.push(current);
      const nextChildren = childrenByParent.get(current.nodeId);
      if (nextChildren) queue.push(...nextChildren);
    }
    return result;
  };

  const consumedNodeIds = new Set<string>();
  const elements: EditableElement[] = [];
  const borderColors: Record<string, string> = {};
  const elementRoles: Record<string, string> = {};
  const elementParents: Record<string, string> = {};
  const emittedIdByFigmaNodeId = new Map<string, string>();

  const markDescendantsConsumed = (rootId: string) => {
    for (const desc of collectDescendants(rootId)) {
      consumedNodeIds.add(desc.nodeId);
    }
  };

  const resolveEmittedParent = (node: FigmaExtractedNode): string | undefined => {
    let cursor = node.parentId;
    while (cursor) {
      const emitted = emittedIdByFigmaNodeId.get(cursor);
      if (emitted) return emitted;
      cursor = nodesById.get(cursor)?.parentId;
    }
    return undefined;
  };

  for (const node of frame.nodes) {
    if (elements.length >= 260) break;
    if (consumedNodeIds.has(node.nodeId)) continue;

    const elId = `figma-node-${node.nodeId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    const lowerName = node.nodeName.toLowerCase();
    const childTexts = (textByParent.get(node.nodeId) ?? []).filter(
      (t) => !consumedNodeIds.has(t.nodeId),
    );
    const descendants = collectDescendants(node.nodeId);
    const descendantTexts = descendants.filter((d) => d.nodeType === "TEXT");
    const hasInteractiveDescendant = descendants.some((d) => {
      const dName = d.nodeName.toLowerCase();
      return (
        BUTTON_NAME_PATTERN.test(dName) ||
        INPUT_NAME_PATTERN.test(dName) ||
        ACTION_BUTTON_TEXT_PATTERN.test((d.characters ?? "").trim())
      );
    });

    const alignment =
      node.textAlignHorizontal === "CENTER"
        ? ("center" as const)
        : node.textAlignHorizontal === "RIGHT"
          ? ("right" as const)
          : ("left" as const);
    if (node.strokes[0]) {
      borderColors[elId] = node.strokes[0];
    }

    const parentElId = resolveEmittedParent(node);

    // 1. Preserve Logo / Brand / Image Assets intact (including grouped logo marks + wordmarks)
    // Never swallow payment rows, cards, masked digits (•••• 4821), or multi-word labels as a blank logo image.
    const descendantVisualMarks = descendants.filter(
      (d) =>
        d.nodeType === "VECTOR" ||
        d.nodeType === "BOOLEAN_OPERATION" ||
        d.isImageAsset === true,
    );
    const singleDescText = (descendantTexts[0]?.characters ?? "").trim();
    const looksLikeNonLogoContent =
      NON_LOGO_ROW_PATTERN.test(lowerName) ||
      NON_LOGO_ROW_PATTERN.test(singleDescText) ||
      /[•*]{2,}\s*\d{2,}/.test(singleDescText) ||
      node.strokes.length > 0;
    const hasLogoIconAndBrandText =
      node.nodeType !== "TEXT" &&
      node.depth > 0 &&
      !hasInteractiveDescendant &&
      !looksLikeNonLogoContent &&
      node.height <= 80 &&
      node.width <= 320 &&
      descendantVisualMarks.length >= 1 &&
      descendantTexts.length <= 1 &&
      (descendantTexts.length === 0 ||
        (singleDescText.length <= 24 &&
          !singleDescText.includes(" ") &&
          !EMAIL_PLACEHOLDER_PATTERN.test(singleDescText) &&
          !INPUT_PLACEHOLDER_PATTERN.test(singleDescText) &&
          !ACTION_BUTTON_TEXT_PATTERN.test(singleDescText))) &&
      !descendants.some((d) => d.nodeType === "FRAME" && (d.width > 80 || d.height > 80));

    const isLogoGroup =
      node.nodeType !== "TEXT" &&
      node.depth > 0 &&
      !hasInteractiveDescendant &&
      !looksLikeNonLogoContent &&
      node.width <= frame.width * 0.65 &&
      node.height <= frame.height * 0.45 &&
      (LOGO_NAME_PATTERN.test(lowerName) || hasLogoIconAndBrandText) &&
      descendantTexts.length <= 1;
    const isLeafImageOrMedia =
      node.isImageAsset &&
      node.nodeType !== "TEXT" &&
      !hasInteractiveDescendant &&
      descendantTexts.length === 0 &&
      (childTexts.length === 0 ||
        MEDIA_NAME_PATTERN.test(lowerName) ||
        node.nodeType === "VECTOR" ||
        node.nodeType === "BOOLEAN_OPERATION");

    if (isLogoGroup || isLeafImageOrMedia) {
      elementRoles[elId] =
        LOGO_NAME_PATTERN.test(lowerName) || hasLogoIconAndBrandText ? "logo" : "image";
      elements.push({
        id: elId,
        type: "image",
        text: node.nodeName,
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(12, Math.round(node.width)),
        height: Math.max(12, Math.round(node.height)),
        ...(node.fills[0] ? { backgroundColor: node.fills[0] } : {}),
        ...(typeof node.cornerRadius === "number" ? { borderRadius: node.cornerRadius } : {}),
        figmaNodeId: node.nodeId,
      });
      if (isLogoGroup || (descendants.length > 0 && descendantTexts.length === 0)) {
        markDescendantsConsumed(node.nodeId);
      }
      emittedIdByFigmaNodeId.set(node.nodeId, elId);
      if (parentElId) elementParents[elId] = parentElId;
      continue;
    }

    // 2. Text Nodes (Headings, Subheadings, Labels, Links, Body)
    if (node.nodeType === "TEXT") {
      const fontSize = node.fontSize;
      const fontWeight = node.fontWeight;
      if ((fontSize !== undefined && fontSize >= 20) || (fontWeight !== undefined && fontWeight >= 600 && (fontSize ?? 16) >= 16) || /\b(title|heading|headline|h1|h2|h3)\b/i.test(lowerName)) {
        elementRoles[elId] = "heading";
      } else if (fontSize !== undefined && fontSize <= 13) {
        elementRoles[elId] = "caption";
      } else {
        elementRoles[elId] = "body";
      }

      elements.push({
        id: elId,
        type: "text",
        text: node.characters ?? node.nodeName,
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(12, Math.round(node.width)),
        height: Math.max(12, Math.round(node.height)),
        ...(fontSize !== undefined ? { fontSize } : {}),
        ...(fontWeight !== undefined ? { fontWeight } : {}),
        ...(node.fills[0] ? { color: node.fills[0] } : {}),
        backgroundColor: "transparent",
        alignment,
        figmaNodeId: node.nodeId,
      });
      emittedIdByFigmaNodeId.set(node.nodeId, elId);
      if (parentElId) elementParents[elId] = parentElId;
      continue;
    }

    // Derive surface chrome when a Figma GROUP/FRAME uses a child background RECTANGLE
    const backgroundShapeChild =
      node.fills.length === 0 && node.strokes.length === 0
        ? descendants.find(
            (d) =>
              (d.nodeType === "RECTANGLE" || d.nodeType === "FRAME") &&
              (d.fills.length > 0 || d.strokes.length > 0) &&
              d.width >= node.width * 0.85 &&
              d.height >= node.height * 0.85 &&
              (textByParent.get(d.nodeId)?.length ?? 0) === 0,
          )
        : undefined;
    const effectiveFills =
      node.fills.length > 0 ? node.fills : (backgroundShapeChild?.fills ?? []);
    const effectiveStrokes =
      node.strokes.length > 0 ? node.strokes : (backgroundShapeChild?.strokes ?? []);
    const effectiveRadius =
      typeof node.cornerRadius === "number"
        ? node.cornerRadius
        : backgroundShapeChild?.cornerRadius;
    if (!borderColors[elId] && effectiveStrokes[0]) {
      borderColors[elId] = effectiveStrokes[0];
    }

    // Never collapse a multi-element wrapper container (e.g. a Form or Label+Input stack) into one leaf control
    const hasNestedSubContainer = descendants.some(
      (d) =>
        d.nodeId !== backgroundShapeChild?.nodeId &&
        d.nodeType !== "TEXT" &&
        (d.width > 36 || d.height > 36),
    );

    // 3. Classify Input Fields BEFORE Buttons so Email / Password fields NEVER become CTA buttons
    const directLabelText = (childTexts[0]?.characters ?? "").trim();
    const singleDescendantText =
      childTexts.length === 1
        ? childTexts[0]
        : descendantTexts.length === 1 &&
            descendants.every(
              (d) =>
                d.nodeId === backgroundShapeChild?.nodeId ||
                d.nodeType === "TEXT" ||
                d.nodeType === "VECTOR" ||
                d.nodeType === "GROUP" ||
                d.nodeType === "FRAME" ||
                d.nodeType === "RECTANGLE",
            )
          ? descendantTexts[0]
          : undefined;
    const effectiveChildText = childTexts.length <= 1 ? (childTexts[0] ?? singleDescendantText) : undefined;
    const effectiveTextStr = (effectiveChildText?.characters ?? "").trim();

    const explicitButton = BUTTON_NAME_PATTERN.test(lowerName);
    const explicitInput =
      INPUT_NAME_PATTERN.test(lowerName) || INPUT_NAME_PATTERN.test(effectiveTextStr);
    const looksLikeFieldGeometry =
      node.depth > 0 && node.height >= 24 && node.height <= 84 && node.width >= 60 && node.width <= 680;
    const subtleSurface = isLightNeutralFill(effectiveFills[0]) || effectiveStrokes.length > 0;
    const looksLikePlaceholderText =
      EMAIL_PLACEHOLDER_PATTERN.test(effectiveTextStr) ||
      INPUT_PLACEHOLDER_PATTERN.test(effectiveTextStr);
    const isCompositeTextGroup = descendantTexts.length > 1;

    const isInputLike =
      node.depth > 0 &&
      !hasNestedSubContainer &&
      !isCompositeTextGroup &&
      !explicitButton &&
      looksLikeFieldGeometry &&
      !ACTION_BUTTON_TEXT_PATTERN.test(effectiveTextStr) &&
      (explicitInput ||
        (Boolean(effectiveChildText) &&
          (looksLikePlaceholderText ||
            (subtleSurface &&
              effectiveChildText?.textAlignHorizontal !== "CENTER" &&
              !NON_LOGO_ROW_PATTERN.test(effectiveTextStr)))));

    if (isInputLike) {
      if (effectiveChildText) {
        consumedNodeIds.add(effectiveChildText.nodeId);
      }
      if (backgroundShapeChild) {
        consumedNodeIds.add(backgroundShapeChild.nodeId);
      }
      // Consume small decorative icons inside the input (e.g., password eye toggle / search icon)
      for (const desc of descendants) {
        if (desc.nodeType !== "TEXT" && desc.width <= 36 && desc.height <= 36) {
          consumedNodeIds.add(desc.nodeId);
        }
      }
      const inputAlign =
        effectiveChildText?.textAlignHorizontal === "RIGHT"
          ? ("right" as const)
          : ("left" as const);
      const placeholderValue =
        effectiveChildText?.characters ??
        (GENERIC_LAYER_NAME_PATTERN.test(node.nodeName.trim()) ? "" : node.nodeName);

      elementRoles[elId] = "input";
      elements.push({
        id: elId,
        type: "input",
        text: placeholderValue,
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(16, Math.round(node.width)),
        height: Math.max(16, Math.round(node.height)),
        ...(effectiveChildText?.fontSize !== undefined ? { fontSize: effectiveChildText.fontSize } : {}),
        ...(effectiveChildText?.fontWeight !== undefined ? { fontWeight: effectiveChildText.fontWeight } : {}),
        ...(effectiveChildText?.fills[0] ? { color: effectiveChildText.fills[0] } : {}),
        ...(effectiveFills[0] ? { backgroundColor: effectiveFills[0] } : {}),
        ...(typeof effectiveRadius === "number" ? { borderRadius: effectiveRadius } : {}),
        ...(typeof node.paddingLeft === "number"
          ? { padding: node.paddingLeft }
          : typeof node.paddingTop === "number"
            ? { padding: node.paddingTop }
            : {}),
        alignment: inputAlign,
        figmaNodeId: node.nodeId,
      });
      emittedIdByFigmaNodeId.set(node.nodeId, elId);
      if (parentElId) elementParents[elId] = parentElId;
      continue;
    }

    // 4. Actual CTA / Action Buttons (require distinct button fill/stroke or explicit button role; never text links or inputs)
    const buttonCandidateText = directLabelText || effectiveTextStr;
    const isStrongActionFill =
      effectiveFills.length > 0 && !isLightNeutralFill(effectiveFills[0]);
    const isOutlinedActionButton =
      effectiveStrokes.length > 0 &&
      ACTION_BUTTON_TEXT_PATTERN.test(buttonCandidateText) &&
      effectiveChildText?.textAlignHorizontal === "CENTER";

    const isDisabledButtonCandidate =
      (DISABLED_CONTROL_PATTERN.test(lowerName) || DISABLED_CONTROL_PATTERN.test(buttonCandidateText)) &&
      (effectiveFills.length > 0 || effectiveStrokes.length > 0);
    const isNonButtonRowCard =
      !explicitButton &&
      !ACTION_BUTTON_TEXT_PATTERN.test(buttonCandidateText) &&
      !isDisabledButtonCandidate &&
      ((node.width >= 160 &&
        (NON_LOGO_ROW_PATTERN.test(lowerName) || NON_LOGO_ROW_PATTERN.test(buttonCandidateText))) ||
        /[•*]{2,}\s*\d{2,}/.test(buttonCandidateText));

    const isButtonLike =
      node.depth > 0 &&
      !hasNestedSubContainer &&
      !isCompositeTextGroup &&
      !explicitInput &&
      !looksLikePlaceholderText &&
      !isNonButtonRowCard &&
      !TEXT_LINK_TEXT_PATTERN.test(buttonCandidateText) &&
      (explicitButton ||
        (Boolean(effectiveChildText) &&
          node.height >= 24 &&
          node.height <= 80 &&
          node.width <= 480 &&
          (isStrongActionFill || isOutlinedActionButton || isDisabledButtonCandidate)));

    if (isButtonLike) {
      const labelChild = effectiveChildText;
      if (labelChild) consumedNodeIds.add(labelChild.nodeId);
      if (backgroundShapeChild) consumedNodeIds.add(backgroundShapeChild.nodeId);
      const labelFontSize = labelChild?.fontSize ?? node.fontSize;
      const labelFontWeight = labelChild?.fontWeight ?? node.fontWeight;
      const labelColor = labelChild?.fills[0];
      const btnText = (labelChild?.characters ?? node.nodeName).trim();
      const isDisabledBtn =
        DISABLED_CONTROL_PATTERN.test(lowerName) || DISABLED_CONTROL_PATTERN.test(btnText);
      const isSecondaryBtn =
        !isDisabledBtn &&
        (SECONDARY_ACTION_TEXT_PATTERN.test(btnText) ||
          /\b(secondary|cancel|ghost|outline)\b/i.test(lowerName)) &&
        !PRIMARY_ACTION_TEXT_PATTERN.test(btnText);
      elementRoles[elId] = isDisabledBtn
        ? "disabled-button"
        : isSecondaryBtn
          ? "secondary-button"
          : "cta";
      elements.push({
        id: elId,
        type: "button",
        text: labelChild?.characters ?? node.nodeName,
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(16, Math.round(node.width)),
        height: Math.max(16, Math.round(node.height)),
        ...(labelFontSize !== undefined ? { fontSize: labelFontSize } : {}),
        ...(labelFontWeight !== undefined ? { fontWeight: labelFontWeight } : {}),
        ...(labelColor ? { color: labelColor } : {}),
        ...(effectiveFills[0] ? { backgroundColor: effectiveFills[0] } : {}),
        ...(typeof effectiveRadius === "number" ? { borderRadius: effectiveRadius } : {}),
        ...(typeof node.paddingTop === "number" ? { padding: node.paddingTop } : {}),
        alignment: "center",
        figmaNodeId: node.nodeId,
      });
      emittedIdByFigmaNodeId.set(node.nodeId, elId);
      if (parentElId) elementParents[elId] = parentElId;
      continue;
    }

    // 5. Structural Containers, Cards & Root Frame
    // Only nodes with real visual card surface (fills/strokes) become "card"; transparent grouping frames stay "container".
    const isStructuralContainer =
      node.depth === 0 ||
      node.fills.length > 0 ||
      node.strokes.length > 0 ||
      typeof node.cornerRadius === "number" ||
      Boolean(node.layoutMode) ||
      /\b(card|container|panel|modal|form|section|header|nav|footer)\b/i.test(lowerName);

    if (isStructuralContainer) {
      if (node.depth === 0) {
        elementRoles[elId] = "root";
      } else if (/\b(nav|navbar|header)\b/i.test(lowerName) && node.y <= 110 && node.width >= frame.width * 0.5) {
        elementRoles[elId] = "nav";
      } else if (/\bfooter\b/i.test(lowerName)) {
        elementRoles[elId] = "footer";
      } else if (node.fills.length > 0 || node.strokes.length > 0) {
        elementRoles[elId] = "card";
      } else {
        elementRoles[elId] = "container";
      }

      elements.push({
        id: elId,
        type: "container",
        x: Math.max(0, Math.round(node.x)),
        y: Math.max(0, Math.round(node.y)),
        width: Math.max(16, Math.round(node.width)),
        height: Math.max(16, Math.round(node.height)),
        ...(node.fills[0] || node.depth === 0
          ? { backgroundColor: node.fills[0] ?? frame.backgroundColor }
          : {}),
        ...(typeof node.cornerRadius === "number" ? { borderRadius: node.cornerRadius } : {}),
        ...(typeof node.paddingTop === "number" ? { padding: node.paddingTop } : {}),
        figmaNodeId: node.nodeId,
      });
      emittedIdByFigmaNodeId.set(node.nodeId, elId);
      if (parentElId) elementParents[elId] = parentElId;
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
      pageTitle: frame.pageName ? `${frame.fileName} · ${frame.pageName}` : frame.rootNodeName,
      ...(Object.keys(borderColors).length > 0 ? { borderColors } : {}),
      ...(Object.keys(elementRoles).length > 0 ? { elementRoles } : {}),
      ...(Object.keys(elementParents).length > 0 ? { elementParents } : {}),
    },
    elements,
  };
}
