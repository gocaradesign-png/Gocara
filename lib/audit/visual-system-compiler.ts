import type {
  ComponentStyleDirectionSpec,
  RecommendedVisualSystem,
  SuggestedColorPalette,
} from "../domain/design-recommendation.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import {
  computeWcagContrastRatio,
  normalizeHexUpper,
} from "./dual-axis-engine.ts";
import {
  createDesignSnapshot,
  reconcilePreservedDocumentElements,
  validatePreservedElementsAfterTransform,
  type DesignArtifactSnapshot,
  type DualPaneFixItem,
  type StructuredDesignChange,
} from "../workspace/dual-pane-helpers.ts";

export type VisualSystemPreviewCategory =
  | "color"
  | "typography"
  | "components"
  | "full-system";

export interface CompiledVisualSystemPatch {
  elementId: string;
  elementLabel: string;
  role: string;
  categories: Array<Exclude<VisualSystemPreviewCategory, "full-system">>;
  patch: Partial<EditableElement>;
  borderColor?: string;
  structuredChanges: StructuredDesignChange[];
}

export interface VisualSystemSkippedItem {
  elementId: string;
  category: Exclude<VisualSystemPreviewCategory, "full-system">;
  property: string;
  reason: string;
}

export interface PreservedAccessibilityFixNotice {
  fixId: string;
  issueNumber: number;
  elementId: string;
  property: string;
  reason: string;
}

export interface VisualSystemCompileResult {
  visualSystemId: string;
  category: VisualSystemPreviewCategory;
  document: EditorDocument;
  canvasBackgroundChanged?: { from: string; to: string };
  patches: CompiledVisualSystemPatch[];
  structuredChanges: StructuredDesignChange[];
  borderColorChanges: Record<string, { from?: string; to: string }>;
  skipped: VisualSystemSkippedItem[];
  preservedAccessibilityFixes: PreservedAccessibilityFixNotice[];
  changedElementCount: number;
  changedPropertyCount: number;
  summaryMessage: string;
}

const MIN_WCAG_AA_CONTRAST = 4.5;
const MIN_INTERACTIVE_HEIGHT_PX = 44;
const MIN_READABLE_BODY_PX = 14;

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function getElementRole(el: EditableElement, document: EditorDocument): string {
  return (document.reconstruction?.elementRoles?.[el.id] ?? "").trim().toLowerCase();
}

function getElementTag(el: EditableElement, document: EditorDocument): string {
  return (document.reconstruction?.sourceTags?.[el.id] ?? "").trim().toLowerCase();
}

function isBrandOrProtectedElement(
  el: EditableElement,
  role: string,
  visualSystem: RecommendedVisualSystem,
): boolean {
  if (visualSystem.brandLogo?.detectedElementId === el.id) return true;
  return role.includes("logo") || role.includes("brand");
}

function isHeadingElement(el: EditableElement, role: string, tag: string): boolean {
  if (el.type !== "text") return false;
  return (
    /^h[1-6]$/.test(tag) ||
    role.includes("heading") ||
    role.includes("hero") ||
    role === "title" ||
    (typeof el.fontSize === "number" && el.fontSize >= 22)
  );
}

function isMutedTextElement(el: EditableElement, role: string, tag: string): boolean {
  if (el.type !== "text") return false;
  return (
    role.includes("muted") ||
    role.includes("caption") ||
    role.includes("meta") ||
    role.includes("subtitle") ||
    role.includes("helper") ||
    tag === "small" ||
    (typeof el.fontSize === "number" && el.fontSize <= 13)
  );
}

function isSurfaceContainer(
  el: EditableElement,
  role: string,
  tag: string,
  document: EditorDocument,
): boolean {
  if (el.type !== "container") return false;
  if (el.id === "figma-root-frame") return false;
  if (
    role.includes("card") ||
    role.includes("hero") ||
    role.includes("section") ||
    role.includes("panel") ||
    role.includes("footer") ||
    role.includes("nav") ||
    role.includes("header") ||
    tag === "nav" ||
    tag === "header" ||
    tag === "footer"
  ) {
    return true;
  }
  const bg = normalizeHexUpper(el.backgroundColor);
  const border = normalizeHexUpper(document.reconstruction?.borderColors?.[el.id]);
  return Boolean((bg || border) && el.width >= 140 && el.height >= 48);
}

function isFullCanvasRootFrame(el: EditableElement, document: EditorDocument): boolean {
  if (el.type !== "container") return false;
  if (el.id === "figma-root-frame") return true;
  const docW = Math.max(1, document.width || 1440);
  const docH = Math.max(1, document.height || 900);
  return el.x <= 4 && el.y <= 4 && el.width >= docW * 0.94 && el.height >= docH * 0.9;
}

function isNavElement(el: EditableElement, role: string, tag: string): boolean {
  return (
    role === "nav" ||
    role === "header" ||
    role.includes("navigation") ||
    tag === "nav" ||
    tag === "header" ||
    (el.type === "container" && el.y <= 90 && el.height <= 110 && el.width >= 480)
  );
}

function isCardLikeContainer(
  el: EditableElement,
  role: string,
  tag: string,
  document: EditorDocument,
): boolean {
  if (el.type !== "container") return false;
  if (isFullCanvasRootFrame(el, document) || isNavElement(el, role, tag)) return false;
  if (role.includes("card") || role.includes("panel") || role.includes("hero")) return true;
  return isSurfaceContainer(el, role, tag, document) && el.width <= (document.width || 1440) * 0.9;
}

const SECONDARY_CTA_INTENT_RE =
  /^(cancel(\s+order)?|close|back|dismiss|skip|decline|no\s+thanks|remove|delete|discard|reset|clear)$/i;
const PRIMARY_CTA_INTENT_RE =
  /^(log ?in|sign ?in|sign ?up|register|submit|continue|proceed|save|send|confirm|create|get started|upgrade|buy|checkout|place\s+order|complete(\s+order)?|pay(\s+now)?(\s+[₹$€£].*)?)$/i;
const DISABLED_CTA_INTENT_RE =
  /\b(disabled|unavailable|coming\s+soon|inactive|locked|pay\s+later)\b/i;

function isDisabledButtonElement(el: EditableElement, document: EditorDocument): boolean {
  const role = getElementRole(el, document);
  return (
    role === "disabled-button" ||
    role.includes("disabled") ||
    DISABLED_CTA_INTENT_RE.test(el.text ?? "")
  );
}

function isSecondaryButtonElement(el: EditableElement, document: EditorDocument): boolean {
  if (isDisabledButtonElement(el, document)) return false;
  const role = getElementRole(el, document);
  const text = (el.text ?? "").trim();
  if (PRIMARY_CTA_INTENT_RE.test(text)) return false;
  return (
    role === "secondary-button" ||
    role.includes("secondary") ||
    SECONDARY_CTA_INTENT_RE.test(text)
  );
}

