import type {
  AuditCategory,
  AuditIssue,
  DualAxisScoreSummary,
} from "../domain/audit.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import type {
  DesignArtifactSnapshot,
  DesignValidationSummary,
  DualPaneFixItem,
  ReauditEvidenceSummary,
  RejectedRecommendationChange,
  StructuredDesignChange,
} from "../workspace/dual-pane-helpers.ts";
import {
  buildEvidenceSnapshotFromEditorDocument,
  computeDualAxisScoresFromIssues,
  computeWcagContrastRatio,
  normalizeHexUpper,
  runDeterministicDualAxisAudit,
  type AuditEvidenceSnapshot,
} from "./dual-axis-engine.ts";

const MIN_WCAG_AA_RATIO = 4.5;
const MIN_TOUCH_TARGET_PX = 44;
const MIN_READABLE_FONT_PX = 12;

export interface RecommendationValidationDecision {
  valid: boolean;
  acceptedChanges: StructuredDesignChange[];
  rejectedChanges: RejectedRecommendationChange[];
  checks: DesignValidationSummary["checks"];
  wcagContrastPass: boolean;
  touchTargetPass: boolean;
  visualHierarchyPass: boolean;
  failureMessage?: string;
}

function getElementBodyCopyMedian(elements: ReadonlyArray<EditableElement>): number {
  const sizes = elements
    .filter((el) => el.type === "text" && typeof el.fontSize === "number" && el.fontSize < 22)
    .map((el) => el.fontSize!)
    .sort((a, b) => a - b);
  if (sizes.length === 0) return 14;
  return sizes[Math.floor(sizes.length / 2)]!;
}

function checkElementEnclosed(container: EditableElement, child: EditableElement): boolean {
  const cx = child.x + child.width / 2;
  const cy = child.y + child.height / 2;
  return (
    cx >= container.x &&
    cx <= container.x + container.width &&
    cy >= container.y &&
    cy <= container.y + container.height
  );
}

function findEnclosingContainer(
  child: EditableElement,
  elements: ReadonlyArray<EditableElement>,
): EditableElement | undefined {
  return elements
    .filter(
      (candidate) =>
        candidate.id !== child.id &&
        candidate.type === "container" &&
        normalizeHexUpper(candidate.backgroundColor) !== undefined &&
        checkElementEnclosed(candidate, child),
    )
    .sort((a, b) => a.width * a.height - b.width * b.height)[0];
}

function mapFixPropToPropertyPath(prop: string): string {
  if (prop === "backgroundColor" || prop === "color") return "fills.0.color";
  if (prop === "borderRadius") return "cornerRadius";
  return prop;
}

/**
 * Validates every recommendation-originated change against objective accessibility, contrast,
 * touch-target, typography, and higher-priority fix preservation rules BEFORE re-audit.
 */
