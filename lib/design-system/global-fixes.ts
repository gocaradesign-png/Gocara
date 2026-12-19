import { computeWcagContrastRatio, normalizeHexUpper } from "../audit/dual-axis-engine.ts";
import type {
  DesignSystemRecommendation,
  GlobalPageFixPatch,
  PageDesignSnapshot,
} from "../domain/design-system.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import {
  createDesignSnapshot,
  type DesignArtifactSnapshot,
  type StructuredDesignChange,
} from "../workspace/dual-pane-helpers.ts";
import type { WebsitePageAuditEntry } from "../workspace/website-multi-page.ts";

export interface GlobalFixSafetyReport {
  safe: boolean;
  blockedReasons: string[];
  applicablePatchesCount: number;
  skippedPatchesCount: number;
}

export interface GlobalFixPreviewResult {
  recommendation: DesignSystemRecommendation;
  safety: GlobalFixSafetyReport;
  affectedPages: Array<{
    pageId: string;
    pageTitle: string;
    changes: GlobalPageFixPatch[];
  }>;
  safePatches: GlobalPageFixPatch[];
}

function isPatchAccessibleAndSafe(
  el: EditableElement,
  doc: EditorDocument,
  patch: GlobalPageFixPatch,
): { safe: boolean; reason?: string } {
  // Never overwrite image/brand assets or text copy
  if (el.type === "image") {
    return { safe: false, reason: `Preserved brand/media asset "${patch.elementLabel}".` };
  }
  if (patch.property === "text") {
    return { safe: false, reason: "Text copy modification is blocked in global consistency fixes." };
  }

  // Enforce >=44px interactive button/input height
  if ((el.type === "button" || el.type === "input") && patch.property === "height") {
    const nextH = parseFloat(patch.afterValue);
    if (!Number.isFinite(nextH) || nextH < 44) {
      return {
        safe: false,
        reason: `Rejected ${patch.afterValue} height on "${patch.elementLabel}" (< 44px minimum target).`,
      };
    }
  }

  // Enforce >=4.5:1 WCAG AA contrast when changing fg/bg
  if (patch.property === "color" || patch.property === "backgroundColor") {
    const nextColor = normalizeHexUpper(patch.afterValue);
    if (!nextColor) {
      return { safe: false, reason: `Invalid color value "${patch.afterValue}".` };
    }
    const fg = patch.property === "color" ? nextColor : normalizeHexUpper(el.color);
    const bg =
      patch.property === "backgroundColor"
        ? nextColor
        : normalizeHexUpper(el.backgroundColor) ??
          normalizeHexUpper(doc.reconstruction?.elementBackdrops?.[el.id]) ??
          normalizeHexUpper(doc.backgroundColor);

    if (fg && bg && computeWcagContrastRatio(fg, bg) < 4.5) {
      return {
        safe: false,
        reason: `Rejected color ${nextColor} on "${patch.elementLabel}" (fails 4.5:1 WCAG contrast).`,
      };
    }
  }

  return { safe: true };
}

/**
 * Generates a completely non-destructive preview of a global Design System fix across pages.
 * Does NOT mutate any page, approvedDesign, or audit score.
 */
export function previewGlobalDesignSystemFix(
  recommendation: DesignSystemRecommendation,
  pages: ReadonlyArray<PageDesignSnapshot>,
): GlobalFixPreviewResult {
  const safePatches: GlobalPageFixPatch[] = [];
  const blockedReasons: string[] = [];

  for (const patch of recommendation.patches) {
    const page = pages.find((p) => p.pageId === patch.pageId);
    const el = page?.document.elements.find((e) => e.id === patch.elementId);
    if (!page || !el) continue;

    const check = isPatchAccessibleAndSafe(el, page.document, patch);
    if (!check.safe) {
      if (check.reason) blockedReasons.push(check.reason);
      continue;
    }
    safePatches.push(patch);
  }

  const byPage = new Map<string, { pageId: string; pageTitle: string; changes: GlobalPageFixPatch[] }>();
  for (const patch of safePatches) {
    const bucket = byPage.get(patch.pageId) ?? {
      pageId: patch.pageId,
      pageTitle: patch.pageTitle,
      changes: [],
    };
    bucket.changes.push(patch);
    byPage.set(patch.pageId, bucket);
  }

  return {
    recommendation,
    safety: {
      safe: safePatches.length > 0,
      blockedReasons,
      applicablePatchesCount: safePatches.length,
      skippedPatchesCount: recommendation.patches.length - safePatches.length,
    },
    affectedPages: [...byPage.values()],
    safePatches,
  };
}

