import type { EditableElement, EditorDocument } from "../domain/editor.ts";

export type FigmaMutationCategory = "layout" | "color" | "typography" | "content" | "geometry";

export interface FigmaNodeMutation {
  nodeId: string;
  elementId: string;
  elementType: string;
  category: FigmaMutationCategory;
  property: string;
  propertyPath: string;
  oldValue: unknown;
  newValue: unknown;
  description: string;
}

export interface FigmaBridgeSummary {
  layoutFixes: number;
  colorFixes: number;
  typographyFixes: number;
  contentFixes: number;
  geometryFixes: number;
  totalFixes: number;
}

export interface FigmaBridgeMutationManifest {
  version: "1.0.0";
  fileKey?: string;
  rootNodeId?: string;
  generatedAt: string;
  totalMutations: number;
  mutations: FigmaNodeMutation[];
  summary: FigmaBridgeSummary;
}

export interface BuildMutationManifestOptions {
  initialDocument?: EditorDocument | null;
  modifiedDocument: EditorDocument;
  fileKey?: string;
  rootNodeId?: string;
}

/**
 * Builds a 1-click Figma desktop deep-link URL (figma://file/...).
 */
export function getFigmaDeepLink(fileKey?: string, nodeId?: string): string | null {
  if (!fileKey || typeof fileKey !== "string" || !fileKey.trim()) return null;
  const cleanKey = fileKey.trim();
  const cleanNode = nodeId && typeof nodeId === "string" && nodeId.trim() ? nodeId.trim() : null;
  const param = cleanNode ? `?node-id=${encodeURIComponent(cleanNode)}` : "";
  return `figma://file/${cleanKey}${param}`;
}

/**
 * Builds a standard Figma web browser URL (https://www.figma.com/design/...).
 */
export function getFigmaWebLink(fileKey?: string, nodeId?: string): string | null {
  if (!fileKey || typeof fileKey !== "string" || !fileKey.trim()) return null;
  const cleanKey = fileKey.trim();
  const cleanNode = nodeId && typeof nodeId === "string" && nodeId.trim() ? nodeId.trim() : null;
  const param = cleanNode ? `?node-id=${encodeURIComponent(cleanNode)}` : "";
  return `https://www.figma.com/design/${cleanKey}${param}`;
}

/**
 * Formats a human-readable summary of mutation categories.
 */
export function formatMutationSummary(summary: FigmaBridgeSummary): string {
  const parts: string[] = [];
  if (summary.layoutFixes > 0) parts.push(`${summary.layoutFixes} layout fix${summary.layoutFixes === 1 ? "" : "es"}`);
  if (summary.colorFixes > 0) parts.push(`${summary.colorFixes} color fix${summary.colorFixes === 1 ? "" : "es"}`);
  if (summary.typographyFixes > 0) parts.push(`${summary.typographyFixes} typography adjustment${summary.typographyFixes === 1 ? "" : "s"}`);
  if (summary.contentFixes > 0) parts.push(`${summary.contentFixes} content change${summary.contentFixes === 1 ? "" : "s"}`);
  if (summary.geometryFixes > 0) parts.push(`${summary.geometryFixes} geometry fix${summary.geometryFixes === 1 ? "" : "es"}`);

  if (parts.length === 0) return "No pending changes";
  return parts.join(", ");
}

/**
 * Compares an initial imported EditorDocument against a modified EditorDocument and
 * generates an actionable mutation manifest for the Figma Bridge Plugin.
 */