export function validateApprovedRecommendationChanges(
  approvedDesign: DesignArtifactSnapshot,
  originalDocument: EditorDocument,
  fixes: ReadonlyArray<DualPaneFixItem>,
): RecommendationValidationDecision {
  const recChanges = approvedDesign.appliedChangesSummary.filter(
    (s) => s.source === "design-recommendation" || s.source === "design-system-fix",
  );

  const acceptedChanges: StructuredDesignChange[] = [];
  const rejectedChanges: RejectedRecommendationChange[] = [];

  const afterDoc = approvedDesign.document;
  const afterEvidence = buildEvidenceSnapshotFromEditorDocument(afterDoc);
  const afterEvById = new Map(afterEvidence.elements.map((e) => [e.id, e]));
  const origById = new Map(originalDocument.elements.map((e) => [e.id, e]));
  const afterById = new Map(afterDoc.elements.map((e) => [e.id, e]));

  // Collect claimed accessibility / applied fix locks
  const activePriorityLocks = new Map<
    string,
    { fix: DualPaneFixItem; expectedValue: unknown; propName: string }
  >();
  for (const fix of fixes) {
    if (!fix.targetElementId || !fix.patch) continue;
    const isPriority =
      fix.applied === true ||
      fix.status === "fixed" ||
      fix.status === "validated" ||
      fix.category === "accessibility" ||
      fix.category === "color-contrast";
    if (!isPriority) continue;

    // Only enforce conflict if the fix is applied or already reflected on the baseline element
    const isAppliedOnDoc =
      approvedDesign.appliedChangeIds.includes(fix.id) ||
      fix.applied === true ||
      fix.status === "fixed" ||
      fix.status === "validated";
    if (!isAppliedOnDoc) continue;

    for (const [prop, val] of Object.entries(fix.patch)) {
      if (val === undefined) continue;
      activePriorityLocks.set(`${fix.targetElementId}:${prop}`, {
        fix,
        expectedValue: val,
        propName: prop,
      });
      activePriorityLocks.set(`${fix.targetElementId}:${mapFixPropToPropertyPath(prop)}`, {
        fix,
        expectedValue: val,
        propName: prop,
      });
    }
  }

  const medianBodyPx = getElementBodyCopyMedian(afterDoc.elements);

  let contrastFailure = false;
  let touchTargetFailure = false;
  let hierarchyFailure = false;
  let conflictFailure = false;

  for (const change of recChanges) {
    const reject = (reason: string) => {
      rejectedChanges.push({ change, reason });
    };

    // 1. Conflict check with higher-priority applied accessibility/contrast fixes
    const lock =
      activePriorityLocks.get(`${change.elementId}:${change.propertyPath}`) ??
      activePriorityLocks.get(`${change.elementId}:${change.figmaProperty}`);
    if (lock) {
      const targetEl = afterById.get(change.elementId);
      const actualVal = targetEl
        ? (targetEl as unknown as Record<string, unknown>)[lock.propName]
        : undefined;
      if (!Object.is(actualVal, lock.expectedValue)) {
        conflictFailure = true;
        reject(
          `Conflicts with higher-priority accessibility fix #${lock.fix.number} (${lock.fix.title}).`,
        );
        continue;
      }
    }

    // 2. Canvas background check
    if (change.elementId === "document-canvas") {
      const canvasBg = normalizeHexUpper(afterDoc.backgroundColor);
      if (!canvasBg) {
        contrastFailure = true;
        reject("Invalid or unparseable canvas background color.");
        continue;
      }
      const failingCanvasText = afterDoc.elements.find((el) => {
        if (el.type !== "text") return false;
        if (findEnclosingContainer(el, afterDoc.elements)) return false;
        const fg = normalizeHexUpper(el.color);
        if (!fg) return false;
        return computeWcagContrastRatio(fg, canvasBg) < MIN_WCAG_AA_RATIO;
      });
      if (failingCanvasText) {
        contrastFailure = true;
        reject(
          `Canvas background ${canvasBg} fails 4.5:1 WCAG AA contrast against text element "${failingCanvasText.text?.trim() || failingCanvasText.id}".`,
        );
        continue;
      }
      acceptedChanges.push(change);
      continue;
    }

    const afterEl = afterById.get(change.elementId);
    const origEl = origById.get(change.elementId);
    const evEl = afterEvById.get(change.elementId);

    if (!afterEl || !origEl) {
      reject(`Target element "${change.elementId}" is missing from approved document.`);
      continue;
    }

    if (afterEl.text !== origEl.text) {
      reject(`Element "${change.elementId}" text content was unexpectedly altered.`);
      continue;
    }

    // 3. Color / contrast validation
    if (change.recommendationCategory === "color" || change.figmaCategory === "color") {
      if (afterEl.type === "text") {
        const fg = normalizeHexUpper(afterEl.color);
        const bg =
          normalizeHexUpper(evEl?.effectiveBackgroundColor) ??
          normalizeHexUpper(afterDoc.backgroundColor) ??
          "#FFFFFF";
        if (!fg || computeWcagContrastRatio(fg, bg) < MIN_WCAG_AA_RATIO) {
          contrastFailure = true;
          reject(
            `Text color ${afterEl.color ?? "unset"} on ${bg} fails 4.5:1 WCAG AA contrast (${fg ? computeWcagContrastRatio(fg, bg) : 0}:1).`,
          );
          continue;
        }
      } else if (afterEl.type === "button" || afterEl.type === "input") {
        const fg = normalizeHexUpper(afterEl.color);
        const bg =
          normalizeHexUpper(afterEl.backgroundColor) ??
          normalizeHexUpper(evEl?.effectiveBackgroundColor);
        if (!fg || !bg || computeWcagContrastRatio(fg, bg) < MIN_WCAG_AA_RATIO) {
          contrastFailure = true;
          reject(
            `Control contrast (${afterEl.color ?? "unset"} on ${afterEl.backgroundColor ?? "unset"}) fails 4.5:1 WCAG AA.`,
          );
          continue;
        }
      } else if (afterEl.type === "container") {
        const containerBg = normalizeHexUpper(afterEl.backgroundColor);
        if (containerBg) {
          const brokenChild = afterDoc.elements.find((child) => {
            if (child.id === afterEl.id || child.type !== "text") return false;
            if (!checkElementEnclosed(afterEl, child)) return false;
            const fg = normalizeHexUpper(child.color);
            if (!fg) return false;
            return computeWcagContrastRatio(fg, containerBg) < MIN_WCAG_AA_RATIO;
          });
          if (brokenChild) {
            contrastFailure = true;
            reject(
              `Surface background ${containerBg} fails 4.5:1 WCAG AA against enclosed text "${brokenChild.text?.trim() || brokenChild.id}".`,
            );
            continue;
          }
        }
      }
      acceptedChanges.push(change);
      continue;
    }

    // 4. Typography validation
    if (change.recommendationCategory === "typography" || change.figmaCategory === "typography") {
      if (typeof afterEl.fontSize === "number") {
        const minRequired = afterEl.type === "button" ? 14 : MIN_READABLE_FONT_PX;
        if (afterEl.fontSize < minRequired) {
          hierarchyFailure = true;
          reject(
            `Typography size ${afterEl.fontSize}px falls below readable minimum (${minRequired}px).`,
          );
          continue;
        }
        const tag = (afterDoc.reconstruction?.sourceTags?.[afterEl.id] ?? "").toLowerCase();
        const role = (afterDoc.reconstruction?.elementRoles?.[afterEl.id] ?? "").toLowerCase();
        const isHeading =
          afterEl.type === "text" &&
          (/^h[1-6]$/.test(tag) || role.includes("heading") || role.includes("hero") || (origEl.fontSize ?? 0) >= 22);
        if (isHeading && afterEl.fontSize < medianBodyPx) {
          hierarchyFailure = true;
          reject(
            `Heading fontSize (${afterEl.fontSize}px) is smaller than median body size (${medianBodyPx}px).`,
          );
          continue;
        }
      }
      acceptedChanges.push(change);
      continue;
    }

    // 5. Components / geometry validation
    if (afterEl.type === "button" || afterEl.type === "input") {
      if (afterEl.height < MIN_TOUCH_TARGET_PX || afterEl.height < Math.min(MIN_TOUCH_TARGET_PX, origEl.height)) {
        touchTargetFailure = true;
        reject(
          `Interactive target height (${afterEl.height}px) violates 44px minimum touch target standard.`,
        );
        continue;
      }
    }
    if (
      typeof afterEl.borderRadius === "number" &&
      (afterEl.borderRadius < 0 || afterEl.borderRadius > 48)
    ) {
      reject(`Component borderRadius (${afterEl.borderRadius}px) is out of safe [0, 48] bounds.`);
      continue;
    }
    if (typeof afterEl.padding === "number" && (afterEl.padding < 0 || afterEl.padding > 64)) {
      reject(`Component padding (${afterEl.padding}px) is out of safe [0, 64] bounds.`);
      continue;
    }

    acceptedChanges.push(change);
  }

  // Also check overall document interactive & contrast health for checks display
  const buttons = afterDoc.elements.filter((e) => e.type === "button");
  const allTouchTargetsPass =
    !touchTargetFailure && (buttons.length === 0 || buttons.every((b) => b.height >= MIN_TOUCH_TARGET_PX));
  const wcagContrastPass = !contrastFailure;
  const visualHierarchyPass = !hierarchyFailure;

  const checks: DesignValidationSummary["checks"] = [
    {
      name: "WCAG 2.1 AA Contrast Verification",
      status: wcagContrastPass ? "pass" : "fail",
      detail: wcagContrastPass
        ? "All modified recommendation colors maintain >= 4.5:1 WCAG AA contrast."
        : rejectedChanges.find((r) => r.change.figmaCategory === "color")?.reason ??
          "One or more color recommendations failed 4.5:1 WCAG AA contrast.",
    },
    {
      name: "W3C Minimum Touch Target Size",
      status: allTouchTargetsPass ? "pass" : "fail",
      detail: allTouchTargetsPass
        ? "Interactive controls preserve >= 44px touch target height."
        : "One or more interactive controls violate >= 44px minimum target size.",
    },
    {
      name: "Typography Hierarchy & Readability",
      status: visualHierarchyPass ? "pass" : "fail",
      detail: visualHierarchyPass
        ? "Recommended type hierarchy preserves heading/body clarity and readable sizes."
        : "Typography recommendation broke readable size or heading hierarchy rules.",
    },
    {
      name: "Accessibility Fix Conflict Protection",
      status: !conflictFailure ? "pass" : "fail",
      detail: !conflictFailure
        ? "No conflicts detected with applied accessibility or contrast fixes."
        : rejectedChanges.find((r) => r.reason.includes("accessibility fix"))?.reason ??
          "Recommendation overwrote a protected accessibility fix.",
    },
  ];

  const valid = rejectedChanges.length === 0;
  const failureMessage = valid
    ? undefined
    : `Validation rejected ${rejectedChanges.length} visual recommendation change${rejectedChanges.length === 1 ? "" : "s"}: ${rejectedChanges[0]!.reason}`;

  return {
    valid,
    acceptedChanges,
    rejectedChanges,
    checks,
    wcagContrastPass,
    touchTargetPass: allTouchTargetsPass,
    visualHierarchyPass,
    ...(failureMessage ? { failureMessage } : {}),
  };
}