function applyPatchListToSnapshot(
  currentSnapshot: DesignArtifactSnapshot,
  patches: ReadonlyArray<GlobalPageFixPatch>,
): { snapshot: DesignArtifactSnapshot; appliedCount: number } {
  if (patches.length === 0) {
    return { snapshot: currentSnapshot, appliedCount: 0 };
  }

  const byElement = new Map<string, GlobalPageFixPatch[]>();
  for (const p of patches) {
    const list = byElement.get(p.elementId) ?? [];
    list.push(p);
    byElement.set(p.elementId, list);
  }

  let appliedCount = 0;
  const newChanges: StructuredDesignChange[] = [];

  const nextElements = currentSnapshot.document.elements.map((el) => {
    const elPatches = byElement.get(el.id);
    if (!elPatches || elPatches.length === 0) return el;

    let updatedEl = { ...el };
    for (const patch of elPatches) {
      if (patch.property === "backgroundColor") {
        updatedEl = { ...updatedEl, backgroundColor: patch.afterValue };
      } else if (patch.property === "color") {
        updatedEl = { ...updatedEl, color: patch.afterValue };
      } else if (patch.property === "fontSize") {
        const val = parseFloat(patch.afterValue);
        if (Number.isFinite(val)) updatedEl = { ...updatedEl, fontSize: val };
      } else if (patch.property === "fontWeight") {
        const val = parseFloat(patch.afterValue);
        if (Number.isFinite(val)) updatedEl = { ...updatedEl, fontWeight: val };
      } else if (patch.property === "padding") {
        const val = parseFloat(patch.afterValue);
        if (Number.isFinite(val)) updatedEl = { ...updatedEl, padding: val };
      } else if (patch.property === "borderRadius") {
        const val = parseFloat(patch.afterValue);
        if (Number.isFinite(val)) updatedEl = { ...updatedEl, borderRadius: val };
      } else if (patch.property === "height") {
        const val = parseFloat(patch.afterValue);
        if (Number.isFinite(val)) updatedEl = { ...updatedEl, height: val };
      } else {
        continue;
      }

      appliedCount += 1;
      newChanges.push({
        elementId: patch.structuredChange.elementId,
        elementLabel: patch.structuredChange.elementLabel,
        property: patch.structuredChange.property,
        propertyPath: patch.structuredChange.propertyPath,
        originalValue: patch.structuredChange.originalValue,
        updatedValue: patch.structuredChange.updatedValue,
        figmaCategory: patch.structuredChange.figmaCategory,
        figmaProperty: patch.structuredChange.figmaProperty,
        source: "design-system-fix",
        originMethod: "design-system-fix",
        recommendationCategory: patch.structuredChange.recommendationCategory,
        recommendationId: patch.structuredChange.recommendationId,
        reason: patch.structuredChange.reason,
      });
    }
    return updatedEl;
  });

  if (appliedCount === 0) {
    return { snapshot: currentSnapshot, appliedCount: 0 };
  }

  const nextDoc: EditorDocument = {
    ...currentSnapshot.document,
    elements: nextElements,
  };

  const mergedIds = [
    ...new Set([
      ...currentSnapshot.appliedChangeIds,
      ...patches.map((p) => p.structuredChange.recommendationId),
    ]),
  ];

  const mergedSummary = [
    ...currentSnapshot.appliedChangesSummary.filter(
      (existing) =>
        !newChanges.some(
          (nc) => nc.elementId === existing.elementId && nc.propertyPath === existing.propertyPath,
        ),
    ),
    ...newChanges,
  ];

  const nextSnapshot = createDesignSnapshot(
    nextDoc,
    currentSnapshot.projectName,
    mergedIds,
    mergedSummary,
    currentSnapshot.revision + 1,
    currentSnapshot.baselineDocument,
  );

  return { snapshot: nextSnapshot, appliedCount };
}

