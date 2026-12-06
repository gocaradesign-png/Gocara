/**
 * Ambient type definitions for the Figma Plugin API runtime.
 * These definitions ensure full type safety during compilation without requiring
 * external npm typings.
 */

declare const __html__: string;

interface FigmaRGB {
  r: number;
  g: number;
  b: number;
}

interface FigmaRGBA extends FigmaRGB {
  a: number;
}

interface FigmaSolidPaint {
  type: "SOLID";
  color: FigmaRGB;
  opacity?: number;
  visible?: boolean;
}

type FigmaPaint = FigmaSolidPaint | { type: string; [key: string]: unknown };

interface FigmaFontName {
  family: string;
  style: string;
}

interface FigmaBaseNode {
  id: string;
  name: string;
  type: string;
  parent: FigmaBaseNode | null;
}

interface FigmaSceneNode extends FigmaBaseNode {
  visible?: boolean;
  locked?: boolean;
  width?: number;
  height?: number;
  fills?: readonly FigmaPaint[] | symbol;
  cornerRadius?: number | symbol;
  resize?(width: number, height: number): void;
}

interface FigmaTextNode extends FigmaSceneNode {
  type: "TEXT";
  characters: string;
  fontSize: number | symbol;
  fontName: FigmaFontName | symbol;
}

interface FigmaFrameNode extends FigmaSceneNode {
  type: "FRAME" | "COMPONENT" | "INSTANCE";
  layoutMode: "NONE" | "HORIZONTAL" | "VERTICAL";
  paddingLeft: number;
  paddingRight: number;
  paddingTop: number;
  paddingBottom: number;
  itemSpacing: number;
  resize(width: number, height: number): void;
}

interface FigmaUI {
  onmessage: ((message: unknown) => void) | undefined;
  postMessage(message: unknown, options?: { origin?: string }): void;
}

interface FigmaPluginAPI {
  readonly mixed: symbol;
  readonly ui: FigmaUI;
  showUI(html: string, options?: { width?: number; height?: number; themeColors?: boolean; title?: string }): void;
  getNodeByIdAsync(id: string): Promise<FigmaBaseNode | null>;
  loadFontAsync(fontName: FigmaFontName): Promise<void>;
  commitUndo(): void;
  notify(message: string, options?: { timeout?: number; error?: boolean }): void;
  closePlugin(message?: string): void;
}

declare const figma: FigmaPluginAPI;