function resolvePrimaryCtaId(
  elements: ReadonlyArray<EditableElement>,
  document: EditorDocument,
): string | undefined {
  const buttons = elements.filter((el) => el.type === "button" && el.width > 0 && el.height > 0);
  if (buttons.length === 0) return undefined;

  const activeButtons = buttons.filter(
    (b) => !isDisabledButtonElement(b, document) && !isSecondaryButtonElement(b, document),
  );
  const pool = activeButtons.length > 0 ? activeButtons : buttons;

  const primaryByIntent = pool.find((b) => PRIMARY_CTA_INTENT_RE.test((b.text ?? "").trim()));
  if (primaryByIntent) return primaryByIntent.id;

  const explicit = pool.find((b) => {
    const role = getElementRole(b, document);
    return role === "cta" || role.includes("primary");
  });
  if (explicit) return explicit.id;

  const nonWhite = pool.find((b) => {
    const bg = normalizeHexUpper(b.backgroundColor);
    return Boolean(bg && bg !== "#FFFFFF");
  });
  if (nonWhite) return nonWhite.id;

  return pool[0]?.id;
}

function resolveEffectiveBackdropHex(
  el: EditableElement,
  allElements: ReadonlyArray<EditableElement>,
  document: EditorDocument,
  canvasBg: string,
): string {
  const ownBg = normalizeHexUpper(el.backgroundColor);
  if (ownBg) return ownBg;

  const recordedBackdrop = normalizeHexUpper(document.reconstruction?.elementBackdrops?.[el.id]);
  if (recordedBackdrop) {
    // Prefer the updated containing container if one encloses the element
    const enclosingUpdated = findEnclosingContainerBg(el, allElements);
    if (enclosingUpdated) return enclosingUpdated;
    return recordedBackdrop;
  }

  const enclosing = findEnclosingContainerBg(el, allElements);
  if (enclosing) return enclosing;

  return normalizeHexUpper(canvasBg) ?? "#FFFFFF";
}

function findEnclosingContainerBg(
  el: EditableElement,
  allElements: ReadonlyArray<EditableElement>,
): string | undefined {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const enclosing = allElements
    .filter((candidate) => {
      if (candidate.id === el.id || candidate.type !== "container") return false;
      const bg = normalizeHexUpper(candidate.backgroundColor);
      if (!bg) return false;
      return (
        cx >= candidate.x &&
        cx <= candidate.x + candidate.width &&
        cy >= candidate.y &&
        cy <= candidate.y + candidate.height
      );
    })
    .sort((a, b) => a.width * a.height - b.width * b.height);

  return enclosing.length > 0 ? normalizeHexUpper(enclosing[0]!.backgroundColor) : undefined;
}

interface NormalizedPalette {
  background?: string;
  surface?: string;
  textPrimary?: string;
  textSecondary?: string;
  primaryAccent?: string;
  primaryAccentText?: string;
  borderSubtle?: string;
}

function normalizePalette(palette: SuggestedColorPalette): NormalizedPalette {
  return {
    background: normalizeHexUpper(palette.background),
    surface: normalizeHexUpper(palette.surface),
    textPrimary: normalizeHexUpper(palette.textPrimary),
    textSecondary: normalizeHexUpper(palette.textSecondary),
    primaryAccent: normalizeHexUpper(palette.primaryAccent),
    primaryAccentText: normalizeHexUpper(palette.primaryAccentText),
    borderSubtle: normalizeHexUpper(palette.borderSubtle),
  };
}

function buildFixPropertyLocks(existingFixes: ReadonlyArray<DualPaneFixItem>): Map<
  string,
  { fix: DualPaneFixItem; isAccessibilityPriority: boolean; reason: string }
> {
  const locks = new Map<
    string,
    { fix: DualPaneFixItem; isAccessibilityPriority: boolean; reason: string }
  >();

  for (const fix of existingFixes) {
    if (!fix.targetElementId || !fix.patch) continue;
    const isAppliedOrValidated =
      fix.applied === true || fix.status === "fixed" || fix.status === "validated";
    if (!isAppliedOrValidated) continue;

    const isAccessibilityPriority =
      fix.category === "accessibility" ||
      fix.category === "color-contrast" ||
      fix.axis === "UX" ||
      fix.severity === "critical" ||
      fix.severity === "high";

    for (const [prop, val] of Object.entries(fix.patch)) {
      if (val === undefined) continue;
      locks.set(`${fix.targetElementId}:${prop}`, {
        fix,
        isAccessibilityPriority,
        reason: isAccessibilityPriority
          ? `Preserved applied accessibility fix #${fix.number} (${fix.title})`
          : `Preserved applied fix #${fix.number} (${fix.title})`,
      });
    }
  }

  return locks;
}

export type RecommendationCategoryIds = Partial<
  Record<Exclude<VisualSystemPreviewCategory, "full-system">, string>
>;

function mapPropertyToStructuredChange(params: {
  element: EditableElement;
  property: keyof EditableElement | "borderColor" | "canvasBackground";
  originalValue: string;
  updatedValue: string;
  recommendationId?: string;
  reason?: string;
}): StructuredDesignChange {
  const { element, property, originalValue, updatedValue, recommendationId, reason } = params;
  const label = element.text?.trim() || element.id;

  switch (property) {
    case "color":
      return {
        elementId: element.id,
        elementLabel: label,
        property: "Visual System Text Color",
        propertyPath: "fills.0.color",
        originalValue,
        updatedValue,
        figmaCategory: "color",
        figmaProperty: "fills",
        source: "design-recommendation",
        recommendationCategory: "color",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Aligns foreground contrast and palette ink role (>= 4.5:1 WCAG AA)",
      };
    case "backgroundColor":
    case "canvasBackground":
      return {
        elementId: element.id,
        elementLabel: label,
        property:
          property === "canvasBackground"
            ? "Visual System Canvas Background"
            : "Visual System Surface Background",
        propertyPath: "fills.0.color",
        originalValue,
        updatedValue,
        figmaCategory: "color",
        figmaProperty: "fills",
        source: "design-recommendation",
        recommendationCategory: "color",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Unifies surface background token while preserving WCAG text contrast",
      };
    case "borderColor":
      return {
        elementId: element.id,
        elementLabel: label,
        property: "Visual System Border Color",
        propertyPath: "strokes.0.color",
        originalValue,
        updatedValue,
        figmaCategory: "color",
        figmaProperty: "strokes",
        source: "design-recommendation",
        recommendationCategory: "color",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Applies subtle structural hairline from recommended palette",
      };
    case "fontSize":
      return {
        elementId: element.id,
        elementLabel: label,
        property: "Visual System Font Size",
        propertyPath: "fontSize",
        originalValue,
        updatedValue,
        figmaCategory: "typography",
        figmaProperty: "fontSize",
        source: "design-recommendation",
        recommendationCategory: "typography",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Establishes modular heading/body readability scale",
      };
    case "fontWeight":
      return {
        elementId: element.id,
        elementLabel: label,
        property: "Visual System Font Weight",
        propertyPath: "fontWeight",
        originalValue,
        updatedValue,
        figmaCategory: "typography",
        figmaProperty: "fontWeight",
        source: "design-recommendation",
        recommendationCategory: "typography",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Strengthens typographic weight hierarchy",
      };
    case "borderRadius":
      return {
        elementId: element.id,
        elementLabel: label,
        property: "Visual System Corner Radius",
        propertyPath: "cornerRadius",
        originalValue,
        updatedValue,
        figmaCategory: "geometry",
        figmaProperty: "cornerRadius",
        source: "design-recommendation",
        recommendationCategory: "components",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Standardizes component corner radius across controls and cards",
      };
    case "padding":
      return {
        elementId: element.id,
        elementLabel: label,
        property: "Visual System Padding",
        propertyPath: "padding",
        originalValue,
        updatedValue,
        figmaCategory: "layout",
        figmaProperty: "padding",
        source: "design-recommendation",
        recommendationCategory: "components",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Improves internal breathing room and control rhythm",
      };
    case "height":
      return {
        elementId: element.id,
        elementLabel: label,
        property: "Visual System Touch Target Height",
        propertyPath: "height",
        originalValue,
        updatedValue,
        figmaCategory: "geometry",
        figmaProperty: "height",
        source: "design-recommendation",
        recommendationCategory: "components",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Maintains accessible >= 44px minimum interactive touch target",
      };
    default:
      return {
        elementId: element.id,
        elementLabel: label,
        property: `Visual System ${String(property)}`,
        propertyPath: String(property),
        originalValue,
        updatedValue,
        figmaCategory: "layout",
        figmaProperty: String(property),
        source: "design-recommendation",
        recommendationCategory: "components",
        ...(recommendationId ? { recommendationId } : {}),
        reason: reason ?? "Applies recommended component style token",
      };
  }
}

