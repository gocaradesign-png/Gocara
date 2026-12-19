import {
  computeWcagContrastRatio,
  normalizeHexUpper,
} from "../audit/dual-axis-engine.ts";
import type {
  AccessibilityHandoff,
  ComponentHandoff,
  ComponentHandoffKind,
  DesignTokenBundle,
  DeveloperHandoff,
  ResponsiveBehavior,
} from "../domain/code-generation.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import { computeFigmaDocumentHash } from "../figma/sync-status.ts";
import type { DesignArtifactSnapshot, DesignValidationReport } from "../workspace/dual-pane-helpers.ts";
import {
  extractColorTokens,
  extractSpacingTokens,
  extractTypographyTokens,
} from "./bundle.ts";

function isValidHex(val?: string): string | undefined {
  if (!val) return undefined;
  return normalizeHexUpper(val);
}

function resolveLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Extracts exact design tokens present in approvedDesign.document without inventing arbitrary
 * heuristics (e.g., if 12px spacing exists, 12px is kept as 12px).
 */
export function extractDesignTokenBundle(doc: EditorDocument): DesignTokenBundle {
  const colorEntries = extractColorTokens(doc);
  const typoSummary = extractTypographyTokens(doc.elements);
  const spacingRaw = extractSpacingTokens(doc.elements);

  const canvasBg = isValidHex(doc.backgroundColor);
  const containers = doc.elements.filter((e) => e.type === "container" && e.id !== "figma-root-frame");
  const buttons = doc.elements.filter((e) => e.type === "button");
  const inputs = doc.elements.filter((e) => e.type === "input");
  const images = doc.elements.filter((e) => e.type === "image");
  const texts = doc.elements.filter((e) => e.type === "text");

  const surfaceHex = isValidHex(containers[0]?.backgroundColor);
  const primaryBtnBg = isValidHex(buttons[0]?.backgroundColor);
  const secondaryBtnBg = isValidHex(buttons[1]?.backgroundColor);
  const primaryTextColor = isValidHex(texts[0]?.color);

  // Determine muted text deterministically from remaining text colors
  const otherTextHexes = texts
    .map((t) => isValidHex(t.color))
    .filter((h): h is string => Boolean(h && h !== primaryTextColor));
  const mutedTextColor = otherTextHexes[0];

  const borderColors = doc.reconstruction?.borderColors ?? {};
  const borders: DesignTokenBundle["borders"] = [];
  for (const [elId, rawHex] of Object.entries(borderColors)) {
    const hex = isValidHex(rawHex);
    if (hex) {
      borders.push({ elementId: elId, widthPx: 1, color: hex, style: "solid" });
    }
  }
  const primaryBorder = borders[0]?.color;

  // Typography hierarchy from real observed sizes only
  const uniqueSizesDesc = [...typoSummary.fontSizes].sort((a, b) => b - a);
  const roleNames: Array<"headingXL" | "headingL" | "headingM" | "body" | "caption"> = [
    "headingXL",
    "headingL",
    "headingM",
    "body",
    "caption",
  ];
  const scale: DesignTokenBundle["typography"]["scale"] = uniqueSizesDesc
    .slice(0, roleNames.length)
    .map((size, idx) => {
      const matching = typoSummary.rules.find((t) => t.fontSize === size);
      const role =
        uniqueSizesDesc.length <= 2
          ? idx === 0 && size >= 20
            ? "headingL"
            : "body"
          : roleNames[idx]!;
      return {
        role,
        fontSizePx: size,
        fontWeight: matching?.fontWeight ?? (size >= 22 ? 700 : 400),
        lineHeight: size >= 24 ? 1.2 : 1.5,
      };
    });

  // Exact spacing values observed (never quantized to a foreign scale)
  const spacingSet = new Set<number>();
  for (const p of spacingRaw.paddings) spacingSet.add(Math.round(p));
  for (const m of spacingRaw.margins) spacingSet.add(Math.round(m));
  const valuesPx = [...spacingSet].filter((v) => v > 0).sort((a, b) => a - b);
  const spacingKeys: Array<"xs" | "sm" | "md" | "lg" | "xl"> = ["xs", "sm", "md", "lg", "xl"];
  const namedSpacing: Partial<Record<"xs" | "sm" | "md" | "lg" | "xl", number>> = {};
  valuesPx.slice(0, 5).forEach((val, idx) => {
    namedSpacing[spacingKeys[idx]!] = val;
  });

  // Exact radii observed
  const radiiValues = [...new Set(spacingRaw.radii.map((r) => Math.round(r)))]
    .filter((v) => v >= 0)
    .sort((a, b) => a - b);
  const radiusKeys: Array<"sm" | "md" | "lg" | "full"> = ["sm", "md", "lg", "full"];
  const namedRadius: Partial<Record<"sm" | "md" | "lg" | "full", number>> = {};
  radiiValues.slice(0, 4).forEach((val, idx) => {
    namedRadius[radiusKeys[idx]!] = val;
  });

  const alignments = [
    ...new Set(
      doc.elements
        .map((e) => e.alignment)
        .filter((a): a is "left" | "center" | "right" => a === "left" || a === "center" || a === "right"),
    ),
  ];

  const palette = colorEntries.map((entry, idx) => ({
    name: `color-${idx + 1}`,
    hex: entry.hex.toUpperCase(),
    role: entry.roles.join("/"),
    usageCount: entry.usageCount,
  }));

  const interactiveStates: DesignTokenBundle["colors"]["interactiveStates"] = {
    ...(primaryBtnBg ? { hoverBackground: primaryBtnBg } : {}),
    ...(primaryTextColor ? { focusOutline: primaryTextColor } : {}),
  };

  return {
    colors: {
      ...(canvasBg ? { canvasBackground: canvasBg } : {}),
      ...(surfaceHex ? { surface: surfaceHex } : {}),
      ...(primaryBtnBg ? { primary: primaryBtnBg } : {}),
      ...(secondaryBtnBg ? { secondary: secondaryBtnBg } : {}),
      ...(primaryBtnBg ? { accent: primaryBtnBg } : {}),
      ...(primaryTextColor ? { text: primaryTextColor } : {}),
      ...(mutedTextColor ? { mutedText: mutedTextColor } : {}),
      ...(primaryBorder ? { border: primaryBorder } : {}),
      interactiveStates,
      palette,
    },
    typography: {
      fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      scale,
    },
    spacing: {
      valuesPx,
      named: namedSpacing,
      paddingValuesPx: [...new Set(spacingRaw.paddings.map((v) => Math.round(v)))].sort((a, b) => a - b),
      marginValuesPx: [...new Set(spacingRaw.margins.map((v) => Math.round(v)))].sort((a, b) => a - b),
      gapValuesPx: [],
    },
    radius: {
      valuesPx: radiiValues,
      named: namedRadius,
    },
    borders,
    shadows: [],
    dimensions: {
      buttons: buttons.map((b) => ({
        id: b.id,
        label: b.text?.trim() || "Action Button",
        widthPx: Math.round(b.width),
        heightPx: Math.round(b.height),
      })),
      inputs: inputs.map((inp) => ({
        id: inp.id,
        label: inp.text?.trim() || "Input",
        widthPx: Math.round(inp.width),
        heightPx: Math.round(inp.height),
      })),
      cards: containers.map((c) => ({
        id: c.id,
        widthPx: Math.round(c.width),
        heightPx: Math.round(c.height),
      })),
      images: images.map((im) => ({
        id: im.id,
        label: im.text?.trim() || im.id,
        widthPx: Math.round(im.width),
        heightPx: Math.round(im.height),
      })),
      sections: containers
        .filter((c) => c.width >= Math.round(doc.width * 0.6))
        .map((c) => ({ id: c.id, widthPx: Math.round(c.width), heightPx: Math.round(c.height) })),
    },
    layout: {
      containerWidthPx: Math.round(doc.width),
      containerHeightPx: Math.round(doc.height),
      alignments: alignments.length > 0 ? alignments : ["left"],
      paddingsPx: [...new Set(spacingRaw.paddings.map((v) => Math.round(v)))].sort((a, b) => a - b),
      marginsPx: [...new Set(spacingRaw.margins.map((v) => Math.round(v)))].sort((a, b) => a - b),
    },
  };
}