function didBaselineIssueResolveByMeasurement(params: {
  fix: DualPaneFixItem;
  originalDocument: EditorDocument;
  approvedDocument: EditorDocument;
  beforeEvidence: AuditEvidenceSnapshot;
  afterEvidence: AuditEvidenceSnapshot;
  beforeAuditIssues: ReadonlyArray<{ category: AuditCategory; evidence?: { elementId?: string }; principle?: string }>;
  afterAuditIssues: ReadonlyArray<{ category: AuditCategory; evidence?: { elementId?: string }; principle?: string }>;
}): boolean {
  const {
    fix,
    originalDocument,
    approvedDocument,
    beforeEvidence,
    afterEvidence,
    beforeAuditIssues,
    afterAuditIssues,
  } = params;

  const targetId = fix.targetElementId;
  const beforeEl = targetId
    ? originalDocument.elements.find((el) => el.id === targetId)
    : undefined;
  const afterEl = targetId
    ? approvedDocument.elements.find((el) => el.id === targetId)
    : undefined;
  const beforeEv = targetId ? beforeEvidence.elements.find((e) => e.id === targetId) : undefined;
  const afterEv = targetId ? afterEvidence.elements.find((e) => e.id === targetId) : undefined;
  const category = fix.category ?? "consistency";

  // Styling-only visual recommendations cannot resolve vague CTA copy issues
  if (category === "cta-clarity") {
    return false;
  }

  if (category === "color-contrast") {
    if (!beforeEv || !afterEv || !afterEv.color || !afterEv.effectiveBackgroundColor) {
      return false;
    }
    const beforeRatio =
      beforeEv.color && beforeEv.effectiveBackgroundColor
        ? computeWcagContrastRatio(beforeEv.color, beforeEv.effectiveBackgroundColor)
        : 1;
    const afterRatio = computeWcagContrastRatio(afterEv.color, afterEv.effectiveBackgroundColor);
    const stillFailingInAfterAudit = afterAuditIssues.some(
      (i) => i.category === "color-contrast" && i.evidence?.elementId === targetId,
    );
    const propertyActuallyChanged =
      beforeEv.color !== afterEv.color ||
      beforeEv.effectiveBackgroundColor !== afterEv.effectiveBackgroundColor;
    return (
      propertyActuallyChanged &&
      beforeRatio < MIN_WCAG_AA_RATIO &&
      afterRatio >= MIN_WCAG_AA_RATIO &&
      !stillFailingInAfterAudit
    );
  }

  if (category === "accessibility") {
    if (!beforeEl || !afterEl) return false;
    if (beforeEl.type !== "button" && beforeEl.type !== "input") return false;
    const beforeUndersized =
      beforeEl.height < MIN_TOUCH_TARGET_PX || beforeEl.width < MIN_TOUCH_TARGET_PX;
    const afterSized = afterEl.height >= MIN_TOUCH_TARGET_PX && afterEl.width >= MIN_TOUCH_TARGET_PX;
    const stillFailing = afterAuditIssues.some(
      (i) => i.category === "accessibility" && i.evidence?.elementId === targetId,
    );
    return beforeUndersized && afterSized && !stillFailing;
  }

  if (category === "typography") {
    if (!beforeEl || !afterEl) return false;
    const fontChanged = beforeEl.fontSize !== afterEl.fontSize || beforeEl.fontWeight !== afterEl.fontWeight;
    const beforeTooSmall = (beforeEl.fontSize ?? 14) < 14;
    const afterReadable = (afterEl.fontSize ?? 14) >= 14;
    const stillFailing = afterAuditIssues.some(
      (i) => i.category === "typography" && i.evidence?.elementId === targetId,
    );
    return fontChanged && beforeTooSmall && afterReadable && !stillFailing;
  }

  if (category === "visual-hierarchy") {
    const hadHierarchyDefect =
      beforeAuditIssues.some((i) => i.category === "visual-hierarchy") ||
      (beforeEl && afterEl && (beforeEl.fontSize !== afterEl.fontSize || beforeEl.backgroundColor !== afterEl.backgroundColor));
    const afterHasHierarchyDefect = afterAuditIssues.some((i) => i.category === "visual-hierarchy");
    const headingsAfter = approvedDocument.elements.filter((e) => (e.fontSize ?? 0) >= 24);
    const bodyAfter = approvedDocument.elements.filter(
      (e) => e.type === "text" && typeof e.fontSize === "number" && e.fontSize < 20,
    );
    const maxHeading = headingsAfter.length > 0 ? Math.max(...headingsAfter.map((h) => h.fontSize!)) : 0;
    const minBody = bodyAfter.length > 0 ? Math.min(...bodyAfter.map((b) => b.fontSize!)) : 16;
    return Boolean(hadHierarchyDefect && !afterHasHierarchyDefect && maxHeading >= minBody * 1.5);
  }

  if (category === "layout-spacing") {
    if (!beforeEl || !afterEl) return false;
    const spacingImproved =
      (afterEl.padding ?? 0) > (beforeEl.padding ?? 0) && (afterEl.padding ?? 0) >= 16;
    const stillFailing = afterAuditIssues.some(
      (i) => i.category === "layout-spacing" && i.evidence?.elementId === targetId,
    );
    return spacingImproved && !stillFailing;
  }

  if (category === "alignment") {
    if (!beforeEl || !afterEl) return false;
    const alignmentChanged = beforeEl.alignment !== afterEl.alignment || beforeEl.x !== afterEl.x;
    const stillFailing = afterAuditIssues.some(
      (i) => i.category === "alignment" && i.evidence?.elementId === targetId,
    );
    return alignmentChanged && !stillFailing;
  }

  if (category === "consistency") {
    if (!beforeEl || !afterEl) return false;
    const radiusStandardized =
      typeof afterEl.borderRadius === "number" && afterEl.borderRadius !== beforeEl.borderRadius;
    const paddingStandardized =
      typeof afterEl.padding === "number" && afterEl.padding !== beforeEl.padding;
    const stillFailing = afterAuditIssues.some(
      (i) => i.category === "consistency" && i.evidence?.elementId === targetId,
    );
    return (radiusStandardized || paddingStandardized) && !stillFailing;
  }

  return false;
}

