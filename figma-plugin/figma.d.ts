declare const __html__: string;

interface GocaraPluginRGB {
  r: number;
  g: number;
  b: number;
}

interface GocaraPluginPaint {
  type: string;
  visible?: boolean;
  opacity?: number;
  color?: GocaraPluginRGB;
}

interface GocaraPluginFontName {
  family: string;
  style: string;
}

type GocaraPluginLineHeight =
  | { unit: "PIXELS"; value: number }
  | { unit: "PERCENT"; value: number }
  | { unit: "AUTO" };

interface GocaraPluginRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface GocaraPluginExportConstraint {
  type: "SCALE" | "WIDTH" | "HEIGHT";
  value: number;
}

interface GocaraPluginExportSettings {
  format: "PNG";
  constraint?: GocaraPluginExportConstraint;
}

interface GocaraPluginSceneNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  absoluteBoundingBox?: GocaraPluginRect | null;
  fills?: readonly GocaraPluginPaint[] | symbol;
  strokes?: readonly GocaraPluginPaint[] | symbol;
  cornerRadius?: number | symbol;
  layoutMode?: string;
  itemSpacing?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  characters?: string;
  fontSize?: number | symbol;
  fontName?: GocaraPluginFontName | symbol;
  lineHeight?: GocaraPluginLineHeight | symbol;
  textAlignHorizontal?: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFIED";
  children?: readonly GocaraPluginSceneNode[];
  getRangeFontSize?(start: number, end: number): number | symbol;
  getRangeFontName?(start: number, end: number): GocaraPluginFontName | symbol;
  exportAsync?(settings: GocaraPluginExportSettings): Promise<Uint8Array>;
}

interface GocaraPluginPageNode {
  name: string;
  selection: readonly GocaraPluginSceneNode[];
}

interface GocaraPluginRootNode {
  name: string;
}

interface GocaraPluginClientStorage {
  getAsync(key: string): Promise<unknown>;
  setAsync(key: string, value: unknown): Promise<void>;
  deleteAsync(key: string): Promise<void>;
}

interface GocaraPluginUI {
  onmessage: ((message: unknown) => void) | undefined;
  postMessage(message: unknown): void;
}

interface GocaraPluginRuntimeAPI {
  readonly mixed: symbol;
  readonly root: GocaraPluginRootNode;
  readonly fileKey?: string;
  readonly currentPage: GocaraPluginPageNode;
  readonly clientStorage: GocaraPluginClientStorage;
  readonly ui: GocaraPluginUI;
  showUI(
    html: string,
    options?: { width?: number; height?: number; themeColors?: boolean; title?: string },
  ): void;
  on(event: "selectionchange", callback: () => void): void;
  base64Encode?(data: Uint8Array): string;
  openExternal(url: string): void;
  notify(message: string, options?: { timeout?: number; error?: boolean }): void;
  closePlugin(message?: string): void;
}

declare const figma: GocaraPluginRuntimeAPI;