function classifyElementKind(el: EditableElement, doc: EditorDocument): ComponentHandoffKind {
  const role = (doc.reconstruction?.elementRoles?.[el.id] ?? "").toLowerCase();
  const textLower = (el.text ?? "").toLowerCase();
  if (role === "nav" || role.includes("header") || el.y <= 90 && el.width >= doc.width * 0.7 && el.type === "container") {
    return role === "nav" ? "Navigation" : "Header";
  }
  if (role.includes("footer") || (el.y >= doc.height * 0.78 && el.type === "container")) {
    return "Footer";
  }
  if (el.type === "button") return "Button";
  if (el.type === "input") return "Input";
  if (el.type === "image") return "Image";
  if (el.type === "text") {
    if ((el.fontSize ?? 0) >= 24 && el.y <= Math.round(doc.height * 0.45)) return "Hero";
    return "TextBlock";
  }
  if (textLower.includes("badge") || (el.width <= 160 && el.height <= 32)) return "Badge";
  if (el.width >= doc.width * 0.65) return "Section";
  return "Card";
}

function buildComponentNode(
  el: EditableElement,
  doc: EditorDocument,
  tokens: DesignTokenBundle,
): ComponentHandoff {
  const kind = classifyElementKind(el, doc);
  const role = (doc.reconstruction?.elementRoles?.[el.id] ?? "").toLowerCase();
  const borderColor = isValidHex(doc.reconstruction?.borderColors?.[el.id]);
  const fontSize = el.fontSize ?? (kind === "Hero" ? 28 : 16);
  const fontWeight = el.fontWeight ?? (kind === "Hero" || kind === "Button" ? 700 : 400);
  const fg = isValidHex(el.color);
  const bg = isValidHex(el.backgroundColor);

  const states: string[] = [];
  if (el.type === "button") states.push("default", "hover", "focus-visible");
  else if (el.type === "input") states.push("default", "focus", "disabled");
  else states.push("default");

  const accessibilityNotes: string[] = [];
  if (el.type === "button") {
    accessibilityNotes.push(
      el.height >= 44
        ? `Meets W3C >= 44px touch target height (${Math.round(el.height)}px).`
        : `Height is ${Math.round(el.height)}px (below 44px target minimum).`,
    );
    accessibilityNotes.push("Render as native <button> with visible :focus-visible outline.");
  } else if (el.type === "input") {
    accessibilityNotes.push("Pair with an explicit <label> and keyboard focus ring.");
  } else if (el.type === "image") {
    accessibilityNotes.push(
      role.includes("logo") || role.includes("brand")
        ? "Brand/logo asset preserved; supply real SVG/PNG with descriptive alt text."
        : "Include meaningful alt text or alt=\"\" if decorative.",
    );
  }
  if (fg && bg) {
    const ratio = computeWcagContrastRatio(fg, bg);
    accessibilityNotes.push(`Measured foreground/background contrast: ${ratio.toFixed(1)}:1.`);
  }

  return {
    id: `comp-${el.id}`,
    name: el.text?.trim() ? `${kind}: ${el.text.trim().slice(0, 32)}` : `${kind} (${el.id})`,
    kind,
    elementId: el.id,
    ...(el.figmaNodeId ? { figmaNodeId: el.figmaNodeId } : {}),
    dimensions: {
      widthPx: Math.round(el.width),
      heightPx: Math.round(el.height),
      ...(typeof el.padding === "number" ? { paddingPx: Math.round(el.padding) } : {}),
      ...(typeof el.margin === "number" ? { marginPx: Math.round(el.margin) } : {}),
      ...(el.alignment ? { alignment: el.alignment } : {}),
    },
    ...(el.type === "text" || el.type === "button" || el.type === "input"
      ? {
          typography: {
            fontFamily: tokens.typography.fontFamily,
            fontSizePx: Math.round(fontSize),
            fontWeight,
            lineHeight: fontSize >= 24 ? 1.2 : 1.5,
            ...(fg ? { color: fg } : {}),
          },
        }
      : {}),
    colors: {
      ...(fg ? { color: fg } : {}),
      ...(bg ? { backgroundColor: bg } : {}),
      ...(borderColor ? { borderColor } : {}),
    },
    ...(borderColor ? { border: { widthPx: 1, color: borderColor, style: "solid" as const } } : {}),
    ...(typeof el.borderRadius === "number" ? { radiusPx: Math.round(el.borderRadius) } : {}),
    states,
    children: [],
    responsiveNotes: [
      el.width >= Math.round(doc.width * 0.6)
        ? "Fluid max-width container adapts to smaller viewports."
        : "Wraps cleanly inside flex/grid flow on narrow viewports (platform adaptation).",
    ],
    accessibilityNotes,
    ...(el.type === "image"
      ? {
          assetMetadata: {
            preserved: true as const,
            role: role || "image",
            label: el.text?.trim() || el.id,
            needsManualSupply: true,
          },
        }
      : {}),
  };
}

