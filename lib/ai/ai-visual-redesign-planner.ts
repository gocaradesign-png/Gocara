import {
  computeWcagContrastRatio,
  normalizeHexUpper,
} from "../audit/dual-axis-engine.ts";
import { compileVisualSystemPatches } from "../audit/visual-system-compiler.ts";
import type {
  AiRedesignAllowedProperty,
  AiRedesignChangeCategory,
  AiVisualRedesignPlanResult,
  AiVisualRedesignRequest,
  PlannedAiRedesignChange,
  ProposedAiRedesignChange,
} from "../domain/ai-visual-redesign.ts";
import type { RecommendedVisualSystem } from "../domain/design-recommendation.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import {
  createDesignSnapshot,
  resolveElementBackdropColor,
  type DesignArtifactSnapshot,
  type DualPaneFixItem,
  type StructuredDesignChange,
} from "../workspace/dual-pane-helpers.ts";

const VALID_CATEGORIES = new Set<AiRedesignChangeCategory>([
  "color",
  "typography",
  "spacing",
  "component",
  "layout",
  "hierarchy",
  "accessibility",
  "branding",
]);

const ALLOWED_PROPERTIES = new Set<AiRedesignAllowedProperty>([
  "backgroundColor",
  "color",
  "borderColor",
  "fontSize",
  "fontWeight",
  "borderRadius",
  "padding",
  "height",
  "alignment",
]);

const COLOR_PROPERTIES = new Set<AiRedesignAllowedProperty>([
  "backgroundColor",
  "color",
  "borderColor",
]);

const NUMERIC_PROPERTIES = new Set<AiRedesignAllowedProperty>([
  "fontSize",
  "fontWeight",
  "borderRadius",
  "padding",
  "height",
]);

const STANDARD_SAFE_NEUTRAL_HEXES = new Set([
  "#FFFFFF",
  "#111622",
  "#0F172A",
  "#18181B",
  "#1C1F1D",
  "#F8FAFC",
]);

function mapCategoryToRecommendationCategory(
  cat: AiRedesignChangeCategory,
  prop: AiRedesignAllowedProperty,
): "color" | "typography" | "components" {
  if (prop === "backgroundColor" || prop === "color" || prop === "borderColor") return "color";
  if (prop === "fontSize" || prop === "fontWeight" || cat === "typography" || cat === "hierarchy") {
    return "typography";
  }
  return "components";
}

function mapPropertyToFigmaMeta(prop: AiRedesignAllowedProperty): {
  property: string;
  propertyPath: string;
  figmaCategory: StructuredDesignChange["figmaCategory"];
  figmaProperty: string;
} {
  switch (prop) {
    case "color":
      return {
        property: "AI Redesign Text Color",
        propertyPath: "fills.0.color",
        figmaCategory: "color",
        figmaProperty: "fills",
      };
    case "backgroundColor":
      return {
        property: "AI Redesign Background",
        propertyPath: "fills.0.color",
        figmaCategory: "color",
        figmaProperty: "fills",
      };
    case "borderColor":
      return {
        property: "AI Redesign Border Color",
        propertyPath: "strokes.0.color",
        figmaCategory: "color",
        figmaProperty: "strokes",
      };
    case "fontSize":
      return {
        property: "AI Redesign Font Size",
        propertyPath: "fontSize",
        figmaCategory: "typography",
        figmaProperty: "fontSize",
      };
    case "fontWeight":
      return {
        property: "AI Redesign Font Weight",
        propertyPath: "fontWeight",
        figmaCategory: "typography",
        figmaProperty: "fontWeight",
      };
    case "borderRadius":
      return {
        property: "AI Redesign Corner Radius",
        propertyPath: "cornerRadius",
        figmaCategory: "geometry",
        figmaProperty: "cornerRadius",
      };
    case "padding":
      return {
        property: "AI Redesign Padding",
        propertyPath: "padding",
        figmaCategory: "layout",
        figmaProperty: "padding",
      };
    case "height":
      return {
        property: "AI Redesign Touch Height",
        propertyPath: "height",
        figmaCategory: "geometry",
        figmaProperty: "height",
      };
    case "alignment":
      return {
        property: "AI Redesign Alignment",
        propertyPath: "alignment",
        figmaCategory: "layout",
        figmaProperty: "alignment",
      };
  }
}

