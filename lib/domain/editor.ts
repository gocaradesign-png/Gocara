export type ElementType = "text" | "button" | "container" | "image" | "input";

export type Alignment = "left" | "center" | "right";

export type EditorDocumentSource =
  | "figma"
  | "screenshot-reconstruction"
  | "website-dom"
  | "website-raster"
  | "manual";

export interface CapturedWebsiteHtmlSnapshot {
  htmlClass?: string;
  bodyClass?: string;
  htmlStyle?: string;
  bodyStyle?: string;
  cssText: string;
  bodyHtml: string;
}

export interface DesignReconstructionMeta {
  source: Exclude<EditorDocumentSource, "manual">;
  confidence: number;
  extractedElementCount: number;
  method: string;
  pageTitle?: string;
  pageUrl?: string;
  limitationNote?: string;
  elementRoles?: Record<string, string>;
  borderColors?: Record<string, string>;
  sourceTags?: Record<string, string>;
  elementBackdrops?: Record<string, string>;
  elementParents?: Record<string, string>;
  capturedWebsiteSnapshot?: CapturedWebsiteHtmlSnapshot;
}

export interface EditableElement {
  id: string;
  type: ElementType;
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  backgroundColor?: string;
  borderRadius?: number;
  padding?: number;
  margin?: number;
  alignment?: Alignment;
  /**
   * Optional stable Figma node identity for the design this element belongs to. It is sourced
   * from the resolved Figma node id of an imported design and stays optional so designs that do
   * not come from Figma (uploaded screenshots, website captures) keep working without it. The
   * editor generated element id is never used as a Figma id.
   */
  figmaNodeId?: string;
}

export interface EditorDocument {
  id: string;
  elements: EditableElement[];
  width: number;
  height: number;
  backgroundColor: string;
  sourceDesignInputId?: string;
  source?: EditorDocumentSource;
  reconstruction?: DesignReconstructionMeta;
}

export interface EditorChange {
  elementId: string;
  property: string;
  previousValue: string | number | boolean | undefined;
  newValue: string | number | boolean | undefined;
  timestamp: string;
}

export interface EditorHistoryState {
  document: EditorDocument;
  selectedElementId: string | null;
  changes: EditorChange[];
}

export interface EditorState {
  document: EditorDocument;
  selectedElementId: string | null;
  history: EditorHistoryState[];
  historyIndex: number;
  isDirty: boolean;
}

/**
 * Resolves the stable Figma node identity onto an editor document. A design that resolved a
 * Figma node keeps that resolved node id on its elements; a design without a resolved Figma node
 * id (uploaded screenshot, website capture) keeps none, so no Figma identity is ever invented.
 * Elements that already carry their own Figma node id keep it.
 */
export function withFigmaNodeId(document: EditorDocument, figmaNodeId: string | undefined): EditorDocument {
  if (!figmaNodeId) return document;
  return {
    ...document,
    elements: document.elements.map((element) => element.figmaNodeId ? element : { ...element, figmaNodeId }),
  };
}