/**
 * Builds an evidence-based component inventory (filtering out unstyled invisible spacer containers).
 */
export function extractComponentInventory(
  doc: EditorDocument,
  tokens: DesignTokenBundle,
): { tree: ComponentHandoff[]; flat: ComponentHandoff[] } {
  const candidates = doc.elements.filter((el) => {
    if (el.id === "figma-root-frame") return false;
    if (el.type === "container") {
      const hasVisualProps =
        Boolean(el.text?.trim()) ||
        Boolean(el.backgroundColor && el.backgroundColor.toLowerCase() !== "transparent") ||
        Boolean(doc.reconstruction?.borderColors?.[el.id]) ||
        typeof el.padding === "number" ||
        typeof el.borderRadius === "number";
      return hasVisualProps;
    }
    return true;
  });

  const nodes = candidates.map((el) => buildComponentNode(el, doc, tokens));

  const containers = nodes.filter(
    (n) => n.kind === "Header" || n.kind === "Navigation" || n.kind === "Section" || n.kind === "Card" || n.kind === "Footer",
  );
  const leaves = nodes.filter((n) => !containers.includes(n));

  // Nest leaves inside containing container bounds cleanly when enclosed
  const assignedIds = new Set<string>();
  const rawElMap = new Map(doc.elements.map((e) => [e.id, e]));

  for (const leaf of leaves) {
    const leafEl = rawElMap.get(leaf.elementId);
    if (!leafEl) continue;
    const cx = leafEl.x + leafEl.width / 2;
    const cy = leafEl.y + leafEl.height / 2;
    const host = containers.find((c) => {
      const cEl = rawElMap.get(c.elementId);
      if (!cEl) return false;
      return cx >= cEl.x && cx <= cEl.x + cEl.width && cy >= cEl.y && cy <= cEl.y + cEl.height;
    });
    if (host) {
      host.children.push(leaf);
      assignedIds.add(leaf.id);
    }
  }

  const topLevelNodes = nodes.filter((n) => !assignedIds.has(n.id));
  const pageRoot: ComponentHandoff = {
    id: "comp-page-root",
    name: "Page",
    kind: "Page",
    elementId: doc.id,
    dimensions: {
      widthPx: Math.round(doc.width),
      heightPx: Math.round(doc.height),
    },
    colors: {
      ...(tokens.colors.canvasBackground ? { backgroundColor: tokens.colors.canvasBackground } : {}),
    },
    states: ["default"],
    children: topLevelNodes,
    responsiveNotes: [
      `Base canvas captured at ${Math.round(doc.width)}×${Math.round(doc.height)}px.`,
    ],
    accessibilityNotes: ["Wrap primary regions inside <main> with one top-level <h1>."],
  };

  return { tree: [pageRoot], flat: nodes };
}

