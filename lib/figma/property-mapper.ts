/**
 * Maps a supported Gocara editor property change onto a Figma-compatible property path and
 * validated value. The mapper is pure: it never mutates its input and it never invents values.
 *
 * This layer only translates supported editor properties. Figma write/sync, property mapping
 * for layout properties such as margin or padding, conflict detection and the write API all stay
 * out of scope until later phases.
 */

export type FigmaPropertyPath =
  | "characters"
  | "fontSize"
  | "fontWeight"
  | "fills[0].color"
  | "width"
  | "height"
  | "cornerRadius";

export interface FigmaColorValue {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface FigmaPropertyChange {
  propertyPath: FigmaPropertyPath;
  value: unknown;
}

const GOCARA_TO_FIGMA_PROPERTY_PATHS: Readonly<Record<string, FigmaPropertyPath>> = {
  text: "characters",
  fontSize: "fontSize",
  fontWeight: "fontWeight",
  color: "fills[0].color",
  width: "width",
  height: "height",
  borderRadius: "cornerRadius",
};

const FIGMA_TEXT_NODE_TYPES = new Set(["TEXT"]);
const FIGMA_EDITABLE_NODE_TYPES = new Set([
  "FRAME",
  "TEXT",
  "RECTANGLE",
  "VECTOR",
  "ELLIPSE",
  "INSTANCE",
  "COMPONENT",
]);

const MAX_FIGMA_FONT_SIZE = 200;
const MIN_FIGMA_FONT_SIZE = 1;
const MAX_FIGMA_FONT_WEIGHT = 900;
const MIN_FIGMA_FONT_WEIGHT = 100;
const MAX_FIGMA_WIDTH = 20000;
const MIN_FIGMA_WIDTH = 1;
const MAX_FIGMA_HEIGHT = 20000;
const MIN_FIGMA_HEIGHT = 1;
const MAX_FIGMA_CORNER_RADIUS = 2000;

/**
 * Converts a Gocara editor property into a validated Figma property change. Returns null when
 * the property is unsupported or when the supplied value cannot be mapped safely.
 */
export function mapGocaraToFigmaProperty(
  property: string,
  value: unknown,
  figmaNodeType: string | undefined,
): FigmaPropertyChange | null {
  if (typeof property !== "string") return null;
  const figmaPropertyPath = GOCARA_TO_FIGMA_PROPERTY_PATHS[property];
  if (!figmaPropertyPath) return null;
  if (!isSupportedFigmaMapping(figmaPropertyPath, figmaNodeType)) return null;

  switch (figmaPropertyPath) {
    case "characters": {
      if (typeof value !== "string") return null;
      return { propertyPath: figmaPropertyPath, value };
    }
    case "fontSize": {
      const numeric = toFiniteNumberInRange(value, MIN_FIGMA_FONT_SIZE, MAX_FIGMA_FONT_SIZE);
      if (!numeric) return null;
      return { propertyPath: figmaPropertyPath, value: numeric };
    }
    case "fontWeight": {
      const numeric = toFiniteNumberInRange(value, MIN_FIGMA_FONT_WEIGHT, MAX_FIGMA_FONT_WEIGHT);
      if (!numeric) return null;
      return { propertyPath: figmaPropertyPath, value: numeric };
    }
    case "width": {
      const numeric = toFiniteNumberInRange(value, MIN_FIGMA_WIDTH, MAX_FIGMA_WIDTH);
      if (!numeric) return null;
      return { propertyPath: figmaPropertyPath, value: numeric };
    }
    case "height": {
      const numeric = toFiniteNumberInRange(value, MIN_FIGMA_HEIGHT, MAX_FIGMA_HEIGHT);
      if (!numeric) return null;
      return { propertyPath: figmaPropertyPath, value: numeric };
    }
    case "cornerRadius": {
      const numeric = toFiniteNumberInRange(value, 0, MAX_FIGMA_CORNER_RADIUS);
      if (!numeric) return null;
      return { propertyPath: figmaPropertyPath, value: numeric };
    }
    case "fills[0].color": {
      const color = normalizeFigmaColor(value);
      if (!color) return null;
      if (color.r < 0 || color.r > 1 || color.g < 0 || color.g > 1 || color.b < 0 || color.b > 1 || color.a < 0 || color.a > 1) {
        return null;
      }
      return { propertyPath: figmaPropertyPath, value: color };
    }
  }
}

function isSupportedFigmaMapping(propertyPath: FigmaPropertyPath, figmaNodeType: string | undefined): boolean {
  const hasNodeType = typeof figmaNodeType === "string" && figmaNodeType.trim().length > 0;
  if (!hasNodeType) return true;
  const nodeType = figmaNodeType.trim().toUpperCase();
  if (propertyPath === "characters") {
    return FIGMA_TEXT_NODE_TYPES.has(nodeType);
  }
  return FIGMA_EDITABLE_NODE_TYPES.has(nodeType);
}

function toFiniteNumberInRange(value: unknown, minimum: number, maximum: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < minimum || value > maximum) return null;
  return value;
}

function normalizeFigmaColor(value: unknown): FigmaColorValue | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  if (!trimmed.startsWith("#")) return null;
  const hex = trimmed.slice(1);
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return null;

  const channels = hex.length <= 4
    ? [hex[0]! + hex[0]!, hex[1]! + hex[1]!, hex[2]! + hex[2]!, hex.length === 4 ? hex[3]! + hex[3]! : "ff"]
    : [hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6), hex.length === 8 ? hex.slice(6, 8) : "ff"];
  const toNormalizedChannel = (channel: string) => parseInt(channel, 16) / 255;

  const color: FigmaColorValue = {
    r: toNormalizedChannel(channels[0]!),
    g: toNormalizedChannel(channels[1]!),
    b: toNormalizedChannel(channels[2]!),
    a: toNormalizedChannel(channels[3]!),
  };
  return color;
}

const SUPPORTED_FIGMA_PROPERTY_PATHS: ReadonlySet<string> = new Set<string>(Object.values(GOCARA_TO_FIGMA_PROPERTY_PATHS));

/**
 * Returns true only for Figma property paths that the approved mapping layer can produce. The
 * write contract uses this so unapproved properties can never be written to Figma.
 */
export function isSupportedFigmaPropertyPath(propertyPath: string): boolean {
  return SUPPORTED_FIGMA_PROPERTY_PATHS.has(propertyPath);
}
