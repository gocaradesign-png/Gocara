import {
  computeWcagContrastRatio,
  normalizeHexUpper,
} from "../audit/dual-axis-engine.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import {
  applyFixesToDesignSnapshot,
  createDesignSnapshot,
  resolveElementBackdropColor,
  type DesignArtifactSnapshot,
  type DualPaneFixItem,
  type FixPropertyChange,
  type StructuredDesignChange,
} from "./dual-pane-helpers.ts";

export type ManualEditablePropertyKey =
  | "text"
  | "backgroundColor"
  | "color"
  | "borderColor"
  | "fontSize"
  | "fontWeight"
  | "padding"
  | "margin"
  | "borderRadius"
  | "width"
  | "height"
  | "alignment";

export interface SingleIssueAiProposal {
  issueId: string;
  issueNumber: number;
  issueTitle: string;
  targetElementId: string;
  targetElementLabel: string;
  valid: boolean;
  rejectionReason?: string;
  proposedFixItem: DualPaneFixItem;
  changes: FixPropertyChange[];
  structuredChange?: StructuredDesignChange;
  previewDocument: EditorDocument;
  previewHtml: string;
}

export interface IssueSummaryCounts {
  found: number;
  resolved: number;
  aiFixed: number;
  manuallyFixed: number;
  stagedTotal: number;
  remaining: number;
}

/**
 * Computes real-time summary counts strictly from issue state (never hardcoded).
 */
export function computeIssueSummaryCounts(fixes: ReadonlyArray<DualPaneFixItem>): IssueSummaryCounts {
  const found = fixes.length;
  const resolvedFixes = fixes.filter((f) => f.status === "validated");
  const resolved = resolvedFixes.length;
  const aiFixed = resolvedFixes.filter((f) => f.fixOrigin !== "manual-fix").length;
  const manuallyFixed = resolvedFixes.filter((f) => f.fixOrigin === "manual-fix").length;
  const stagedTotal = fixes.filter((f) => f.applied && f.status === "fixed").length;
  const remaining = Math.max(0, found - resolved);

  return {
    found,
    resolved,
    aiFixed,
    manuallyFixed,
    stagedTotal,
    remaining,
  };
}

/**
 * Exposes ONLY properties relevant to fixing a specific audit issue in the Manual Editor.
 */
export function getRelevantManualPropertiesForIssue(
  fix: DualPaneFixItem,
  element: EditableElement | undefined,
): ManualEditablePropertyKey[] {
  const cat = fix.category ?? "consistency";
  const isButton = element?.type === "button" || element?.type === "input";

  if (isButton && (cat === "accessibility" || cat === "color-contrast" || cat === "cta-clarity")) {
    const props: ManualEditablePropertyKey[] = ["backgroundColor", "color", "height", "padding", "borderRadius", "fontSize", "fontWeight"];
    if (cat === "cta-clarity") props.unshift("text");
    return props;
  }

  switch (cat) {
    case "color-contrast":
      return ["backgroundColor", "color", "borderColor"];
    case "typography":
    case "visual-hierarchy":
      return ["fontSize", "fontWeight", "alignment", ...(isButton ? ["backgroundColor", "color"] as ManualEditablePropertyKey[] : [])];
    case "layout-spacing":
      return ["padding", "margin", "alignment"];
    case "accessibility":
      return ["width", "height", ...(isButton ? ["padding", "borderRadius", "backgroundColor", "color"] as ManualEditablePropertyKey[] : [])];
    case "alignment":
      return ["alignment", "padding", "margin"];
    case "cta-clarity":
      return ["text", "backgroundColor", "color", "padding", "borderRadius"];
    default:
      return isButton
        ? ["backgroundColor", "color", "height", "padding", "borderRadius", "fontSize"]
        : ["backgroundColor", "color", "fontSize", "padding", "borderRadius", "alignment"];
  }
}

function isProtectedBrandOrMedia(el: EditableElement, doc: EditorDocument): string | null {
  if (el.width <= 0 || el.height <= 0) return "Element bounds are invalid.";
  if (el.type === "image") return "Media/image assets cannot be overwritten by automated fixes.";
  const role = (doc.reconstruction?.elementRoles?.[el.id] ?? "").toLowerCase();
  if (role.includes("logo") || role.includes("brand")) {
    return "Brand/logo identity elements are protected from automated mutations.";
  }
  return null;
}