export function formatTokensCss(tokens: DesignTokenBundle): string {
  const lines: string[] = [":root {"];
  if (tokens.colors.canvasBackground) lines.push(`  --color-background: ${tokens.colors.canvasBackground};`);
  if (tokens.colors.surface) lines.push(`  --color-surface: ${tokens.colors.surface};`);
  if (tokens.colors.text) lines.push(`  --color-text: ${tokens.colors.text};`);
  if (tokens.colors.mutedText) lines.push(`  --color-muted: ${tokens.colors.mutedText};`);
  if (tokens.colors.primary) lines.push(`  --color-primary: ${tokens.colors.primary};`);
  if (tokens.colors.accent) lines.push(`  --color-accent: ${tokens.colors.accent};`);
  if (tokens.colors.border) lines.push(`  --color-border: ${tokens.colors.border};`);
  lines.push(`  --font-sans: ${tokens.typography.fontFamily};`);
  for (const t of tokens.typography.scale) {
    lines.push(`  --font-size-${t.role}: ${t.fontSizePx}px;`);
  }
  for (const [key, val] of Object.entries(tokens.spacing.named)) {
    if (typeof val === "number") lines.push(`  --space-${key}: ${val}px;`);
  }
  for (const [key, val] of Object.entries(tokens.radius.named)) {
    if (typeof val === "number") lines.push(`  --radius-${key}: ${val}px;`);
  }
  lines.push("}");
  return lines.join("\n");
}