export function buildFigmaBridgeMutationManifest(options: BuildMutationManifestOptions): FigmaBridgeMutationManifest {
  const { initialDocument, modifiedDocument, fileKey, rootNodeId } = options;
  if (!modifiedDocument || !Array.isArray(modifiedDocument.elements)) {
    throw new Error("A valid modified EditorDocument with elements is required to build a mutation manifest.");
  }

  const initialElementMap = new Map<string, EditableElement>();
  const initialByNodeId = new Map<string, EditableElement>();

  if (initialDocument && Array.isArray(initialDocument.elements)) {
    for (const elem of initialDocument.elements) {
      initialElementMap.set(elem.id, elem);
      if (elem.figmaNodeId) {
        initialByNodeId.set(elem.figmaNodeId, elem);
      }
    }
  }

  const mutations: FigmaNodeMutation[] = [];

  for (const modified of modifiedDocument.elements) {
    const targetNodeId = modified.figmaNodeId ?? (rootNodeId ? rootNodeId : undefined);
    // If neither the element nor the project/frame specifies a Figma node, we cannot mutate a Figma canvas node.
    if (!targetNodeId) continue;

    // Look for matching initial element: by ID first, then by figmaNodeId
    const initial = initialElementMap.get(modified.id) ?? (modified.figmaNodeId ? initialByNodeId.get(modified.figmaNodeId) : undefined);

    // 1. Text Content
    if (modified.text !== undefined && (!initial || initial.text !== modified.text)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "content",
        property: "text",
        propertyPath: "characters",
        oldValue: initial?.text ?? "",
        newValue: modified.text,
        description: initial?.text
          ? `Updated text from "${initial.text}" to "${modified.text}"`
          : `Set text to "${modified.text}"`,
      });
    }

    // 2. Font Size
    if (modified.fontSize !== undefined && (!initial || initial.fontSize !== modified.fontSize)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "typography",
        property: "fontSize",
        propertyPath: "fontSize",
        oldValue: initial?.fontSize ?? null,
        newValue: modified.fontSize,
        description: initial?.fontSize
          ? `Adjusted font size from ${initial.fontSize}px to ${modified.fontSize}px`
          : `Set font size to ${modified.fontSize}px`,
      });
    }

    // 3. Font Weight
    if (modified.fontWeight !== undefined && (!initial || initial.fontWeight !== modified.fontWeight)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "typography",
        property: "fontWeight",
        propertyPath: "fontWeight",
        oldValue: initial?.fontWeight ?? null,
        newValue: modified.fontWeight,
        description: initial?.fontWeight
          ? `Adjusted font weight from ${initial.fontWeight} to ${modified.fontWeight}`
          : `Set font weight to ${modified.fontWeight}`,
      });
    }

    // 4. Text / Foreground Color
    if (modified.color !== undefined && (!initial || initial.color !== modified.color)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "color",
        property: "color",
        propertyPath: "fills[0].color",
        oldValue: initial?.color ?? null,
        newValue: modified.color,
        description: initial?.color
          ? `Changed color from ${initial.color} to ${modified.color}`
          : `Set color to ${modified.color}`,
      });
    }

    // 5. Background Color
    if (modified.backgroundColor !== undefined && (!initial || initial.backgroundColor !== modified.backgroundColor)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "color",
        property: "backgroundColor",
        propertyPath: "fills[0].color",
        oldValue: initial?.backgroundColor ?? null,
        newValue: modified.backgroundColor,
        description: initial?.backgroundColor
          ? `Changed background color from ${initial.backgroundColor} to ${modified.backgroundColor}`
          : `Set background color to ${modified.backgroundColor}`,
      });
    }

    // 6. Padding (Layout)
    if (modified.padding !== undefined && (!initial || initial.padding !== modified.padding)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "layout",
        property: "padding",
        propertyPath: "padding",
        oldValue: initial?.padding ?? null,
        newValue: modified.padding,
        description: initial?.padding !== undefined
          ? `Adjusted padding from ${initial.padding}px to ${modified.padding}px`
          : `Set padding to ${modified.padding}px`,
      });
    }

    // 7. Margin / Spacing / Gap (Layout)
    if (modified.margin !== undefined && (!initial || initial.margin !== modified.margin)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "layout",
        property: "margin",
        propertyPath: "itemSpacing",
        oldValue: initial?.margin ?? null,
        newValue: modified.margin,
        description: initial?.margin !== undefined
          ? `Adjusted spacing from ${initial.margin}px to ${modified.margin}px`
          : `Set spacing to ${modified.margin}px`,
      });
    }

    // 8. Border Radius / Corner Radius (Geometry)
    if (modified.borderRadius !== undefined && (!initial || initial.borderRadius !== modified.borderRadius)) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "geometry",
        property: "borderRadius",
        propertyPath: "cornerRadius",
        oldValue: initial?.borderRadius ?? null,
        newValue: modified.borderRadius,
        description: initial?.borderRadius !== undefined
          ? `Adjusted corner radius from ${initial.borderRadius}px to ${modified.borderRadius}px`
          : `Set corner radius to ${modified.borderRadius}px`,
      });
    }

    // 9. Dimensions Width & Height (Geometry)
    if (initial && initial.width !== modified.width) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "geometry",
        property: "width",
        propertyPath: "width",
        oldValue: initial.width,
        newValue: modified.width,
        description: `Adjusted width from ${initial.width}px to ${modified.width}px`,
      });
    }

    if (initial && initial.height !== modified.height) {
      mutations.push({
        nodeId: targetNodeId,
        elementId: modified.id,
        elementType: modified.type,
        category: "geometry",
        property: "height",
        propertyPath: "height",
        oldValue: initial.height,
        newValue: modified.height,
        description: `Adjusted height from ${initial.height}px to ${modified.height}px`,
      });
    }
  }

  // Calculate summary counts
  const summary: FigmaBridgeSummary = {
    layoutFixes: mutations.filter((m) => m.category === "layout").length,
    colorFixes: mutations.filter((m) => m.category === "color").length,
    typographyFixes: mutations.filter((m) => m.category === "typography").length,
    contentFixes: mutations.filter((m) => m.category === "content").length,
    geometryFixes: mutations.filter((m) => m.category === "geometry").length,
    totalFixes: mutations.length,
  };

  return {
    version: "1.0.0",
    ...(fileKey ? { fileKey } : {}),
    ...(rootNodeId ? { rootNodeId } : {}),
    generatedAt: new Date().toISOString(),
    totalMutations: mutations.length,
    mutations,
    summary,
  };
}