function buildAllowedPaletteHexSet(vsys: RecommendedVisualSystem): Set<string> {
  const allowed = new Set<string>(STANDARD_SAFE_NEUTRAL_HEXES);
  const candidates = [
    vsys.palette.background,
    vsys.palette.surface,
    vsys.palette.textPrimary,
    vsys.palette.textSecondary,
    vsys.palette.primaryAccent,
    vsys.palette.primaryAccentText,
    vsys.palette.secondaryAccent,
    vsys.palette.ctaBackground,
    vsys.palette.ctaText,
    vsys.palette.borderSubtle,
  ];
  for (const raw of candidates) {
    const hex = normalizeHexUpper(raw);
    if (hex) allowed.add(hex);
  }
  return allowed;
}

function computePriorityRank(
  proposal: ProposedAiRedesignChange,
  validIssueIds: Set<string>,
): number {
  if (proposal.category === "accessibility") return 1;
  if (proposal.relatedIssueId && validIssueIds.has(proposal.relatedIssueId)) return 3;
  if (
    proposal.category === "color" ||
    proposal.category === "typography" ||
    proposal.category === "component" ||
    proposal.category === "hierarchy"
  ) {
    return 4;
  }
  return 5;
}

function buildAppliedFixLocks(existingFixes: ReadonlyArray<DualPaneFixItem>): Map<
  string,
  { fix: DualPaneFixItem }
> {
  const locks = new Map<string, { fix: DualPaneFixItem }>();
  for (const fix of existingFixes) {
    if (!fix.targetElementId || !fix.patch) continue;
    const isApplied = fix.applied === true || fix.status === "fixed" || fix.status === "validated";
    if (!isApplied) continue;
    for (const [prop, val] of Object.entries(fix.patch)) {
      if (val !== undefined) {
        locks.set(`${fix.targetElementId}:${prop}`, { fix });
      }
    }
  }
  return locks;
}

function checkProtectedElement(
  el: EditableElement,
  doc: EditorDocument,
  vsys: RecommendedVisualSystem,
): string | null {
  if (el.width <= 0 || el.height <= 0) {
    return "Target element has non-positive bounds.";
  }
  if (el.type === "image") {
    return "Images are preserved unless explicitly approved.";
  }
  const role = (doc.reconstruction?.elementRoles?.[el.id] ?? "").toLowerCase();
  if (
    vsys.brandLogo?.detectedElementId === el.id ||
    role.includes("logo") ||
    role.includes("brand")
  ) {
    return "Logo and brand mark identity are preserved.";
  }
  return null;
}

function resolveMedianBodyPx(elements: ReadonlyArray<EditableElement>): number {
  const sizes = elements
    .filter((el) => el.type === "text" && typeof el.fontSize === "number" && el.fontSize < 22)
    .map((el) => el.fontSize!)
    .sort((a, b) => a - b);
  if (sizes.length === 0) return 14;
  return sizes[Math.floor(sizes.length / 2)]!;
}

/**
 * Converts deterministic visual-system compiler output into structured ProposedAiRedesignChange records
 * for deterministic fallback or hybrid baseline seeding.
 */