/**
 * Deterministically compiles a RecommendedVisualSystem into concrete, WCAG-verified,
 * non-destructive element & document patches without mutating input state.
 */
export function compileVisualSystemPatches(
  visualSystem: RecommendedVisualSystem,
  document: EditorDocument,
  existingFixes: ReadonlyArray<DualPaneFixItem> = [],
  options?: {
    category?: VisualSystemPreviewCategory;
    recommendationIds?: RecommendationCategoryIds;
  },
): VisualSystemCompileResult {
  const category: VisualSystemPreviewCategory = options?.category ?? "full-system";
  const colorRecId = options?.recommendationIds?.color ?? `${visualSystem.id}:color-direction`;
  const typoRecId =
    options?.recommendationIds?.typography ?? `${visualSystem.id}:typography-direction`;
  const compRecId = options?.recommendationIds?.components ?? `${visualSystem.id}:component-style`;
  const includeColor = category === "full-system" || category === "color";
  const includeTypography = category === "full-system" || category === "typography";
  const includeComponents = category === "full-system" || category === "components";

  const skipped: VisualSystemSkippedItem[] = [];
  const preservedAccessibilityFixes: PreservedAccessibilityFixNotice[] = [];
  const locks = buildFixPropertyLocks(existingFixes);

  const recordSkipped = (
    elementId: string,
    cat: Exclude<VisualSystemPreviewCategory, "full-system">,
    property: string,
    reason: string,
  ) => {
    skipped.push({ elementId, category: cat, property, reason });
  };

  const canModifyProperty = (
    elementId: string,
    prop: string,
    cat: Exclude<VisualSystemPreviewCategory, "full-system">,
  ): boolean => {
    const lock = locks.get(`${elementId}:${prop}`);
    if (!lock) return true;
    if (lock.isAccessibilityPriority) {
      preservedAccessibilityFixes.push({
        fixId: lock.fix.id,
        issueNumber: lock.fix.number,
        elementId,
        property: prop,
        reason: lock.reason,
      });
    }
    recordSkipped(elementId, cat, prop, lock.reason);
    return false;
  };

  const nextElements: EditableElement[] = document.elements.map((el) => ({ ...el }));
  const nextBorderColors: Record<string, string> = {
    ...(document.reconstruction?.borderColors ?? {}),
  };
  const borderColorChanges: Record<string, { from?: string; to: string }> = {};
  const palette = normalizePalette(visualSystem.palette);

  // Pre-verify global palette contrast ratios before touching canvas or elements
  const canvasContrastOk = Boolean(
    palette.background &&
      palette.textPrimary &&
      computeWcagContrastRatio(palette.textPrimary, palette.background) >= MIN_WCAG_AA_CONTRAST,
  );
  const surfaceContrastOk = Boolean(
    palette.surface &&
      palette.textPrimary &&
      computeWcagContrastRatio(palette.textPrimary, palette.surface) >= MIN_WCAG_AA_CONTRAST,
  );
  const ctaContrastOk = Boolean(
    palette.primaryAccent &&
      palette.primaryAccentText &&
      computeWcagContrastRatio(palette.primaryAccentText, palette.primaryAccent) >=
        MIN_WCAG_AA_CONTRAST,
  );

  let nextCanvasBg = document.backgroundColor;
  let canvasBackgroundChanged: { from: string; to: string } | undefined;

  if (includeColor && palette.background) {
    if (!canvasContrastOk) {
      recordSkipped(
        "canvas",
        "color",
        "backgroundColor",
        "Rejected canvas background change: recommended textPrimary/background contrast falls below 4.5:1 WCAG AA.",
      );
    } else {
      const anyRootBgLock = Array.from(locks.values()).some(
        (lock) => lock.fix.targetElementId === "figma-root-frame" && lock.fix.patch?.backgroundColor,
      );
      if (anyRootBgLock) {
        recordSkipped(
          "canvas",
          "color",
          "backgroundColor",
          "Preserved applied root background fix.",
        );
      } else {
        const curBg = normalizeHexUpper(document.backgroundColor);
        // Only change canvas background if there are unpatched/recolorable canvas elements or contrast remains safe for locked text elements
        const lockedTextConflictsCanvas = nextElements.some((el) => {
          if (el.type !== "text") return false;
          const lockedColor = locks.get(`${el.id}:color`)?.fix.patch?.color;
          if (!lockedColor) return false;
          const enclosed = findEnclosingContainerBg(el, nextElements);
          if (enclosed) return false;
          return computeWcagContrastRatio(lockedColor, palette.background!) < MIN_WCAG_AA_CONTRAST;
        });

        if (lockedTextConflictsCanvas) {
          recordSkipped(
            "canvas",
            "color",
            "backgroundColor",
            "Skipped canvas background change to protect WCAG contrast of an applied text color fix.",
          );
        } else if (curBg !== palette.background) {
          canvasBackgroundChanged = {
            from: curBg ?? document.backgroundColor,
            to: palette.background,
          };
          nextCanvasBg = palette.background;
        }
      }
    }
  }

  // Track heading baseline scale to keep multi-level heading hierarchy intact
  const headingElements = nextElements.filter((el) =>
    isHeadingElement(el, getElementRole(el, document), getElementTag(el, document)),
  );
  const maxHeadingFontSize =
    headingElements.length > 0
      ? Math.max(...headingElements.map((el) => el.fontSize ?? 24))
      : 32;

  const primaryCtaId = resolvePrimaryCtaId(nextElements, document);
  const componentSpecs = new Map<
    ComponentStyleDirectionSpec["targetComponent"],
    ComponentStyleDirectionSpec
  >();
  for (const spec of visualSystem.components) {
    componentSpecs.set(spec.targetComponent, spec);
  }

  const patchBuckets = new Map<
    string,
    {
      elementId: string;
      elementLabel: string;
      role: string;
      categories: Set<Exclude<VisualSystemPreviewCategory, "full-system">>;
      patch: Partial<EditableElement>;
      borderColor?: string;
      structuredChanges: StructuredDesignChange[];
    }
  >();

  const ensureBucket = (el: EditableElement, role: string) => {
    let bucket = patchBuckets.get(el.id);
    if (!bucket) {
      bucket = {
        elementId: el.id,
        elementLabel: el.text?.trim() || el.id,
        role: role || el.type,
        categories: new Set(),
        patch: {},
        structuredChanges: [],
      };
      patchBuckets.set(el.id, bucket);
    }
    return bucket;
  };

  // PASS 1: Containers (background, borderColor, component geometry) + Buttons + Inputs + Typography
  // Container backgrounds are resolved first so Pass 2 text contrast sees updated container backdrops.
  for (let idx = 0; idx < nextElements.length; idx += 1) {
    const originalEl = document.elements[idx]!;
    const el = nextElements[idx]!;
    const role = getElementRole(el, document);
    const tag = getElementTag(el, document);

    if (el.width <= 0 || el.height <= 0) {
      recordSkipped(el.id, "components", "bounds", "Skipped element with non-positive bounds.");
      continue;
    }

    if (el.type === "image") {
      recordSkipped(el.id, "color", "image", "Skipped raster/image element to preserve media.");
      continue;
    }

    if (isBrandOrProtectedElement(el, role, visualSystem)) {
      recordSkipped(
        el.id,
        "color",
        "brandLogo",
        "Preserved brand/logo element without automated restyling.",
      );
      continue;
    }

    if (el.type === "container") {
      const isRootFrame = isFullCanvasRootFrame(el, document);
      const isNav = isNavElement(el, role, tag);
      const isCard = isCardLikeContainer(el, role, tag, document);
      const isSurface = isSurfaceContainer(el, role, tag, document);

      if (!isRootFrame && !isNav && !isCard && !isSurface) {
        recordSkipped(
          el.id,
          "color",
          "container",
          "Skipped unmapped structural wrapper container.",
        );
        continue;
      }

      if (includeColor) {
        const targetBg = isRootFrame ? palette.background : palette.surface;
        const targetBgContrastOk = isRootFrame ? canvasContrastOk : surfaceContrastOk;

        if (targetBg && !targetBgContrastOk) {
          recordSkipped(
            el.id,
            "color",
            "backgroundColor",
            "Rejected container background change: palette surface/text contrast is below 4.5:1 WCAG AA.",
          );
        } else if (
          targetBg &&
          canModifyProperty(el.id, "backgroundColor", "color") &&
          normalizeHexUpper(el.backgroundColor) !== targetBg
        ) {
          // Protect any enclosed text elements that have locked colors or won't be updated
          const cxStart = el.x;
          const cyStart = el.y;
          const cxEnd = el.x + el.width;
          const cyEnd = el.y + el.height;

          const lockedChildConflict = nextElements.some((child) => {
            if (child.id === el.id || child.type !== "text") return false;
            const childCx = child.x + child.width / 2;
            const childCy = child.y + child.height / 2;
            const inside =
              childCx >= cxStart && childCx <= cxEnd && childCy >= cyStart && childCy <= cyEnd;
            if (!inside) return false;

            const lockedChildColor = locks.get(`${child.id}:color`)?.fix.patch?.color;
            if (lockedChildColor) {
              return computeWcagContrastRatio(lockedChildColor, targetBg) < MIN_WCAG_AA_CONTRAST;
            }
            return false;
          });

          if (lockedChildConflict) {
            recordSkipped(
              el.id,
              "color",
              "backgroundColor",
              "Skipped container background change to preserve contrast for an applied child text fix.",
            );
          } else {
            const curBg = normalizeHexUpper(el.backgroundColor) ?? el.backgroundColor ?? "transparent";
            el.backgroundColor = targetBg;
            const bucket = ensureBucket(el, role || (isNav ? "nav" : "card"));
            bucket.categories.add("color");
            bucket.patch.backgroundColor = targetBg;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "backgroundColor",
                originalValue: curBg,
                updatedValue: targetBg,
              }),
            );
          }
        }

        if (
          !isRootFrame &&
          palette.borderSubtle &&
          canModifyProperty(el.id, "borderColor", "color")
        ) {
          const prevBorder = normalizeHexUpper(nextBorderColors[el.id]);
          const cardOrNavBorderDesired = Boolean(
            prevBorder || isCard || isNav,
          );
          if (cardOrNavBorderDesired && prevBorder !== palette.borderSubtle) {
            nextBorderColors[el.id] = palette.borderSubtle;
            borderColorChanges[el.id] = {
              ...(prevBorder ? { from: prevBorder } : {}),
              to: palette.borderSubtle,
            };
            const bucket = ensureBucket(el, role || (isNav ? "nav" : "card"));
            bucket.categories.add("color");
            bucket.borderColor = palette.borderSubtle;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "borderColor",
                originalValue: prevBorder ?? "none",
                updatedValue: palette.borderSubtle,
              }),
            );
          }
        }
      }

      if (includeComponents) {
        if (isNav) {
          const navSpec = componentSpecs.get("navigation");
          if (navSpec && typeof navSpec.padding === "number") {
            const nextPad = clampInt(
              Math.max(el.padding ?? 0, navSpec.padding),
              10,
              24,
            );
            if (
              canModifyProperty(el.id, "padding", "components") &&
              nextPad !== el.padding
            ) {
              const prevPad = el.padding !== undefined ? `${el.padding}px` : "auto";
              el.padding = nextPad;
              const bucket = ensureBucket(el, "navigation");
              bucket.categories.add("components");
              bucket.patch.padding = nextPad;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "padding",
                  originalValue: prevPad,
                  updatedValue: `${nextPad}px`,
                }),
              );
            }
          }
        } else if (isCard) {
          const cardSpec = componentSpecs.get("card");
          if (cardSpec) {
            if (typeof cardSpec.borderRadius === "number") {
              const nextRad = clampInt(cardSpec.borderRadius, 4, 24);
              if (
                canModifyProperty(el.id, "borderRadius", "components") &&
                nextRad !== el.borderRadius
              ) {
                const prevRad = el.borderRadius !== undefined ? `${el.borderRadius}px` : "0px";
                el.borderRadius = nextRad;
                const bucket = ensureBucket(el, role || "card");
                bucket.categories.add("components");
                bucket.patch.borderRadius = nextRad;
                bucket.structuredChanges.push(
                  mapPropertyToStructuredChange({
                    element: originalEl,
                    property: "borderRadius",
                    originalValue: prevRad,
                    updatedValue: `${nextRad}px`,
                  }),
                );
              }
            }
            if (typeof cardSpec.padding === "number") {
              const nextPad = clampInt(
                Math.max(el.padding ?? 0, cardSpec.padding),
                12,
                32,
              );
              if (
                canModifyProperty(el.id, "padding", "components") &&
                nextPad !== el.padding
              ) {
                const prevPad = el.padding !== undefined ? `${el.padding}px` : "auto";
                el.padding = nextPad;
                const bucket = ensureBucket(el, role || "card");
                bucket.categories.add("components");
                bucket.patch.padding = nextPad;
                bucket.structuredChanges.push(
                  mapPropertyToStructuredChange({
                    element: originalEl,
                    property: "padding",
                    originalValue: prevPad,
                    updatedValue: `${nextPad}px`,
                  }),
                );
              }
            }
          }
        }
      }
      continue;
    }

    if (el.type === "button") {
      const isDisabledBtn = isDisabledButtonElement(el, document);
      const isPrimary = !isDisabledBtn && el.id === primaryCtaId;

      if (includeColor) {
        if (isDisabledBtn) {
          const isLightSurface =
            !palette.surface || computeWcagContrastRatio("#111622", palette.surface) >= 4.5;
          const disabledBg = isLightSurface ? "#F1F5F9" : "#1F2937";
          const disabledFg = isLightSurface ? "#64748B" : "#94A3B8";
          const disabledBorder = isLightSurface ? "#CBD5E1" : "#334155";

          if (
            canModifyProperty(el.id, "backgroundColor", "color") &&
            normalizeHexUpper(el.backgroundColor) !== disabledBg
          ) {
            const prev = normalizeHexUpper(el.backgroundColor) ?? el.backgroundColor ?? "auto";
            el.backgroundColor = disabledBg;
            const bucket = ensureBucket(el, "disabled-button");
            bucket.categories.add("color");
            bucket.patch.backgroundColor = disabledBg;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "backgroundColor",
                originalValue: prev,
                updatedValue: disabledBg,
              }),
            );
          }
          if (
            canModifyProperty(el.id, "color", "color") &&
            normalizeHexUpper(el.color) !== disabledFg
          ) {
            const prev = normalizeHexUpper(el.color) ?? el.color ?? "auto";
            el.color = disabledFg;
            const bucket = ensureBucket(el, "disabled-button");
            bucket.categories.add("color");
            bucket.patch.color = disabledFg;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "color",
                originalValue: prev,
                updatedValue: disabledFg,
              }),
            );
          }
          if (
            canModifyProperty(el.id, "borderColor", "color") &&
            normalizeHexUpper(nextBorderColors[el.id]) !== disabledBorder
          ) {
            const prevBorder = normalizeHexUpper(nextBorderColors[el.id]);
            nextBorderColors[el.id] = disabledBorder;
            borderColorChanges[el.id] = {
              ...(prevBorder ? { from: prevBorder } : {}),
              to: disabledBorder,
            };
            const bucket = ensureBucket(el, "disabled-button");
            bucket.categories.add("color");
            bucket.borderColor = disabledBorder;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "borderColor",
                originalValue: prevBorder ?? "none",
                updatedValue: disabledBorder,
              }),
            );
          }
        } else if (isPrimary) {
          if (!ctaContrastOk) {
            recordSkipped(
              el.id,
              "color",
              "backgroundColor",
              "Rejected CTA accent color: recommended accent/text contrast falls below 4.5:1 WCAG AA.",
            );
          } else if (palette.primaryAccent && palette.primaryAccentText) {
            const bgAllowed = canModifyProperty(el.id, "backgroundColor", "color");
            const colorAllowed = canModifyProperty(el.id, "color", "color");

            const finalBg = bgAllowed
              ? palette.primaryAccent
              : normalizeHexUpper(el.backgroundColor) ?? "#111622";
            const finalFg = colorAllowed
              ? palette.primaryAccentText
              : normalizeHexUpper(el.color) ?? "#FFFFFF";

            if (computeWcagContrastRatio(finalFg, finalBg) < MIN_WCAG_AA_CONTRAST) {
              recordSkipped(
                el.id,
                "color",
                "color",
                "Rejected CTA color patch because resulting button contrast is below 4.5:1 WCAG AA.",
              );
            } else {
              if (bgAllowed && normalizeHexUpper(el.backgroundColor) !== finalBg) {
                const prev = normalizeHexUpper(el.backgroundColor) ?? el.backgroundColor ?? "auto";
                el.backgroundColor = finalBg;
                const bucket = ensureBucket(el, "cta");
                bucket.categories.add("color");
                bucket.patch.backgroundColor = finalBg;
                bucket.structuredChanges.push(
                  mapPropertyToStructuredChange({
                    element: originalEl,
                    property: "backgroundColor",
                    originalValue: prev,
                    updatedValue: finalBg,
                  }),
                );
              }
              if (colorAllowed && normalizeHexUpper(el.color) !== finalFg) {
                const prev = normalizeHexUpper(el.color) ?? el.color ?? "auto";
                el.color = finalFg;
                const bucket = ensureBucket(el, "cta");
                bucket.categories.add("color");
                bucket.patch.color = finalFg;
                bucket.structuredChanges.push(
                  mapPropertyToStructuredChange({
                    element: originalEl,
                    property: "color",
                    originalValue: prev,
                    updatedValue: finalFg,
                  }),
                );
              }
            }
          }
        } else if (palette.surface && palette.textPrimary) {
          const bgAllowed = canModifyProperty(el.id, "backgroundColor", "color");
          const colorAllowed = canModifyProperty(el.id, "color", "color");
          const finalBg = bgAllowed
            ? palette.surface
            : normalizeHexUpper(el.backgroundColor) ?? "#FFFFFF";
          const finalFg = colorAllowed
            ? palette.textPrimary
            : normalizeHexUpper(el.color) ?? "#111622";

          if (computeWcagContrastRatio(finalFg, finalBg) < MIN_WCAG_AA_CONTRAST) {
            recordSkipped(
              el.id,
              "color",
              "color",
              "Rejected secondary button color patch because contrast is below 4.5:1 WCAG AA.",
            );
          } else {
            if (bgAllowed && normalizeHexUpper(el.backgroundColor) !== finalBg) {
              const prev = normalizeHexUpper(el.backgroundColor) ?? el.backgroundColor ?? "auto";
              el.backgroundColor = finalBg;
              const bucket = ensureBucket(el, "button");
              bucket.categories.add("color");
              bucket.patch.backgroundColor = finalBg;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "backgroundColor",
                  originalValue: prev,
                  updatedValue: finalBg,
                }),
              );
            }
            if (colorAllowed && normalizeHexUpper(el.color) !== finalFg) {
              const prev = normalizeHexUpper(el.color) ?? el.color ?? "auto";
              el.color = finalFg;
              const bucket = ensureBucket(el, "button");
              bucket.categories.add("color");
              bucket.patch.color = finalFg;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "color",
                  originalValue: prev,
                  updatedValue: finalFg,
                }),
              );
            }
            if (
              palette.borderSubtle &&
              canModifyProperty(el.id, "borderColor", "color") &&
              normalizeHexUpper(nextBorderColors[el.id]) !== palette.borderSubtle
            ) {
              const prevBorder = normalizeHexUpper(nextBorderColors[el.id]);
              nextBorderColors[el.id] = palette.borderSubtle;
              borderColorChanges[el.id] = {
                ...(prevBorder ? { from: prevBorder } : {}),
                to: palette.borderSubtle,
              };
              const bucket = ensureBucket(el, "button");
              bucket.categories.add("color");
              bucket.borderColor = palette.borderSubtle;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "borderColor",
                  originalValue: prevBorder ?? "none",
                  updatedValue: palette.borderSubtle,
                }),
              );
            }
          }
        }
      }

      if (includeTypography) {
        const targetFontSize = clampInt(visualSystem.typography.recommendedButtonSize, 14, 18);
        if (
          canModifyProperty(el.id, "fontSize", "typography") &&
          el.fontSize !== targetFontSize
        ) {
          const prevFs = el.fontSize !== undefined ? `${el.fontSize}px` : "auto";
          el.fontSize = targetFontSize;
          const bucket = ensureBucket(el, isPrimary ? "cta" : "button");
          bucket.categories.add("typography");
          bucket.patch.fontSize = targetFontSize;
          bucket.structuredChanges.push(
            mapPropertyToStructuredChange({
              element: originalEl,
              property: "fontSize",
              originalValue: prevFs,
              updatedValue: `${targetFontSize}px`,
            }),
          );
        }
        const targetWeight = 600;
        if (
          canModifyProperty(el.id, "fontWeight", "typography") &&
          (el.fontWeight ?? 400) < targetWeight
        ) {
          const prevFw = el.fontWeight !== undefined ? String(el.fontWeight) : "400";
          el.fontWeight = targetWeight;
          const bucket = ensureBucket(el, isPrimary ? "cta" : "button");
          bucket.categories.add("typography");
          bucket.patch.fontWeight = targetWeight;
          bucket.structuredChanges.push(
            mapPropertyToStructuredChange({
              element: originalEl,
              property: "fontWeight",
              originalValue: prevFw,
              updatedValue: String(targetWeight),
            }),
          );
        }
      }

      if (includeComponents) {
        const spec = (isPrimary ? componentSpecs.get("cta") : undefined) ?? componentSpecs.get("button");
        if (spec) {
          if (typeof spec.borderRadius === "number") {
            const nextRad = clampInt(spec.borderRadius, 4, 24);
            if (
              canModifyProperty(el.id, "borderRadius", "components") &&
              nextRad !== el.borderRadius
            ) {
              const prevRad = el.borderRadius !== undefined ? `${el.borderRadius}px` : "0px";
              el.borderRadius = nextRad;
              const bucket = ensureBucket(el, isPrimary ? "cta" : "button");
              bucket.categories.add("components");
              bucket.patch.borderRadius = nextRad;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "borderRadius",
                  originalValue: prevRad,
                  updatedValue: `${nextRad}px`,
                }),
              );
            }
          }
          if (typeof spec.padding === "number") {
            const nextPad = clampInt(Math.max(el.padding ?? 0, spec.padding), 8, 24);
            if (
              canModifyProperty(el.id, "padding", "components") &&
              nextPad !== el.padding
            ) {
              const prevPad = el.padding !== undefined ? `${el.padding}px` : "auto";
              el.padding = nextPad;
              const bucket = ensureBucket(el, isPrimary ? "cta" : "button");
              bucket.categories.add("components");
              bucket.patch.padding = nextPad;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "padding",
                  originalValue: prevPad,
                  updatedValue: `${nextPad}px`,
                }),
              );
            }
          }
          const requiredHeight = Math.max(
            el.height,
            spec.minHeightPx ?? MIN_INTERACTIVE_HEIGHT_PX,
            MIN_INTERACTIVE_HEIGHT_PX,
          );
          if (
            requiredHeight > el.height &&
            canModifyProperty(el.id, "height", "components")
          ) {
            const prevH = `${el.height}px`;
            el.height = requiredHeight;
            const bucket = ensureBucket(el, isPrimary ? "cta" : "button");
            bucket.categories.add("components");
            bucket.patch.height = requiredHeight;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "height",
                originalValue: prevH,
                updatedValue: `${requiredHeight}px`,
              }),
            );
          }
        }
      }
      continue;
    }

    if (el.type === "input") {
      if (includeColor && palette.surface && palette.textPrimary) {
        const bgAllowed = canModifyProperty(el.id, "backgroundColor", "color");
        const colorAllowed = canModifyProperty(el.id, "color", "color");
        const finalBg = bgAllowed
          ? palette.surface
          : normalizeHexUpper(el.backgroundColor) ?? "#FFFFFF";
        const finalFg = colorAllowed
          ? palette.textPrimary
          : normalizeHexUpper(el.color) ?? "#111622";

        if (computeWcagContrastRatio(finalFg, finalBg) >= MIN_WCAG_AA_CONTRAST) {
          if (bgAllowed && normalizeHexUpper(el.backgroundColor) !== finalBg) {
            const prev = normalizeHexUpper(el.backgroundColor) ?? el.backgroundColor ?? "auto";
            el.backgroundColor = finalBg;
            const bucket = ensureBucket(el, "input");
            bucket.categories.add("color");
            bucket.patch.backgroundColor = finalBg;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "backgroundColor",
                originalValue: prev,
                updatedValue: finalBg,
              }),
            );
          }
          if (colorAllowed && normalizeHexUpper(el.color) !== finalFg) {
            const prev = normalizeHexUpper(el.color) ?? el.color ?? "auto";
            el.color = finalFg;
            const bucket = ensureBucket(el, "input");
            bucket.categories.add("color");
            bucket.patch.color = finalFg;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "color",
                originalValue: prev,
                updatedValue: finalFg,
              }),
            );
          }
        } else {
          recordSkipped(
            el.id,
            "color",
            "color",
            "Rejected input color patch because contrast is below 4.5:1 WCAG AA.",
          );
        }

        if (
          palette.borderSubtle &&
          canModifyProperty(el.id, "borderColor", "color")
        ) {
          const surfaceHex = normalizeHexUpper(el.backgroundColor) ?? "#FFFFFF";
          const chosenBorder =
            computeWcagContrastRatio(palette.borderSubtle, surfaceHex) >= 1.15
              ? palette.borderSubtle
              : computeWcagContrastRatio("#CBD5E1", surfaceHex) >= 1.15
                ? "#CBD5E1"
                : palette.borderSubtle;
          if (normalizeHexUpper(nextBorderColors[el.id]) !== chosenBorder) {
            const prevBorder = normalizeHexUpper(nextBorderColors[el.id]);
            nextBorderColors[el.id] = chosenBorder;
            borderColorChanges[el.id] = {
              ...(prevBorder ? { from: prevBorder } : {}),
              to: chosenBorder,
            };
            const bucket = ensureBucket(el, "input");
            bucket.categories.add("color");
            bucket.borderColor = chosenBorder;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "borderColor",
                originalValue: prevBorder ?? "none",
                updatedValue: chosenBorder,
              }),
            );
          }
        }
      }

      if (el.alignment === "center") {
        const prevAlign = el.alignment;
        el.alignment = "left";
        const bucket = ensureBucket(el, "input");
        bucket.categories.add("components");
        bucket.patch.alignment = "left";
        bucket.structuredChanges.push(
          mapPropertyToStructuredChange({
            element: originalEl,
            property: "alignment",
            originalValue: prevAlign,
            updatedValue: "left",
            reason: "Aligns form input text to standard left entry edge",
          }),
        );
      }

      if (includeTypography) {
        const nextFs = clampInt(
          Math.max(el.fontSize ?? MIN_READABLE_BODY_PX, Math.min(16, visualSystem.typography.recommendedBodySize)),
          MIN_READABLE_BODY_PX,
          18,
        );
        if (canModifyProperty(el.id, "fontSize", "typography") && el.fontSize !== nextFs) {
          const prevFs = el.fontSize !== undefined ? `${el.fontSize}px` : "auto";
          el.fontSize = nextFs;
          const bucket = ensureBucket(el, "input");
          bucket.categories.add("typography");
          bucket.patch.fontSize = nextFs;
          bucket.structuredChanges.push(
            mapPropertyToStructuredChange({
              element: originalEl,
              property: "fontSize",
              originalValue: prevFs,
              updatedValue: `${nextFs}px`,
            }),
          );
        }
      }

      if (includeComponents) {
        const inputSpec = componentSpecs.get("input");
        if (inputSpec) {
          if (typeof inputSpec.borderRadius === "number") {
            const nextRad = clampInt(inputSpec.borderRadius, 4, 20);
            if (
              canModifyProperty(el.id, "borderRadius", "components") &&
              nextRad !== el.borderRadius
            ) {
              const prevRad = el.borderRadius !== undefined ? `${el.borderRadius}px` : "0px";
              el.borderRadius = nextRad;
              const bucket = ensureBucket(el, "input");
              bucket.categories.add("components");
              bucket.patch.borderRadius = nextRad;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "borderRadius",
                  originalValue: prevRad,
                  updatedValue: `${nextRad}px`,
                }),
              );
            }
          }
          if (typeof inputSpec.padding === "number") {
            const nextPad = clampInt(Math.max(el.padding ?? 0, inputSpec.padding), 8, 20);
            if (canModifyProperty(el.id, "padding", "components") && nextPad !== el.padding) {
              const prevPad = el.padding !== undefined ? `${el.padding}px` : "auto";
              el.padding = nextPad;
              const bucket = ensureBucket(el, "input");
              bucket.categories.add("components");
              bucket.patch.padding = nextPad;
              bucket.structuredChanges.push(
                mapPropertyToStructuredChange({
                  element: originalEl,
                  property: "padding",
                  originalValue: prevPad,
                  updatedValue: `${nextPad}px`,
                }),
              );
            }
          }
          const requiredHeight = Math.max(
            el.height,
            inputSpec.minHeightPx ?? MIN_INTERACTIVE_HEIGHT_PX,
            MIN_INTERACTIVE_HEIGHT_PX,
          );
          if (requiredHeight > el.height && canModifyProperty(el.id, "height", "components")) {
            const prevH = `${el.height}px`;
            el.height = requiredHeight;
            const bucket = ensureBucket(el, "input");
            bucket.categories.add("components");
            bucket.patch.height = requiredHeight;
            bucket.structuredChanges.push(
              mapPropertyToStructuredChange({
                element: originalEl,
                property: "height",
                originalValue: prevH,
                updatedValue: `${requiredHeight}px`,
              }),
            );
          }
        }
      }
      continue;
    }
  }

  // PASS 2: Text elements (evaluated AFTER canvas & containers so backdrop contrast is exact)
  for (let idx = 0; idx < nextElements.length; idx += 1) {
    const originalEl = document.elements[idx]!;
    const el = nextElements[idx]!;
    if (el.type !== "text") continue;

    const role = getElementRole(el, document);
    const tag = getElementTag(el, document);

    if (el.width <= 0 || el.height <= 0) {
      recordSkipped(el.id, "typography", "bounds", "Skipped text element with non-positive bounds.");
      continue;
    }
    if (!el.text || el.text.trim().length === 0) {
      recordSkipped(el.id, "typography", "text", "Skipped empty unmappable text placeholder.");
      continue;
    }
    if (isBrandOrProtectedElement(el, role, visualSystem)) {
      recordSkipped(el.id, "color", "brandLogo", "Preserved brand wordmark without restyling.");
      continue;
    }
    // Skip tiny 1-char icon glyphs so symbol icons don't scale or recolor unexpectedly
    if (el.text.trim().length <= 1 && el.width < 28 && el.height < 28) {
      recordSkipped(el.id, "typography", "iconGlyph", "Skipped compact icon/symbol glyph.");
      continue;
    }

    const heading = isHeadingElement(el, role, tag);
    const muted = !heading && isMutedTextElement(el, role, tag);

    if (includeColor) {
      const effectiveBackdrop = resolveEffectiveBackdropHex(
        el,
        nextElements,
        document,
        nextCanvasBg,
      );

      let chosenColor: string | undefined;
      if (muted && palette.textSecondary) {
        if (computeWcagContrastRatio(palette.textSecondary, effectiveBackdrop) >= MIN_WCAG_AA_CONTRAST) {
          chosenColor = palette.textSecondary;
        } else if (
          palette.textPrimary &&
          computeWcagContrastRatio(palette.textPrimary, effectiveBackdrop) >= MIN_WCAG_AA_CONTRAST
        ) {
          chosenColor = palette.textPrimary;
        }
      } else if (
        palette.textPrimary &&
        computeWcagContrastRatio(palette.textPrimary, effectiveBackdrop) >= MIN_WCAG_AA_CONTRAST
      ) {
        chosenColor = palette.textPrimary;
      }

      if (!chosenColor) {
        recordSkipped(
          el.id,
          "color",
          "color",
          `Rejected text color recommendation: contrast against ${effectiveBackdrop} is below 4.5:1 WCAG AA.`,
        );
      } else if (
        canModifyProperty(el.id, "color", "color") &&
        normalizeHexUpper(el.color) !== chosenColor
      ) {
        const prev = normalizeHexUpper(el.color) ?? el.color ?? "auto";
        el.color = chosenColor;
        const bucket = ensureBucket(el, heading ? "heading" : muted ? "muted-text" : "body");
        bucket.categories.add("color");
        bucket.patch.color = chosenColor;
        bucket.structuredChanges.push(
          mapPropertyToStructuredChange({
            element: originalEl,
            property: "color",
            originalValue: prev,
            updatedValue: chosenColor,
          }),
        );
      }
    }

    if (includeTypography) {
      if (document.source === "figma") {
        // Preserve fixed Figma spatial bounding boxes: nudge weights/scale conservatively so labels never wrap out of box
        const origFs = el.fontSize ?? (heading ? 24 : 14);
        const targetFontSize = heading
          ? clampInt(Math.max(origFs, Math.min(origFs + 4, visualSystem.typography.recommendedHeadingSize)), 18, 56)
          : muted
            ? clampInt(Math.max(12, origFs), 12, 15)
            : clampInt(Math.max(13, Math.min(origFs + 1, visualSystem.typography.recommendedBodySize)), 13, 18);
        const targetWeight = heading
          ? clampInt(Math.max(el.fontWeight ?? 600, visualSystem.typography.headingWeight), 600, 800)
          : clampInt(el.fontWeight ?? visualSystem.typography.bodyWeight, 400, 600);

        if (canModifyProperty(el.id, "fontSize", "typography") && el.fontSize !== targetFontSize) {
          const prevFs = el.fontSize !== undefined ? `${el.fontSize}px` : "auto";
          el.fontSize = targetFontSize;
          const bucket = ensureBucket(el, heading ? "heading" : muted ? "muted-text" : "body");
          bucket.categories.add("typography");
          bucket.patch.fontSize = targetFontSize;
          bucket.structuredChanges.push(
            mapPropertyToStructuredChange({
              element: originalEl,
              property: "fontSize",
              originalValue: prevFs,
              updatedValue: `${targetFontSize}px`,
            }),
          );
        }

        if (canModifyProperty(el.id, "fontWeight", "typography") && el.fontWeight !== targetWeight) {
          const prevFw = el.fontWeight !== undefined ? String(el.fontWeight) : "400";
          el.fontWeight = targetWeight;
          const bucket = ensureBucket(el, heading ? "heading" : muted ? "muted-text" : "body");
          bucket.categories.add("typography");
          bucket.patch.fontWeight = targetWeight;
          bucket.structuredChanges.push(
            mapPropertyToStructuredChange({
              element: originalEl,
              property: "fontWeight",
              originalValue: prevFw,
              updatedValue: String(targetWeight),
            }),
          );
        }
      } else {
        const recHeading = clampInt(visualSystem.typography.recommendedHeadingSize, 24, 60);
        const recBody = clampInt(visualSystem.typography.recommendedBodySize, MIN_READABLE_BODY_PX, 20);
        let targetFontSize: number;
        let targetWeight: number;

        if (heading) {
          const isPrimaryHeading =
            tag === "h1" ||
            role.includes("hero") ||
            (el.fontSize ?? maxHeadingFontSize) >= maxHeadingFontSize - 4;
          targetFontSize = isPrimaryHeading
            ? recHeading
            : clampInt(Math.max(recBody + 4, recHeading * 0.72), recBody + 4, recHeading - 2);
          targetWeight = clampInt(
            isPrimaryHeading
              ? visualSystem.typography.headingWeight
              : Math.max(600, visualSystem.typography.headingWeight - 100),
            400,
            800,
          );
        } else {
          targetFontSize = muted
            ? clampInt(Math.max(MIN_READABLE_BODY_PX, recBody - 2), MIN_READABLE_BODY_PX, 16)
            : recBody;
          targetWeight = clampInt(visualSystem.typography.bodyWeight, 400, 600);
        }

        if (canModifyProperty(el.id, "fontSize", "typography") && el.fontSize !== targetFontSize) {
          const prevFs = el.fontSize !== undefined ? `${el.fontSize}px` : "auto";
          el.fontSize = targetFontSize;
          const bucket = ensureBucket(el, heading ? "heading" : muted ? "muted-text" : "body");
          bucket.categories.add("typography");
          bucket.patch.fontSize = targetFontSize;
          bucket.structuredChanges.push(
            mapPropertyToStructuredChange({
              element: originalEl,
              property: "fontSize",
              originalValue: prevFs,
              updatedValue: `${targetFontSize}px`,
            }),
          );
        }

        if (
          canModifyProperty(el.id, "fontWeight", "typography") &&
          el.fontWeight !== targetWeight
        ) {
          const prevFw = el.fontWeight !== undefined ? String(el.fontWeight) : "400";
          el.fontWeight = targetWeight;
          const bucket = ensureBucket(el, heading ? "heading" : muted ? "muted-text" : "body");
          bucket.categories.add("typography");
          bucket.patch.fontWeight = targetWeight;
          bucket.structuredChanges.push(
            mapPropertyToStructuredChange({
              element: originalEl,
              property: "fontWeight",
              originalValue: prevFw,
              updatedValue: String(targetWeight),
            }),
          );
        }
      }
    }
  }

  const patches: CompiledVisualSystemPatch[] = Array.from(patchBuckets.values()).map((bucket) => ({
    elementId: bucket.elementId,
    elementLabel: bucket.elementLabel,
    role: bucket.role,
    categories: Array.from(bucket.categories),
    patch: bucket.patch,
    ...(bucket.borderColor ? { borderColor: bucket.borderColor } : {}),
    structuredChanges: bucket.structuredChanges.map((sc) => {
      const cat = sc.recommendationCategory ?? "components";
      return {
        ...sc,
        source: "design-recommendation" as const,
        recommendationCategory: cat,
        recommendationId:
          sc.recommendationId ??
          (cat === "color" ? colorRecId : cat === "typography" ? typoRecId : compRecId),
      };
    }),
  }));

  const structuredChanges: StructuredDesignChange[] = [];
  if (canvasBackgroundChanged) {
    structuredChanges.push({
      elementId: "document-canvas",
      elementLabel: "Page Canvas",
      property: "Visual System Canvas Background",
      propertyPath: "backgroundColor",
      originalValue: canvasBackgroundChanged.from,
      updatedValue: canvasBackgroundChanged.to,
      figmaCategory: "color",
      figmaProperty: "fills",
      source: "design-recommendation",
      recommendationCategory: "color",
      recommendationId: colorRecId,
      reason: `Canvas background updated for ${visualSystem.palette.rolesSummary}`,
    });
  }
  for (const patch of patches) {
    structuredChanges.push(...patch.structuredChanges);
  }

  const candidateDocument: EditorDocument = {
    ...document,
    backgroundColor: nextCanvasBg,
    elements: nextElements,
    ...(document.reconstruction
      ? {
          reconstruction: {
            ...document.reconstruction,
            borderColors: nextBorderColors,
          },
        }
      : Object.keys(nextBorderColors).length > 0
      ? {
          reconstruction: {
            source: document.source === "website-dom" ? "website-dom" : "screenshot-reconstruction",
            confidence: 0.7,
            extractedElementCount: nextElements.length,
            method: "visual-system-compiler",
            borderColors: nextBorderColors,
          },
        }
      : {}),
  };

  const safety = validatePreservedElementsAfterTransform(document, candidateDocument);
  const compiledDocument = safety.valid
    ? candidateDocument
    : reconcilePreservedDocumentElements(document, candidateDocument);

  const changedElementCount = patches.length;
  const changedPropertyCount = structuredChanges.length;
  const summaryMessage =
    changedPropertyCount === 0
      ? "No safe structural patches compiled for this category; existing elements and accessibility fixes remain intact."
      : `Compiled ${changedPropertyCount} token change${changedPropertyCount === 1 ? "" : "s"} across ${changedElementCount} element${changedElementCount === 1 ? "" : "s"}${canvasBackgroundChanged ? " plus canvas background" : ""}.`;

  return {
    visualSystemId: visualSystem.id,
    category,
    document: compiledDocument,
    ...(canvasBackgroundChanged ? { canvasBackgroundChanged } : {}),
    patches,
    structuredChanges,
    borderColorChanges,
    skipped,
    preservedAccessibilityFixes,
    changedElementCount,
    changedPropertyCount,
    summaryMessage,
  };
}