function buildResponsiveBehavior(doc: EditorDocument): ResponsiveBehavior {
  const isWebsiteDom = doc.source === "website-dom";
  return {
    evidenceStatus: isWebsiteDom ? "partial" : "not-available",
    summary: isWebsiteDom
      ? `Responsive evidence: Partial — captured at ${Math.round(doc.width)}×${Math.round(doc.height)}px; fluid wrapping applied for narrower viewports.`
      : `Responsive evidence: Not available — single ${Math.round(doc.width)}×${Math.round(doc.height)}px representation supplied; mobile stacking is a target-platform adaptation.`,
    desktopBehavior: `Renders at up to ${Math.min(1280, Math.round(doc.width))}px max-width with multi-column grid sections where containers allow.`,
    tabletBehavior: "Platform adaptation: content containers switch to fluid width with auto-fit wrapping.",
    mobileBehavior: "Platform adaptation: horizontal action rows wrap cleanly and buttons maintain >= 44px touch targets.",
    behaviors: [
      {
        rule: `Source layout dimensions measured at ${Math.round(doc.width)}×${Math.round(doc.height)}px.`,
        source: "evidence-backed",
      },
      {
        rule: "Narrow-viewport wrapping & stacking generated as safe responsive CSS grid/flex adaptation.",
        source: "platform-adaptation",
      },
    ],
  };
}