/**
 * Generates a single-issue, deterministic, safety-checked AI fix proposal and non-destructive preview
 * WITHOUT mutating canonical updatedDesign, approvedDesign, or audit scores.
 */
export function proposeSingleIssueAiFix(params: {
  fix: DualPaneFixItem;
  currentSnapshot: DesignArtifactSnapshot;
  allFixes: ReadonlyArray<DualPaneFixItem>;
}): SingleIssueAiProposal {
  const { fix, currentSnapshot, allFixes } = params;
  const doc = currentSnapshot.document;

  const targetEl = fix.targetElementId
    ? doc.elements.find((e) => e.id === fix.targetElementId)
    : undefined;

  const failProposal = (reason: string): SingleIssueAiProposal => ({
    issueId: fix.id,
    issueNumber: fix.number,
    issueTitle: fix.title,
    targetElementId: fix.targetElementId ?? "unresolved",
    targetElementLabel: targetEl?.text?.trim() || fix.affectedElementName || fix.targetElementId || "Unresolved element",
    valid: false,
    rejectionReason: reason,
    proposedFixItem: {
      ...fix,
      applyStatus: "failed",
      applyError: reason,
    },
    changes: [],
    previewDocument: doc,
    previewHtml: currentSnapshot.html,
  });

  if (!fix.targetElementId || !targetEl) {
    return failProposal("Target element could not be resolved in the current document.");
  }

  const protectedReason = isProtectedBrandOrMedia(targetEl, doc);
  if (protectedReason) {
    return failProposal(protectedReason);
  }

  if (!fix.patch || Object.keys(fix.patch).length === 0) {
    return failProposal("No safe structured property patch could be derived for this issue.");
  }

  // Validate every proposed property before generating preview
  const patchEntries = Object.entries(fix.patch) as Array<[keyof EditableElement, unknown]>;
  const safePatch: Partial<EditableElement> = {};
  const changes: FixPropertyChange[] = [];

  for (const [prop, val] of patchEntries) {
    if (val === undefined) continue;

    // Conflict check against OTHER already-applied fixes OR prior manual edits targeting the exact same (elementId, property)
    const conflictingApplied = allFixes.find(
      (other) =>
        other.id !== fix.id &&
        other.applied &&
        other.targetElementId === targetEl.id &&
        other.patch &&
        other.patch[prop] !== undefined &&
        !Object.is(other.patch[prop], val),
    );
    if (conflictingApplied) {
      return failProposal(
        `Conflicts with already-applied Issue #${conflictingApplied.number} (${conflictingApplied.title}) on property "${String(prop)}".`,
      );
    }

    const conflictingSummary = currentSnapshot.appliedChangesSummary.find(
      (s) =>
        s.elementId === targetEl.id &&
        s.issueId !== fix.id &&
        (s.figmaProperty === String(prop) || s.propertyPath === String(prop)) &&
        s.updatedValue !== String(val),
    );
    if (conflictingSummary) {
      return failProposal(
        `Conflicts with existing ${conflictingSummary.source === "manual-fix" ? "Manual Fix" : "applied change"} on "${String(prop)}" (${conflictingSummary.updatedValue}).`,
      );
    }

    if (prop === "height" && (targetEl.type === "button" || targetEl.type === "input")) {
      const h = Number(val);
      if (!Number.isFinite(h) || h < 44) {
        return failProposal(`Proposed height (${String(val)}px) violates >= 44px minimum touch target.`);
      }
      safePatch.height = Math.round(h);
    } else if (prop === "fontSize") {
      const fs = Number(val);
      if (!Number.isFinite(fs) || fs < 14 || fs > 72) {
        return failProposal(`Proposed fontSize (${String(val)}px) is outside safe [14, 72] range.`);
      }
      safePatch.fontSize = Math.round(fs);
    } else if (prop === "color" || prop === "backgroundColor") {
      const hex = typeof val === "string" ? normalizeHexUpper(val) : undefined;
      if (!hex) {
        return failProposal(`Invalid color token "${String(val)}".`);
      }
      safePatch[prop] = hex;
    } else if (prop === "text") {
      if (typeof val !== "string" || val.trim().length === 0 || /<[^>]+>/.test(val)) {
        return failProposal("Unsafe or empty text replacement rejected.");
      }
      safePatch.text = val.trim().slice(0, 120);
    } else {
      (safePatch as Record<string, unknown>)[prop] = val;
    }

    changes.push({
      property: String(prop),
      label: String(prop),
      from: String(targetEl[prop] ?? "auto"),
      to: String((safePatch as Record<string, unknown>)[prop] ?? val),
      reason: fix.recommendation ?? fix.whyItHurtsConversion,
    });
  }

  // Simulate element change and verify resulting WCAG AA contrast (>= 4.5:1) when colors change
  const simulatedEl: EditableElement = { ...targetEl, ...safePatch };
  if (safePatch.color !== undefined || safePatch.backgroundColor !== undefined) {
    const fg = normalizeHexUpper(simulatedEl.color);
    const bg =
      simulatedEl.type === "button" || simulatedEl.type === "input"
        ? normalizeHexUpper(simulatedEl.backgroundColor) ??
          normalizeHexUpper(resolveElementBackdropColor(simulatedEl, doc))
        : normalizeHexUpper(resolveElementBackdropColor(simulatedEl, doc));

    if (!fg || !bg || computeWcagContrastRatio(fg, bg) < 4.5) {
      return failProposal(
        `Rejected AI color fix: resulting contrast (${simulatedEl.color ?? "unset"} on ${bg ?? "unset"}) fails 4.5:1 WCAG AA.`,
      );
    }
  }

  const label = targetEl.text?.trim() || targetEl.id;
  const primaryChange = changes[0];
  const structuredChange: StructuredDesignChange = {
    elementId: targetEl.id,
    elementLabel: label,
    property: fix.structuredChange?.property ?? (primaryChange?.property ?? "Fix"),
    propertyPath: fix.structuredChange?.propertyPath ?? (primaryChange?.property ?? "style"),
    originalValue: primaryChange?.from ?? "",
    updatedValue: primaryChange?.to ?? "",
    figmaCategory: fix.structuredChange?.figmaCategory ?? "layout",
    figmaProperty: fix.structuredChange?.figmaProperty ?? (primaryChange?.property ?? "style"),
    source: "ai-fix",
    originMethod: "ai-fix",
    issueId: fix.id,
    reason: fix.recommendation ?? fix.whyItHurtsConversion,
  };

  const candidateFixItem: DualPaneFixItem = {
    ...fix,
    patch: safePatch,
    changes,
    structuredChange,
    fixOrigin: "ai-fix",
  };

  // Build non-destructive preview snapshot ONLY (never saved to updatedDesign until user clicks Apply AI Fix)
  const simulatedResult = applyFixesToDesignSnapshot(
    currentSnapshot,
    allFixes.map((item) => (item.id === fix.id ? candidateFixItem : item)),
    [fix.id],
  );

  if (simulatedResult.changedCount === 0) {
    return failProposal(simulatedResult.summaryMessage);
  }

  return {
    issueId: fix.id,
    issueNumber: fix.number,
    issueTitle: fix.title,
    targetElementId: targetEl.id,
    targetElementLabel: label,
    valid: true,
    proposedFixItem: candidateFixItem,
    changes,
    structuredChange,
    previewDocument: simulatedResult.snapshot.document,
    previewHtml: simulatedResult.snapshot.html,
  };
}