/**
 * Applies a compiled visual-system preview onto the canonical updatedDesign snapshot
 * WITHOUT altering approvedDesign or inflating audit/validation scores.
 */
export function applyVisualSystemToDesignSnapshot(
  currentSnapshot: DesignArtifactSnapshot,
  compileResult: VisualSystemCompileResult,
): {
  snapshot: DesignArtifactSnapshot;
  changedPropertyCount: number;
  summaryMessage: string;
} {
  if (compileResult.changedPropertyCount === 0) {
    return {
      snapshot: currentSnapshot,
      changedPropertyCount: 0,
      summaryMessage: compileResult.summaryMessage,
    };
  }

  const mergedSummaries = [...currentSnapshot.appliedChangesSummary];
  for (const incoming of compileResult.structuredChanges) {
    const existingIdx = mergedSummaries.findIndex(
      (s) => s.elementId === incoming.elementId && s.propertyPath === incoming.propertyPath,
    );
    if (existingIdx >= 0) {
      mergedSummaries[existingIdx] = {
        ...incoming,
        originalValue: mergedSummaries[existingIdx]!.originalValue,
      };
    } else {
      mergedSummaries.push(incoming);
    }
  }

  const baselineDoc = currentSnapshot.baselineDocument ?? currentSnapshot.document;
  const nextSnapshot = createDesignSnapshot(
    compileResult.document,
    currentSnapshot.projectName,
    currentSnapshot.appliedChangeIds,
    mergedSummaries,
    currentSnapshot.revision + 1,
    baselineDoc,
  );

  return {
    snapshot: nextSnapshot,
    changedPropertyCount: compileResult.changedPropertyCount,
    summaryMessage: `Staged ${compileResult.changedPropertyCount} visual system change${compileResult.changedPropertyCount === 1 ? "" : "s"} into Updated Design (rev #${nextSnapshot.revision}). Approve and Validate above to re-score.`,
  };
}