function buildAccessibilityHandoff(
  doc: EditorDocument,
  validationReport: DesignValidationReport | null,
): AccessibilityHandoff {
  const canvasBg = isValidHex(doc.backgroundColor) ?? "#FFFFFF";
  const targetSizeChecks = doc.elements
    .filter((e) => e.type === "button" || e.type === "input")
    .map((e) => ({
      elementId: e.id,
      label: e.text?.trim() || e.id,
      heightPx: Math.round(e.height),
      passesMinimum: e.height >= 44,
    }));

  const textSizes = doc.elements
    .filter((e) => e.type === "text" && typeof e.fontSize === "number")
    .map((e) => e.fontSize!);
  const readableTypographyPass = textSizes.length === 0 || textSizes.every((s) => s >= 12);

  let contrastStatus: AccessibilityHandoff["contrastStatus"] =
    validationReport?.summary.wcagContrastPass === true
      ? "pass"
      : validationReport?.summary.wcagContrastPass === false
        ? "warning"
        : "unknown";

  if (contrastStatus === "unknown") {
    const contrastRatios = doc.elements
      .map((el) => {
        const fg = isValidHex(el.color);
        const bg = isValidHex(el.backgroundColor) ?? canvasBg;
        return fg && bg ? computeWcagContrastRatio(fg, bg) : null;
      })
      .filter((r): r is number => r !== null);
    if (contrastRatios.length > 0) {
      contrastStatus = contrastRatios.every((r) => r >= 4.5) ? "pass" : "warning";
    }
  }

  const imageAltRequirements = doc.elements
    .filter((e) => e.type === "image")
    .map((im) => ({
      elementId: im.id,
      label: im.text?.trim() || im.id,
      requirement: `Provide descriptive alt text for "${im.text?.trim() || im.id}" and supply verified asset binary manually.`,
    }));

  const isLight = resolveLuminance(canvasBg) >= 0.5;
  return {
    contrastStatus,
    contrastSummary:
      contrastStatus === "pass"
        ? "Validated WCAG AA contrast preserved across foreground/background pairs."
        : contrastStatus === "warning"
          ? "One or more color pairs require manual contrast review before production deployment."
          : `Contrast evaluated on ${isLight ? "light" : "dark"} canvas (${canvasBg}).`,
    semanticRecommendations: [
      "Use landmark elements (<header>, <nav>, <main>, <section>, <footer>) matching component hierarchy.",
      "Preserve heading level order (<h1> followed by <h2>/<p>) and native <button> controls.",
    ],
    keyboardAndFocusNotes: [
      "Retain visible :focus-visible outlines on all interactive buttons, links, and form inputs.",
      "Ensure natural DOM tab order follows top-to-bottom visual reading sequence.",
    ],
    targetSizeChecks,
    readableTypographyPass,
    imageAltRequirements,
  };
}

export function buildDeveloperHandoff(params: {
  projectId: string;
  projectName: string;
  approvedDesign: DesignArtifactSnapshot;
  validationReport: DesignValidationReport;
}): DeveloperHandoff {
  const { projectId, projectName, approvedDesign, validationReport } = params;
  const doc = approvedDesign.document;
  const tokens = extractDesignTokenBundle(doc);
  const { tree, flat } = extractComponentInventory(doc, tokens);
  const tokensCss = formatTokensCss(tokens);
  const tokensJson = JSON.stringify(tokens, null, 2);
  const responsive = buildResponsiveBehavior(doc);
  const accessibility = buildAccessibilityHandoff(doc, validationReport);

  const limitations: string[] = [];
  if (doc.elements.some((e) => e.type === "image")) {
    limitations.push("Brand/logo and image assets preserve metadata only and require supplying actual image files.");
  }
  if (doc.source === "screenshot-reconstruction") {
    limitations.push("Derived from screenshot reconstruction; verify exact vector curves and font families against design files.");
  }

  return {
    projectId,
    projectName,
    source: doc.source ?? "manual",
    approvedSnapshotId: approvedDesign.id,
    approvedRevision: approvedDesign.revision,
    approvedDesignHash: computeFigmaDocumentHash(doc),
    validationStatus: validationReport.summary.passed && !validationReport.validationFailed ? "passed" : "failed",
    auditScore: validationReport.validatedScore,
    validatedAt: validationReport.validatedAt,
    tokens,
    tokensCss,
    tokensJson,
    componentTree: tree,
    components: flat,
    responsive,
    accessibility,
    limitations,
  };
}