/**
 * Validates and applies a per-issue or element manual edit directly into canonical updatedDesign
 * with explicit `source: "manual-fix"` provenance. Does NOT modify approvedDesign or audit score.
 */
export function applyManualIssueFixToSnapshot(params: {
  currentSnapshot: DesignArtifactSnapshot;
  fixes: DualPaneFixItem[];
  issueId?: string;
  elementId: string;
  patch: Partial<EditableElement>;
  borderColor?: string;
  reason?: string;
}): {
  snapshot: DesignArtifactSnapshot;
  fixes: DualPaneFixItem[];
  accepted: boolean;
  error?: string;
  appliedStructuredChanges: StructuredDesignChange[];
} {
  const { currentSnapshot, fixes, issueId, elementId, patch, borderColor, reason } = params;
  const doc = currentSnapshot.document;
  const targetEl = doc.elements.find((e) => e.id === elementId);

  if (!targetEl) {
    return {
      snapshot: currentSnapshot,
      fixes,
      accepted: false,
      error: "Selected element could not be found in the current design.",
      appliedStructuredChanges: [],
    };
  }

  // Validate manual safety invariants
  const sanitizedPatch: Partial<EditableElement> = {};
  for (const [rawKey, rawVal] of Object.entries(patch) as Array<[keyof EditableElement, unknown]>) {
    if (rawVal === undefined) continue;

    if (rawKey === "height") {
      const h = Number(rawVal);
      if (!Number.isFinite(h) || h < 12) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: "Height must be at least 12px.",
          appliedStructuredChanges: [],
        };
      }
      if ((targetEl.type === "button" || targetEl.type === "input") && h < 44 && targetEl.height >= 44) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: "Cannot shrink interactive button/input height below 44px touch target minimum.",
          appliedStructuredChanges: [],
        };
      }
      sanitizedPatch.height = Math.round(h);
    } else if (rawKey === "width") {
      const w = Number(rawVal);
      if (!Number.isFinite(w) || w < 16) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: "Width must be at least 16px.",
          appliedStructuredChanges: [],
        };
      }
      sanitizedPatch.width = Math.round(w);
    } else if (rawKey === "fontSize") {
      const fs = Number(rawVal);
      if (!Number.isFinite(fs) || fs < 12 || fs > 72) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: "Font size must stay between 12px and 72px for legibility.",
          appliedStructuredChanges: [],
        };
      }
      sanitizedPatch.fontSize = Math.round(fs);
    } else if (rawKey === "fontWeight") {
      const fw = Number(rawVal);
      if (!Number.isFinite(fw) || fw < 300 || fw > 900) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: "Font weight must be between 300 and 900.",
          appliedStructuredChanges: [],
        };
      }
      sanitizedPatch.fontWeight = Math.round(fw);
    } else if (rawKey === "padding" || rawKey === "margin" || rawKey === "borderRadius") {
      const n = Number(rawVal);
      if (!Number.isFinite(n) || n < 0 || n > 64) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: `${String(rawKey)} must be between 0px and 64px.`,
          appliedStructuredChanges: [],
        };
      }
      sanitizedPatch[rawKey] = Math.round(n);
    } else if (rawKey === "color" || rawKey === "backgroundColor") {
      if (typeof rawVal !== "string" || !normalizeHexUpper(rawVal)) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: `Enter a valid hex color for ${String(rawKey)} (for example #111622).`,
          appliedStructuredChanges: [],
        };
      }
      sanitizedPatch[rawKey] = normalizeHexUpper(rawVal)!;
    } else if (rawKey === "text") {
      if (typeof rawVal !== "string" || /<[^>]+>/.test(rawVal)) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: "Text content contains unsafe markup.",
          appliedStructuredChanges: [],
        };
      }
      sanitizedPatch.text = rawVal;
    } else if (rawKey === "alignment") {
      if (rawVal !== "left" && rawVal !== "center" && rawVal !== "right") {
        continue;
      }
      sanitizedPatch.alignment = rawVal;
    }
  }

  const simulatedEl: EditableElement = { ...targetEl, ...sanitizedPatch };
  if (sanitizedPatch.color !== undefined || sanitizedPatch.backgroundColor !== undefined) {
    const fg = normalizeHexUpper(simulatedEl.color);
    const bg =
      simulatedEl.type === "button" || simulatedEl.type === "input"
        ? normalizeHexUpper(simulatedEl.backgroundColor) ??
          normalizeHexUpper(resolveElementBackdropColor(simulatedEl, doc))
        : normalizeHexUpper(resolveElementBackdropColor(simulatedEl, doc));
    if (fg && bg) {
      const ratio = computeWcagContrastRatio(fg, bg);
      const minRatio = (simulatedEl.fontSize ?? 14) >= 18 ? 3.0 : 4.5;
      if (ratio < minRatio) {
        return {
          snapshot: currentSnapshot,
          fixes,
          accepted: false,
          error: `Contrast ratio ${ratio.toFixed(2)}:1 (${fg} on ${bg}) fails WCAG ${minRatio.toFixed(1)}:1 minimum.`,
          appliedStructuredChanges: [],
        };
      }
    }
  }

  const safeBorderHex = borderColor !== undefined ? normalizeHexUpper(borderColor) : undefined;
  const nextElements = doc.elements.map((el) =>
    el.id === elementId ? { ...el, ...sanitizedPatch } : { ...el },
  );
  const nextBorderColors = { ...(doc.reconstruction?.borderColors ?? {}) };
  if (safeBorderHex) {
    nextBorderColors[elementId] = safeBorderHex;
  }

  const nextDoc: EditorDocument = {
    ...doc,
    elements: nextElements,
    ...(doc.reconstruction
      ? {
          reconstruction: {
            ...doc.reconstruction,
            borderColors: nextBorderColors,
          },
        }
      : safeBorderHex
        ? {
            reconstruction: {
              source: doc.source === "website-dom" ? "website-dom" : "screenshot-reconstruction",
              confidence: 0.7,
              extractedElementCount: nextElements.length,
              method: "manual-editor",
              borderColors: nextBorderColors,
            },
          }
        : {}),
  };

  const linkedFix = issueId
    ? fixes.find((f) => f.id === issueId)
    : fixes.find((f) => f.targetElementId === elementId);

  const label = targetEl.text?.trim() || targetEl.id;
  const manualReason = reason ?? (linkedFix ? `Manually edited for ${linkedFix.title}` : "Manual property edit");
  const appliedStructuredChanges: StructuredDesignChange[] = [];
  const nextSummaries = [...currentSnapshot.appliedChangesSummary];

  for (const [prop, afterVal] of Object.entries(sanitizedPatch)) {
    const beforeVal = targetEl[prop as keyof EditableElement] ?? "auto";
    if (Object.is(beforeVal, afterVal)) continue;

    const propertyPath =
      prop === "color" || prop === "backgroundColor"
        ? "fills.0.color"
        : prop === "borderRadius"
          ? "cornerRadius"
          : prop;
    const figmaCategory: StructuredDesignChange["figmaCategory"] =
      prop === "color" || prop === "backgroundColor"
        ? "color"
        : prop === "fontSize" || prop === "fontWeight"
          ? "typography"
          : prop === "borderRadius" || prop === "height" || prop === "width"
            ? "geometry"
            : prop === "text"
              ? "content"
              : "layout";

    const sc: StructuredDesignChange = {
      elementId,
      elementLabel: label,
      property: `Manual Edit (${prop})`,
      propertyPath,
      originalValue: String(beforeVal),
      updatedValue: String(afterVal),
      figmaCategory,
      figmaProperty: prop,
      source: "manual-fix",
      originMethod: "manual-fix",
      ...(linkedFix ? { issueId: linkedFix.id } : {}),
      reason: manualReason,
    };
    appliedStructuredChanges.push(sc);

    const existingIdx = nextSummaries.findIndex(
      (s) =>
        s.elementId === sc.elementId &&
        s.figmaProperty === sc.figmaProperty &&
        s.issueId === sc.issueId,
    );
    if (existingIdx >= 0) {
      nextSummaries[existingIdx] = {
        ...sc,
        originalValue: nextSummaries[existingIdx]!.originalValue,
      };
    } else {
      nextSummaries.push(sc);
    }
  }

  if (safeBorderHex && safeBorderHex !== doc.reconstruction?.borderColors?.[elementId]) {
    const sc: StructuredDesignChange = {
      elementId,
      elementLabel: label,
      property: "Manual Edit (borderColor)",
      propertyPath: "strokes.0.color",
      originalValue: doc.reconstruction?.borderColors?.[elementId] ?? "none",
      updatedValue: safeBorderHex,
      figmaCategory: "color",
      figmaProperty: "borderColor",
      source: "manual-fix",
      originMethod: "manual-fix",
      ...(linkedFix ? { issueId: linkedFix.id } : {}),
      reason: manualReason,
    };
    appliedStructuredChanges.push(sc);
    nextSummaries.push(sc);
  }

  const nextAppliedIds = new Set(currentSnapshot.appliedChangeIds);
  let nextFixes = fixes;
  if (linkedFix && appliedStructuredChanges.length > 0) {
    nextAppliedIds.add(linkedFix.id);
    const primarySc = appliedStructuredChanges[appliedStructuredChanges.length - 1]!;
    nextFixes = fixes.map((f) =>
      f.id === linkedFix.id
        ? {
            ...f,
            applied: true,
            status: "fixed",
            fixOrigin: "manual-fix",
            structuredChange: primarySc,
            changes: appliedStructuredChanges.map((sc) => ({
              property: sc.figmaProperty,
              label: sc.figmaProperty,
              from: sc.originalValue,
              to: sc.updatedValue,
              reason: sc.reason ?? manualReason,
            })),
          }
        : f,
    );
  }

  const baselineDoc = currentSnapshot.baselineDocument ?? currentSnapshot.document;
  const nextSnapshot = createDesignSnapshot(
    nextDoc,
    currentSnapshot.projectName,
    Array.from(nextAppliedIds),
    nextSummaries,
    currentSnapshot.revision + 1,
    baselineDoc,
  );

  return {
    snapshot: nextSnapshot,
    fixes: nextFixes,
    accepted: true,
    appliedStructuredChanges,
  };
}