export interface GlobalFixApplicationOutcome {
  appliedCount: number;
  affectedPageIds: string[];
  updatedPages: WebsitePageAuditEntry[];
  updatedActiveSnapshot?: DesignArtifactSnapshot;
  summaryMessage: string;
}

/**
 * Stages a previewed Design System recommendation across affected pages into `updatedDesign`
 * with full `design-system-fix` provenance. Always clears `approvedDesign` & `validationReport`
 * on touched pages so Preview -> Review -> Approve -> Validate -> Re-audit remains mandatory.
 */
export function applyGlobalDesignSystemFixToPages(params: {
  preview: GlobalFixPreviewResult;
  websitePages: ReadonlyArray<WebsitePageAuditEntry>;
  activePageId: string | null;
  activeUpdatedDesign: DesignArtifactSnapshot;
}): GlobalFixApplicationOutcome {
  const { preview, websitePages, activePageId, activeUpdatedDesign } = params;

  if (!preview.safety.safe || preview.safePatches.length === 0) {
    return {
      appliedCount: 0,
      affectedPageIds: [],
      updatedPages: [...websitePages],
      summaryMessage:
        preview.safety.blockedReasons[0] ??
        "No safe Design System patches available to stage.",
    };
  }

  let totalApplied = 0;
  const affectedPageIds: string[] = [];
  let updatedActiveSnapshot: DesignArtifactSnapshot | undefined;

  const updatedPages = websitePages.map((pg) => {
    const pagePatches = preview.safePatches.filter((p) => p.pageId === pg.id);
    if (pagePatches.length === 0 || pg.status !== "audited") {
      return pg;
    }

    const baseSnapshot =
      pg.id === activePageId ? activeUpdatedDesign : pg.updatedDesign;
    const applied = applyPatchListToSnapshot(baseSnapshot, pagePatches);
    if (applied.appliedCount === 0) return pg;

    totalApplied += applied.appliedCount;
    affectedPageIds.push(pg.id);
    if (pg.id === activePageId) {
      updatedActiveSnapshot = applied.snapshot;
    }

    return {
      ...pg,
      updatedDesign: applied.snapshot,
      // Clear approval & validation until user reviews, approves, validates & re-audits
      approvedDesign: null,
      validationReport: null,
      isApproved: false,
      approvedAt: null,
    };
  });

  // Single-page fallback edge (unlikely since >=2 pages required, but handles direct calls)
  if (websitePages.length === 0 && activePageId) {
    const directPatches = preview.safePatches.filter((p) => p.pageId === activePageId);
    const applied = applyPatchListToSnapshot(activeUpdatedDesign, directPatches);
    if (applied.appliedCount > 0) {
      totalApplied += applied.appliedCount;
      affectedPageIds.push(activePageId);
      updatedActiveSnapshot = applied.snapshot;
    }
  }

  return {
    appliedCount: totalApplied,
    affectedPageIds,
    updatedPages,
    ...(updatedActiveSnapshot ? { updatedActiveSnapshot } : {}),
    summaryMessage:
      totalApplied > 0
        ? `Staged ${totalApplied} Design System fix${totalApplied === 1 ? "" : "es"} across ${affectedPageIds.length} page${affectedPageIds.length === 1 ? "" : "s"} for Review & Approval.`
        : "No matching elements changed for the selected Design System recommendation.",
  };
}