export function compileDeterministicFallbackProposals(
  request: AiVisualRedesignRequest,
): ProposedAiRedesignChange[] {
  const compiled = compileVisualSystemPatches(
    request.selectedVisualSystem,
    request.document,
    request.existingFixes,
    { category: "full-system" },
  );

  const issueByElement = new Map<string, string>();
  for (const fix of request.existingFixes) {
    if (fix.targetElementId && !fix.applied && !issueByElement.has(fix.targetElementId)) {
      issueByElement.set(fix.targetElementId, fix.id);
    }
  }
  for (const issue of request.issues) {
    const elId = issue.evidence?.elementId;
    if (elId && !issueByElement.has(elId)) {
      issueByElement.set(elId, issue.id);
    }
  }

  const proposals: ProposedAiRedesignChange[] = [];
  let counter = 1;

  if (compiled.canvasBackgroundChanged) {
    proposals.push({
      id: `ai-redesign-${counter++}`,
      category: "color",
      targetElementId: "document-canvas",
      targetElementLabel: "Page Canvas",
      property: "backgroundColor",
      before: compiled.canvasBackgroundChanged.from,
      after: compiled.canvasBackgroundChanged.to,
      reason: `Align canvas ground with ${request.selectedDirection.label} (${request.selectedVisualSystem.palette.rolesSummary}).`,
      confidence: 0.9,
    });
  }

  const docById = new Map(request.document.elements.map((e) => [e.id, e]));
  for (const patchEntry of compiled.patches) {
    const origEl = docById.get(patchEntry.elementId);
    if (!origEl) continue;

    for (const [prop, afterVal] of Object.entries(patchEntry.patch) as Array<
      [keyof EditableElement, EditableElement[keyof EditableElement]]
    >) {
      if (afterVal === undefined || !ALLOWED_PROPERTIES.has(prop as AiRedesignAllowedProperty)) {
        continue;
      }
      const typedProp = prop as AiRedesignAllowedProperty;
      const beforeVal = origEl[prop] ?? "auto";
      const category: AiRedesignChangeCategory =
        typedProp === "height" && (origEl.height ?? 0) < 44
          ? "accessibility"
          : typedProp === "backgroundColor" || typedProp === "color"
            ? "color"
            : typedProp === "fontSize" || typedProp === "fontWeight"
              ? "typography"
              : typedProp === "padding"
                ? "spacing"
                : "component";

      const matchingSc = patchEntry.structuredChanges.find(
        (sc) =>
          (typedProp === "color" || typedProp === "backgroundColor"
            ? sc.propertyPath === "fills.0.color"
            : sc.figmaProperty === typedProp || sc.propertyPath === typedProp),
      );

      proposals.push({
        id: `ai-redesign-${counter++}`,
        category,
        targetElementId: patchEntry.elementId,
        targetElementLabel: patchEntry.elementLabel,
        property: typedProp,
        before: typeof beforeVal === "string" || typeof beforeVal === "number" ? beforeVal : String(beforeVal),
        after: typeof afterVal === "string" || typeof afterVal === "number" ? afterVal : String(afterVal),
        reason:
          matchingSc?.reason ??
          `Aligned ${patchEntry.elementLabel} with ${request.selectedDirection.label} visual system.`,
        ...(issueByElement.get(patchEntry.elementId)
          ? { relatedIssueId: issueByElement.get(patchEntry.elementId) }
          : {}),
        confidence: 0.88,
      });
    }

    if (patchEntry.borderColor) {
      proposals.push({
        id: `ai-redesign-${counter++}`,
        category: "color",
        targetElementId: patchEntry.elementId,
        targetElementLabel: patchEntry.elementLabel,
        property: "borderColor",
        before: request.document.reconstruction?.borderColors?.[patchEntry.elementId] ?? "none",
        after: patchEntry.borderColor,
        reason: `Apply subtle border token from ${request.selectedDirection.label} palette.`,
        confidence: 0.84,
      });
    }
  }

  return proposals;
}

/**
 * Pure helper computing the updated EditorDocument from only user-accepted PlannedAiRedesignChange items.
 */
export function buildDocumentFromSelectedAiChanges(
  baseDocument: EditorDocument,
  selectedChanges: ReadonlyArray<PlannedAiRedesignChange>,
): EditorDocument {
  let nextCanvasBg = baseDocument.backgroundColor;
  const nextElements = baseDocument.elements.map((el) => ({ ...el }));
  const nextBorderColors: Record<string, string> = {
    ...(baseDocument.reconstruction?.borderColors ?? {}),
  };
  const elById = new Map(nextElements.map((el) => [el.id, el]));

  for (const ch of selectedChanges) {
    if (ch.status !== "accepted") continue;

    if (ch.targetElementId === "document-canvas" && ch.property === "backgroundColor") {
      if (typeof ch.after === "string") {
        nextCanvasBg = ch.after;
      }
      continue;
    }

    const target = elById.get(ch.targetElementId);
    if (!target) continue;

    if (ch.property === "borderColor") {
      if (typeof ch.after === "string") {
        nextBorderColors[target.id] = ch.after;
      }
      continue;
    }

    (target as unknown as Record<string, unknown>)[ch.property] = ch.after;
  }

  return {
    ...baseDocument,
    backgroundColor: nextCanvasBg,
    elements: nextElements,
    ...(baseDocument.reconstruction
      ? {
          reconstruction: {
            ...baseDocument.reconstruction,
            borderColors: nextBorderColors,
          },
        }
      : Object.keys(nextBorderColors).length > 0
        ? {
            reconstruction: {
              source: baseDocument.source === "website-dom" ? "website-dom" : "screenshot-reconstruction",
              confidence: 0.7,
              extractedElementCount: nextElements.length,
              method: "ai-visual-redesign",
              borderColors: nextBorderColors,
            },
          }
        : {}),
  };
}