/**
 * Runs an objective, measurement-based re-audit on the validated & approved design snapshot.
 * Score only improves when actual audit issues on originalDocument measurably resolve in approvedDocument.
 */
export function evaluateApprovedDesignReaudit(params: {
  approvedDesign: DesignArtifactSnapshot;
  originalDocument: EditorDocument;
  fixes: ReadonlyArray<DualPaneFixItem>;
  baselineScore: number;
  baselineDualAxis?: DualAxisScoreSummary;
  acceptedChanges: StructuredDesignChange[];
  rejectedChanges: RejectedRecommendationChange[];
  explicitFixResolvedIds: ReadonlyArray<string>;
}): {
  resolvedByMeasurementIds: string[];
  unresolvedIds: string[];
  validatedScore: number;
  validatedDualAxis?: DualAxisScoreSummary;
  reauditSummary: ReauditEvidenceSummary;
  beforeAuditIssues: AuditIssue[];
  afterAuditIssues: AuditIssue[];
} {
  const {
    approvedDesign,
    originalDocument,
    fixes,
    baselineScore,
    baselineDualAxis,
    acceptedChanges,
    rejectedChanges,
    explicitFixResolvedIds,
  } = params;

  const beforeEvidence = buildEvidenceSnapshotFromEditorDocument(originalDocument);
  const afterEvidence = buildEvidenceSnapshotFromEditorDocument(approvedDesign.document);
  const beforeAudit = runDeterministicDualAxisAudit(beforeEvidence, `${approvedDesign.id}-before`);
  const afterAudit = runDeterministicDualAxisAudit(afterEvidence, `${approvedDesign.id}-reaudit`);

  const explicitSet = new Set(explicitFixResolvedIds);
  const resolvedByMeasurementIds: string[] = [];

  for (const fix of fixes) {
    if (explicitSet.has(fix.id)) continue;
    const resolved = didBaselineIssueResolveByMeasurement({
      fix,
      originalDocument,
      approvedDocument: approvedDesign.document,
      beforeEvidence,
      afterEvidence,
      beforeAuditIssues: beforeAudit.issues,
      afterAuditIssues: afterAudit.issues,
    });
    if (resolved) {
      resolvedByMeasurementIds.push(fix.id);
    }
  }

  const allResolvedSet = new Set([...explicitFixResolvedIds, ...resolvedByMeasurementIds]);
  const unresolvedFixes = fixes.filter((f) => !allResolvedSet.has(f.id));
  const unresolvedIds = unresolvedFixes.map((f) => f.id);

  const beforeMeasuredScore = beforeAudit.score.overall ?? beforeAudit.dualAxis.overall;
  const afterMeasuredScore = afterAudit.score.overall ?? afterAudit.dualAxis.overall;

  const reauditSummary: ReauditEvidenceSummary = {
    executed: true,
    baselineMeasuredIssuesCount: beforeAudit.issues.length,
    afterMeasuredIssuesCount: afterAudit.issues.length,
    acceptedRecommendationCount: acceptedChanges.length,
    rejectedRecommendationCount: rejectedChanges.length,
    resolvedByMeasurementCount: resolvedByMeasurementIds.length,
    beforeMeasuredScore,
    beforeMeasuredDualAxis: beforeAudit.dualAxis,
    afterMeasuredScore,
    afterMeasuredDualAxis: afterAudit.dualAxis,
  };

  // Detect objective regression: zero baseline issues resolved AND new deterministic violations lowered measured quality
  const newlyIntroducedCount = Math.max(0, afterAudit.issues.length - beforeAudit.issues.length);
  const measuredDrop = beforeMeasuredScore - afterMeasuredScore;
  if (allResolvedSet.size === 0 && newlyIntroducedCount > 0 && measuredDrop >= 2) {
    const validatedScore = Math.max(0, Math.round(baselineScore - measuredDrop));
    const validatedDualAxis: DualAxisScoreSummary | undefined = baselineDualAxis
      ? (() => {
          const uiDrop = Math.max(0, beforeAudit.dualAxis.uiScore - afterAudit.dualAxis.uiScore);
          const uxDrop = Math.max(0, beforeAudit.dualAxis.uxScore - afterAudit.dualAxis.uxScore);
          const uiScore = Math.max(0, baselineDualAxis.uiScore - uiDrop);
          const uxScore = Math.max(0, baselineDualAxis.uxScore - uxDrop);
          return {
            overall: Math.round((uiScore + uxScore) / 2),
            uiScore,
            uxScore,
            uiSubcategories: uiDrop > 0 ? afterAudit.dualAxis.uiSubcategories : baselineDualAxis.uiSubcategories,
            uxSubcategories: uxDrop > 0 ? afterAudit.dualAxis.uxSubcategories : baselineDualAxis.uxSubcategories,
          };
        })()
      : undefined;

    return {
      resolvedByMeasurementIds: [],
      unresolvedIds,
      validatedScore: validatedDualAxis ? validatedDualAxis.overall : validatedScore,
      ...(validatedDualAxis ? { validatedDualAxis } : {}),
      reauditSummary,
      beforeAuditIssues: beforeAudit.issues,
      afterAuditIssues: afterAudit.issues,
    };
  }

  // CRITICAL: If zero baseline issues were actually resolved, score stays equal to baselineScore.
  if (allResolvedSet.size === 0) {
    return {
      resolvedByMeasurementIds: [],
      unresolvedIds,
      validatedScore: baselineScore,
      ...(baselineDualAxis ? { validatedDualAxis: baselineDualAxis } : {}),
      reauditSummary,
      beforeAuditIssues: beforeAudit.issues,
      afterAuditIssues: afterAudit.issues,
    };
  }

  const recomputed = computeDualAxisScoresFromIssues(
    unresolvedFixes.map((f) => ({
      axis: f.axis,
      category: f.category ?? ("consistency" as AuditCategory),
      severity: f.severity,
      principle: f.principle,
    })),
    approvedDesign.document.elements.length,
  );

  const resolvedFixesList = fixes.filter((f) => allResolvedSet.has(f.id));
  const validatedDualAxis: DualAxisScoreSummary | undefined = baselineDualAxis
    ? (() => {
        const uiResolved = resolvedFixesList.some((f) => f.axis === "UI");
        const uxResolved = resolvedFixesList.some((f) => f.axis !== "UI");
        const uiScore = uiResolved
          ? Math.max(baselineDualAxis.uiScore, recomputed.dualAxis.uiScore)
          : baselineDualAxis.uiScore;
        const uxScore = uxResolved
          ? Math.max(baselineDualAxis.uxScore, recomputed.dualAxis.uxScore)
          : baselineDualAxis.uxScore;
        const overall = Math.round((uiScore + uxScore) / 2);
        return {
          overall,
          uiScore,
          uxScore,
          uiSubcategories: uiResolved
            ? recomputed.dualAxis.uiSubcategories
            : baselineDualAxis.uiSubcategories,
          uxSubcategories: uxResolved
            ? recomputed.dualAxis.uxSubcategories
            : baselineDualAxis.uxSubcategories,
        };
      })()
    : undefined;

  const validatedBoost = resolvedFixesList.reduce((sum, f) => sum + f.scoreBoost, 0);
  const validatedScore = validatedDualAxis
    ? validatedDualAxis.overall
    : Math.min(98, Math.max(baselineScore, baselineScore + validatedBoost));

  return {
    resolvedByMeasurementIds,
    unresolvedIds,
    validatedScore,
    ...(validatedDualAxis ? { validatedDualAxis } : {}),
    reauditSummary,
    beforeAuditIssues: beforeAudit.issues,
    afterAuditIssues: afterAudit.issues,
  };
}