/**
 * Deterministic Planner & Safety Gatekeeper for AI Redesign proposals.
 * Validates schema -> target -> property -> selected direction -> accessibility/WCAG -> conflicts/priorities.
 */
export function planAiVisualRedesign(params: {
  request: AiVisualRedesignRequest;
  rawProposals: ReadonlyArray<ProposedAiRedesignChange>;
  providerMeta: {
    id: string;
    mode: "openai-structured" | "deterministic-fallback";
    usedFallback: boolean;
    warningMessage?: string;
  };
}): AiVisualRedesignPlanResult {
  const { request, rawProposals, providerMeta } = params;
  const { document: doc, selectedVisualSystem: vsys } = request;

  const docById = new Map(doc.elements.map((e) => [e.id, e]));
  const fixLocks = buildAppliedFixLocks(request.existingFixes);
  const validIssueIds = new Set(request.issues.map((i) => i.id));
  const allowedPaletteHexes = buildAllowedPaletteHexSet(vsys);
  const medianBodyPx = resolveMedianBodyPx(doc.elements);

  const rejectedChanges: PlannedAiRedesignChange[] = [];
  const candidates: PlannedAiRedesignChange[] = [];

  const rejectProposal = (
    p: ProposedAiRedesignChange,
    reason: string,
    normalizedProp?: AiRedesignAllowedProperty,
  ) => {
    const safeProp = normalizedProp ?? (ALLOWED_PROPERTIES.has(p.property as AiRedesignAllowedProperty)
      ? (p.property as AiRedesignAllowedProperty)
      : "color");
    rejectedChanges.push({
      id: p.id || `rejected-${rejectedChanges.length + 1}`,
      category: VALID_CATEGORIES.has(p.category) ? p.category : "component",
      targetElementId: p.targetElementId,
      targetElementLabel: p.targetElementLabel || docById.get(p.targetElementId)?.text?.trim() || p.targetElementId,
      property: safeProp,
      before: p.before ?? "",
      after: p.after,
      reason: p.reason,
      ...(p.relatedIssueId ? { relatedIssueId: p.relatedIssueId } : {}),
      confidence: typeof p.confidence === "number" ? Math.max(0, Math.min(1, p.confidence)) : 0.5,
      status: "rejected",
      rejectionReason: reason,
      priorityRank: 5,
    });
  };

  for (const p of rawProposals) {
    // 1. Schema & category validation
    if (!VALID_CATEGORIES.has(p.category)) {
      rejectProposal(p, `Unsupported change category "${String(p.category)}".`);
      continue;
    }

    // 2. Property allow-list validation
    if (!ALLOWED_PROPERTIES.has(p.property as AiRedesignAllowedProperty)) {
      rejectProposal(p, `Unsafe or unsupported property "${String(p.property)}".`);
      continue;
    }
    const prop = p.property as AiRedesignAllowedProperty;

    if (!p.reason || typeof p.reason !== "string" || p.reason.trim().length < 4) {
      rejectProposal(p, "Missing valid rationale for change.", prop);
      continue;
    }

    // 3. Target validation & protection
    if (p.targetElementId === "document-canvas") {
      if (prop !== "backgroundColor") {
        rejectProposal(p, "Only backgroundColor may target document-canvas.", prop);
        continue;
      }
    } else {
      const targetEl = docById.get(p.targetElementId);
      if (!targetEl) {
        rejectProposal(p, `Unknown target element "${p.targetElementId}".`, prop);
        continue;
      }
      const protectionMsg = checkProtectedElement(targetEl, doc, vsys);
      if (protectionMsg) {
        rejectProposal(p, protectionMsg, prop);
        continue;
      }
    }

    // 4. Existing applied/approved fix priority check
    const fixLock = fixLocks.get(`${p.targetElementId}:${prop}`);
    if (fixLock) {
      rejectProposal(
        p,
        `Preserved higher-priority applied fix #${fixLock.fix.number} (${fixLock.fix.title}).`,
        prop,
      );
      continue;
    }

    // 5. Property value & Selected Visual Direction validation
    const targetEl = docById.get(p.targetElementId);
    let normalizedAfter: string | number = p.after;

    if (COLOR_PROPERTIES.has(prop)) {
      if (typeof p.after !== "string") {
        rejectProposal(p, `Expected color hex string for ${prop}.`, prop);
        continue;
      }
      const hex = normalizeHexUpper(p.after);
      if (!hex) {
        rejectProposal(p, `Invalid color value "${p.after}".`, prop);
        continue;
      }
      if (!allowedPaletteHexes.has(hex)) {
        rejectProposal(
          p,
          `Color ${hex} conflicts with selected "${request.selectedDirection.label}" visual direction palette.`,
          prop,
        );
        continue;
      }
      normalizedAfter = hex;
    } else if (NUMERIC_PROPERTIES.has(prop)) {
      const numVal = typeof p.after === "number" ? p.after : Number(p.after);
      if (!Number.isFinite(numVal)) {
        rejectProposal(p, `Invalid numeric value "${String(p.after)}" for ${prop}.`, prop);
        continue;
      }
      const rounded = Math.round(numVal);

      if (prop === "height") {
        if (targetEl && (targetEl.type === "button" || targetEl.type === "input")) {
          if (
            rounded < request.accessibilityConstraints.minInteractiveHeightPx ||
            rounded < Math.min(44, targetEl.height)
          ) {
            rejectProposal(
              p,
              `Rejected height ${rounded}px: violates >= ${request.accessibilityConstraints.minInteractiveHeightPx}px interactive target minimum.`,
              prop,
            );
            continue;
          }
        } else if (rounded < 16 || rounded > 2000) {
          rejectProposal(p, `Height ${rounded}px outside safe bounds.`, prop);
          continue;
        }
      } else if (prop === "fontSize") {
        const minFont =
          targetEl && (targetEl.type === "button" || targetEl.type === "input")
            ? request.accessibilityConstraints.minReadableFontPx
            : 12;
        if (rounded < minFont || rounded > 72) {
          rejectProposal(
            p,
            `Rejected fontSize ${rounded}px: violates readable font floor (${minFont}px–72px).`,
            prop,
          );
          continue;
        }
        if (targetEl && (targetEl.fontSize ?? 0) >= 22 && rounded < medianBodyPx) {
          rejectProposal(
            p,
            `Rejected heading fontSize ${rounded}px below body size (${medianBodyPx}px).`,
            prop,
          );
          continue;
        }
      } else if (prop === "fontWeight") {
        if (rounded < 300 || rounded > 800) {
          rejectProposal(p, `Font weight ${rounded} outside safe [300, 800] range.`, prop);
          continue;
        }
      } else if (prop === "borderRadius") {
        if (rounded < 0 || rounded > 48) {
          rejectProposal(p, `Corner radius ${rounded}px outside safe [0, 48] range.`, prop);
          continue;
        }
      } else if (prop === "padding") {
        if (rounded < 0 || rounded > 64) {
          rejectProposal(p, `Padding ${rounded}px outside safe [0, 64] range.`, prop);
          continue;
        }
      }
      normalizedAfter = rounded;
    } else if (prop === "alignment") {
      if (p.after !== "left" && p.after !== "center" && p.after !== "right") {
        rejectProposal(p, `Invalid alignment "${String(p.after)}".`, prop);
        continue;
      }
    }

    const rawBefore =
      p.targetElementId === "document-canvas"
        ? doc.backgroundColor
        : prop === "borderColor"
          ? doc.reconstruction?.borderColors?.[p.targetElementId] ?? "none"
          : targetEl?.[prop] ?? "auto";

    const beforeVal: string | number =
      typeof rawBefore === "string" || typeof rawBefore === "number"
        ? rawBefore
        : String(rawBefore);

    if (String(beforeVal).toUpperCase() === String(normalizedAfter).toUpperCase()) {
      // Skip redundant no-op proposal silently without bloating rejected list
      continue;
    }

    const rank = computePriorityRank(p, validIssueIds);
    const elemLabel =
      p.targetElementLabel ||
      targetEl?.text?.trim() ||
      (p.targetElementId === "document-canvas" ? "Page Canvas" : p.targetElementId);

    const figmaMeta = mapPropertyToFigmaMeta(prop);
    const recCat = mapCategoryToRecommendationCategory(p.category, prop);

    const structuredChange: StructuredDesignChange = {
      elementId: p.targetElementId,
      elementLabel: elemLabel,
      property: figmaMeta.property,
      propertyPath: figmaMeta.propertyPath,
      originalValue: String(beforeVal),
      updatedValue: String(normalizedAfter),
      figmaCategory: figmaMeta.figmaCategory,
      figmaProperty: figmaMeta.figmaProperty,
      source: "design-recommendation",
      originMethod: "ai-visual-redesign",
      recommendationCategory: recCat,
      recommendationId: p.relatedIssueId ?? vsys.id,
      reason: p.reason.trim(),
    };

    candidates.push({
      id: p.id || `ai-change-${candidates.length + 1}`,
      category: p.category,
      targetElementId: p.targetElementId,
      targetElementLabel: elemLabel,
      property: prop,
      before: beforeVal,
      after: normalizedAfter,
      reason: p.reason.trim(),
      ...(p.relatedIssueId ? { relatedIssueId: p.relatedIssueId } : {}),
      confidence: typeof p.confidence === "number" ? Math.max(0.1, Math.min(0.99, p.confidence)) : 0.8,
      status: "accepted",
      priorityRank: rank,
      structuredChange,
    });
  }

  // 6. Deduplicate & resolve competing proposals by Priority Order (lowest priorityRank wins)
  candidates.sort((a, b) => a.priorityRank - b.priorityRank || b.confidence - a.confidence);
  const chosenByKey = new Map<string, PlannedAiRedesignChange>();
  for (const cand of candidates) {
    const key = `${cand.targetElementId}:${cand.property}`;
    const existing = chosenByKey.get(key);
    if (existing) {
      rejectedChanges.push({
        ...cand,
        status: "rejected",
        rejectionReason: `Superseded by higher-priority change on ${cand.targetElementLabel} (${existing.category}).`,
      });
    } else {
      chosenByKey.set(key, cand);
    }
  }

  // 7. WCAG AA Contrast verification pass on the resulting simulated document
  let acceptedPool = Array.from(chosenByKey.values());
  const simDoc = buildDocumentFromSelectedAiChanges(doc, acceptedPool);
  const simById = new Map(simDoc.elements.map((e) => [e.id, e]));
  const failedColorKeys = new Set<string>();

  for (const cand of acceptedPool) {
    if (!COLOR_PROPERTIES.has(cand.property)) continue;
    if (cand.targetElementId === "document-canvas") {
      const canvasBg = normalizeHexUpper(simDoc.backgroundColor);
      const anyBroken =
        !canvasBg ||
        simDoc.elements.some((el) => {
          if (el.type !== "text") return false;
          const backdrop = resolveElementBackdropColor(el, simDoc);
          if (normalizeHexUpper(backdrop) !== canvasBg) return false;
          const fg = normalizeHexUpper(el.color);
          return Boolean(fg && computeWcagContrastRatio(fg, canvasBg) < 4.5);
        });
      if (anyBroken) {
        failedColorKeys.add(`${cand.targetElementId}:${cand.property}`);
        rejectedChanges.push({
          ...cand,
          status: "rejected",
          rejectionReason: `Canvas background ${simDoc.backgroundColor} fails 4.5:1 WCAG AA contrast for canvas text.`,
        });
      }
      continue;
    }

    const simEl = simById.get(cand.targetElementId);
    if (!simEl) continue;

    if (simEl.type === "text") {
      const fg = normalizeHexUpper(simEl.color);
      const bg = normalizeHexUpper(resolveElementBackdropColor(simEl, simDoc));
      if (!fg || !bg || computeWcagContrastRatio(fg, bg) < 4.5) {
        failedColorKeys.add(`${cand.targetElementId}:${cand.property}`);
        rejectedChanges.push({
          ...cand,
          status: "rejected",
          rejectionReason: `Rejected text contrast (${simEl.color ?? "unset"} on ${bg ?? "unset"}): below 4.5:1 WCAG AA.`,
        });
      }
    } else if (simEl.type === "button" || simEl.type === "input") {
      const fg = normalizeHexUpper(simEl.color);
      const bg = normalizeHexUpper(simEl.backgroundColor ?? resolveElementBackdropColor(simEl, simDoc));
      if (!fg || !bg || computeWcagContrastRatio(fg, bg) < 4.5) {
        failedColorKeys.add(`${cand.targetElementId}:${cand.property}`);
        rejectedChanges.push({
          ...cand,
          status: "rejected",
          rejectionReason: `Rejected control contrast (${simEl.color ?? "unset"} on ${bg ?? "unset"}): below 4.5:1 WCAG AA.`,
        });
      }
    } else if (simEl.type === "container" && cand.property === "backgroundColor") {
      const bg = normalizeHexUpper(simEl.backgroundColor);
      if (bg) {
        const brokenChild = simDoc.elements.find((child) => {
          if (child.id === simEl.id || child.type !== "text") return false;
          const cx = child.x + child.width / 2;
          const cy = child.y + child.height / 2;
          const inside =
            cx >= simEl.x && cx <= simEl.x + simEl.width && cy >= simEl.y && cy <= simEl.y + simEl.height;
          if (!inside) return false;
          const fg = normalizeHexUpper(child.color);
          return Boolean(fg && computeWcagContrastRatio(fg, bg) < 4.5);
        });
        if (brokenChild) {
          failedColorKeys.add(`${cand.targetElementId}:${cand.property}`);
          rejectedChanges.push({
            ...cand,
            status: "rejected",
            rejectionReason: `Surface background ${bg} fails 4.5:1 WCAG AA against enclosed text "${brokenChild.text?.trim() || brokenChild.id}".`,
          });
        }
      }
    }
  }

  if (failedColorKeys.size > 0) {
    acceptedPool = acceptedPool.filter(
      (c) => !failedColorKeys.has(`${c.targetElementId}:${c.property}`),
    );
  }

  const finalDoc = buildDocumentFromSelectedAiChanges(doc, acceptedPool);
  const partialWarning =
    providerMeta.warningMessage ??
    (rejectedChanges.length > 0
      ? "Some AI suggestions could not be safely applied."
      : undefined);

  const summary =
    acceptedPool.length === 0
      ? "No safe AI redesign changes remained after validation; original design preserved."
      : `Prepared ${acceptedPool.length} verified redesign change${acceptedPool.length === 1 ? "" : "s"} aligned with ${request.selectedDirection.label}.`;

  return {
    redesignId: `ai-redesign-${request.auditId}-${Date.now()}`,
    selectedDirectionLabel: request.selectedDirection.label,
    selectedVisualSystemId: vsys.id,
    provider: {
      id: providerMeta.id,
      mode: providerMeta.mode,
      usedFallback: providerMeta.usedFallback,
      ...(partialWarning ? { warningMessage: partialWarning } : {}),
    },
    acceptedChanges: acceptedPool,
    rejectedChanges,
    redesignedDocument: finalDoc,
    summary,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Stages ONLY the user-selected AI Redesign changes into the canonical updatedDesign snapshot
 * WITHOUT touching approvedDesign or inflating any audit score.
 */
export function applyAiRedesignChangesToSnapshot(
  currentSnapshot: DesignArtifactSnapshot,
  selectedChanges: ReadonlyArray<PlannedAiRedesignChange>,
  directionLabel: string,
): {
  snapshot: DesignArtifactSnapshot;
  appliedCount: number;
  summaryMessage: string;
} {
  const accepted = selectedChanges.filter((c) => c.status === "accepted" && c.structuredChange);
  if (accepted.length === 0) {
    return {
      snapshot: currentSnapshot,
      appliedCount: 0,
      summaryMessage: "Select at least one AI redesign change before applying.",
    };
  }

  const nextDoc = buildDocumentFromSelectedAiChanges(currentSnapshot.document, accepted);
  const mergedSummaries = [...currentSnapshot.appliedChangesSummary];

  for (const ch of accepted) {
    const sc = ch.structuredChange!;
    const existingIdx = mergedSummaries.findIndex(
      (s) => s.elementId === sc.elementId && s.propertyPath === sc.propertyPath,
    );
    if (existingIdx >= 0) {
      mergedSummaries[existingIdx] = {
        ...sc,
        originalValue: mergedSummaries[existingIdx]!.originalValue,
      };
    } else {
      mergedSummaries.push(sc);
    }
  }

  const baselineDoc = currentSnapshot.baselineDocument ?? currentSnapshot.document;
  const nextSnapshot = createDesignSnapshot(
    nextDoc,
    currentSnapshot.projectName,
    currentSnapshot.appliedChangeIds,
    mergedSummaries,
    currentSnapshot.revision + 1,
    baselineDoc,
  );

  return {
    snapshot: nextSnapshot,
    appliedCount: accepted.length,
    summaryMessage: `Staged ${accepted.length} AI redesign change${accepted.length === 1 ? "" : "s"} (${directionLabel}) into Updated Design (rev #${nextSnapshot.revision}). Approve and Validate above to re-score.`,
  };
}
