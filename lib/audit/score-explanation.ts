import {
  auditCategoryLabels,
  type AuditAxis,
  type AuditCategory,
  type AuditIssue,
  type CategoryScoreComparison,
  type DualAxisScoreSummary,
  type IssueResolutionDetail,
  type IssueResolutionProvenance,
  type IssueSeverity,
  type IssueSeverityChange,
  type ScoreExplanation,
  type ScoreExplanationEvidenceItem,
  type ScoreExplanationStatus,
} from "../domain/audit.ts";
import type { EditableElement, EditorDocument } from "../domain/editor.ts";
import { compareAuditResults } from "../ai/audit-comparison.ts";
import {
  computeDualAxisScoresFromIssues,
  computeWcagContrastRatio,
  normalizeHexUpper,
} from "./dual-axis-engine.ts";
import type {
  DesignArtifactSnapshot,
  DualPaneFixItem,
  StructuredDesignChange,
} from "../workspace/dual-pane-helpers.ts";

const CATEGORY_AXIS_MAP: Record<AuditCategory, AuditAxis> = {
  "layout-spacing": "UI",
  alignment: "UI",
  typography: "UI",
  "visual-hierarchy": "UI",
  "color-contrast": "UX",
  "cta-clarity": "UX",
  accessibility: "UX",
  consistency: "UI",
};

const PROVENANCE_LABELS: Record<IssueResolutionProvenance, string> = {
  "ai-fix": "AI Fix",
  "manual-fix": "Manual Fix",
  "design-recommendation": "Design Recommendation",
  "ai-visual-redesign": "Whole-design AI Redesign",
  "design-system-fix": "Design System Fix",
  "objective-measurement": "Objective Re-audit Measurement",
};

const SEVERITY_ORDER: Record<IssueSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function formatSeverityTitle(severity: IssueSeverity | "resolved"): string {
  if (severity === "resolved") return "Resolved";
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

export function formatProvenanceLabel(provenance: IssueResolutionProvenance): string {
  return PROVENANCE_LABELS[provenance] ?? "Objective Re-audit Measurement";
}

function resolveBackgroundHex(el: EditableElement, doc: EditorDocument): string | undefined {
  return (
    normalizeHexUpper(el.backgroundColor) ??
    normalizeHexUpper(doc.reconstruction?.elementBackdrops?.[el.id]) ??
    normalizeHexUpper(doc.backgroundColor)
  );
}

function inferIssueCategory(fix: DualPaneFixItem): AuditCategory {
  if (fix.category) return fix.category;
  const label = `${fix.categoryLabel} ${fix.title}`.toLowerCase();
  if (label.includes("contrast") || label.includes("color")) return "color-contrast";
  if (label.includes("touch") || label.includes("target") || label.includes("access")) return "accessibility";
  if (label.includes("typo") || label.includes("font")) return "typography";
  if (label.includes("cta") || label.includes("action")) return "cta-clarity";
  if (label.includes("hierarch")) return "visual-hierarchy";
  if (label.includes("align")) return "alignment";
  if (label.includes("spac") || label.includes("pad")) return "layout-spacing";
  return "consistency";
}

function doesChangeMatchFixProperties(fix: DualPaneFixItem, change: StructuredDesignChange): boolean {
  const patchKeys = Object.keys(fix.patch ?? {});
  if (patchKeys.includes(change.figmaProperty)) return true;
  if (fix.structuredChange?.propertyPath && change.propertyPath === fix.structuredChange.propertyPath) return true;
  if (fix.structuredChange?.figmaCategory && change.figmaCategory === fix.structuredChange.figmaCategory) return true;
  return false;
}

function resolveIssueProvenance(
  fix: DualPaneFixItem,
  appliedChangesSummary: ReadonlyArray<StructuredDesignChange>,
  resolvedByMeasurementIds: ReadonlySet<string>,
): { provenance: IssueResolutionProvenance; matchingChanges: StructuredDesignChange[] } {
  const exactIssueMatches = appliedChangesSummary.filter(
    (c) =>
      c.issueId === fix.id ||
      (c.recommendationId &&
        (c.recommendationId === fix.id || c.recommendationId === `ai-redesign:${fix.id}`)),
  );

  const elementPropertyMatches =
    exactIssueMatches.length === 0 && fix.targetElementId
      ? appliedChangesSummary.filter(
          (c) =>
            c.elementId === fix.targetElementId &&
            (!c.issueId || c.issueId === fix.id) &&
            doesChangeMatchFixProperties(fix, c),
        )
      : [];

  const directMatches = exactIssueMatches.length > 0 ? exactIssueMatches : elementPropertyMatches;

  const prioritized =
    directMatches.find((c) => c.originMethod === "ai-visual-redesign" || c.recommendationId?.startsWith("ai-redesign:")) ??
    directMatches.find((c) => c.originMethod === "design-system-fix" || c.source === "design-system-fix") ??
    directMatches.find((c) => c.originMethod === "manual-fix" || c.source === "manual-fix" || c.source === "manual-edit") ??
    directMatches.find((c) => c.originMethod === "ai-fix" || c.source === "ai-fix") ??
    directMatches.find((c) => c.originMethod === "design-recommendation" || c.source === "design-recommendation");

  if (prioritized) {
    if (prioritized.originMethod) {
      return { provenance: prioritized.originMethod, matchingChanges: directMatches };
    }
    if (prioritized.source === "design-system-fix") {
      return { provenance: "design-system-fix", matchingChanges: directMatches };
    }
    if (prioritized.recommendationId?.startsWith("ai-redesign:")) {
      return { provenance: "ai-visual-redesign", matchingChanges: directMatches };
    }
    if (prioritized.source === "manual-fix" || prioritized.source === "manual-edit") {
      return { provenance: "manual-fix", matchingChanges: directMatches };
    }
    if (prioritized.source === "design-recommendation") {
      return { provenance: "design-recommendation", matchingChanges: directMatches };
    }
    if (prioritized.source === "ai-fix") {
      return { provenance: "ai-fix", matchingChanges: directMatches };
    }
  }

  if (fix.fixOrigin === "manual-fix") {
    return { provenance: "manual-fix", matchingChanges: directMatches };
  }
  if (fix.fixOrigin === "ai-fix" || (fix.applied && !resolvedByMeasurementIds.has(fix.id))) {
    return { provenance: "ai-fix", matchingChanges: directMatches };
  }
  return { provenance: "objective-measurement", matchingChanges: directMatches };
}

function detectPartialImprovement(params: {
  fix: DualPaneFixItem;
  originalDocument: EditorDocument;
  approvedDocument: EditorDocument;
  matchedAfterSeverity?: IssueSeverity;
}): { improved: boolean; detail: string } {
  const { fix, originalDocument, approvedDocument, matchedAfterSeverity } = params;

  if (matchedAfterSeverity && SEVERITY_ORDER[matchedAfterSeverity] < SEVERITY_ORDER[fix.severity]) {
    return {
      improved: true,
      detail: `Re-audit reduced severity from ${fix.severity} to ${matchedAfterSeverity}, though remaining criteria still need attention.`,
    };
  }

  if (!fix.targetElementId) return { improved: false, detail: "" };
  const beforeEl = originalDocument.elements.find((el) => el.id === fix.targetElementId);
  const afterEl = approvedDocument.elements.find((el) => el.id === fix.targetElementId);
  if (!beforeEl || !afterEl) return { improved: false, detail: "" };

  const cat = inferIssueCategory(fix);
  if (cat === "color-contrast") {
    const fgBefore = normalizeHexUpper(beforeEl.color);
    const bgBefore = resolveBackgroundHex(beforeEl, originalDocument);
    const fgAfter = normalizeHexUpper(afterEl.color);
    const bgAfter = resolveBackgroundHex(afterEl, approvedDocument);
    if (fgBefore && bgBefore && fgAfter && bgAfter) {
      const rBefore = computeWcagContrastRatio(fgBefore, bgBefore);
      const rAfter = computeWcagContrastRatio(fgAfter, bgAfter);
      if (rAfter >= rBefore + 0.4 && rAfter < 4.5) {
        return {
          improved: true,
          detail: `Contrast improved from ${rBefore.toFixed(1)}:1 to ${rAfter.toFixed(1)}:1, but remains below the 4.5:1 WCAG AA target.`,
        };
      }
    }
  }

  if (cat === "accessibility" && (beforeEl.type === "button" || beforeEl.type === "input")) {
    if (afterEl.height > beforeEl.height && afterEl.height < 44) {
      return {
        improved: true,
        detail: `Interactive target height increased from ${beforeEl.height}px to ${afterEl.height}px, still below the 44px minimum.`,
      };
    }
  }

  if (cat === "typography" && typeof beforeEl.fontSize === "number" && typeof afterEl.fontSize === "number") {
    if (afterEl.fontSize > beforeEl.fontSize && afterEl.fontSize < 14) {
      return {
        improved: true,
        detail: `Font size increased from ${beforeEl.fontSize}px to ${afterEl.fontSize}px, still below the 14px minimum.`,
      };
    }
  }

  return { improved: false, detail: "" };
}

function buildResolvedEvidenceStatement(params: {
  fix: DualPaneFixItem;
  provenance: IssueResolutionProvenance;
  matchingChanges: StructuredDesignChange[];
  originalDocument: EditorDocument;
  approvedDocument: EditorDocument;
}): { evidenceStatement: string; changeSummary?: string; beforeValue?: string; afterValue?: string; elementLabel?: string } {
  const { fix, provenance, matchingChanges, originalDocument, approvedDocument } = params;
  const provLabel = formatProvenanceLabel(provenance);
  const beforeEl = fix.targetElementId
    ? originalDocument.elements.find((e) => e.id === fix.targetElementId)
    : undefined;
  const afterEl = fix.targetElementId
    ? approvedDocument.elements.find((e) => e.id === fix.targetElementId)
    : undefined;

  const primarySc = matchingChanges[0] ?? fix.structuredChange;
  const firstPropChange = fix.changes?.[0];
  const elementLabel =
    primarySc?.elementLabel ?? fix.affectedElementName ?? afterEl?.text?.trim() ?? fix.targetElementId;

  if (primarySc) {
    return {
      elementLabel,
      beforeValue: primarySc.originalValue,
      afterValue: primarySc.updatedValue,
      changeSummary: `${primarySc.property}: ${primarySc.originalValue} → ${primarySc.updatedValue}`,
      evidenceStatement: `Verified via ${provLabel}: ${primarySc.property} changed from ${primarySc.originalValue} to ${primarySc.updatedValue} and passed objective re-audit checks.`,
    };
  }

  if (firstPropChange) {
    return {
      elementLabel,
      beforeValue: firstPropChange.from,
      afterValue: firstPropChange.to,
      changeSummary: `${firstPropChange.label}: ${firstPropChange.from} → ${firstPropChange.to}`,
      evidenceStatement: `Verified via ${provLabel}: ${firstPropChange.label} updated from ${firstPropChange.from} to ${firstPropChange.to} in the approved snapshot.`,
    };
  }

  if (beforeEl && afterEl) {
    const diffs: string[] = [];
    if (beforeEl.color !== afterEl.color) diffs.push(`color ${beforeEl.color ?? "unset"} → ${afterEl.color ?? "unset"}`);
    if (beforeEl.backgroundColor !== afterEl.backgroundColor) diffs.push(`fill ${beforeEl.backgroundColor ?? "unset"} → ${afterEl.backgroundColor ?? "unset"}`);
    if (beforeEl.height !== afterEl.height) diffs.push(`height ${beforeEl.height}px → ${afterEl.height}px`);
    if (beforeEl.fontSize !== afterEl.fontSize) diffs.push(`fontSize ${beforeEl.fontSize ?? "auto"}px → ${afterEl.fontSize ?? "auto"}px`);
    if (beforeEl.padding !== afterEl.padding) diffs.push(`padding ${beforeEl.padding ?? "auto"}px → ${afterEl.padding ?? "auto"}px`);
    const summary = diffs.length > 0 ? diffs.join(", ") : "DOM properties verified";
    return {
      elementLabel,
      changeSummary: summary,
      evidenceStatement: `Verified via ${provLabel}: ${summary} confirmed resolved by re-audit measurements.`,
    };
  }

  return {
    elementLabel,
    evidenceStatement: `Confirmed objectively resolved in the re-audit (${provLabel}).`,
  };
}

export interface BuildScoreExplanationParams {
  reAuditId: string;
  baselineAuditId?: string;
  reAuditedAt?: string;
  baselineScore: number;
  baselineDualAxis?: DualAxisScoreSummary;
  afterScore: number;
  afterDualAxis?: DualAxisScoreSummary;
  originalDocument?: EditorDocument;
  approvedDocument?: EditorDocument;
  fixes: ReadonlyArray<DualPaneFixItem>;
  resolvedIssueIds: ReadonlyArray<string>;
  unresolvedIssueIds: ReadonlyArray<string>;
  resolvedByMeasurementIds?: ReadonlyArray<string>;
  appliedChangesSummary?: ReadonlyArray<StructuredDesignChange>;
  beforeAuditIssues?: ReadonlyArray<AuditIssue>;
  afterAuditIssues?: ReadonlyArray<AuditIssue>;
  validationPassed: boolean;
  validationFailureMessage?: string;
}

export function buildScoreExplanation(params: BuildScoreExplanationParams): ScoreExplanation {
  const reAuditedAt = params.reAuditedAt ?? new Date().toISOString();
  const reAuditId = params.reAuditId || `reaudit-${Date.now()}`;
  const hasCompleteData =
    Number.isFinite(params.baselineScore) &&
    Number.isFinite(params.afterScore) &&
    Boolean(params.originalDocument && Array.isArray(params.originalDocument.elements)) &&
    Boolean(params.approvedDocument && Array.isArray(params.approvedDocument.elements)) &&
    Array.isArray(params.fixes);

  if (!hasCompleteData) {
    const safeBefore = Number.isFinite(params.baselineScore) ? Math.round(params.baselineScore) : 0;
    const safeAfter = Number.isFinite(params.afterScore) ? Math.round(params.afterScore) : safeBefore;
    return {
      version: "v1",
      validationStatus: "incomplete-evidence",
      reAuditId,
      baselineAuditId: params.baselineAuditId,
      reAuditedAt,
      beforeOverallScore: safeBefore,
      afterOverallScore: safeBefore,
      overallDelta: 0,
      ui: {
        before: params.baselineDualAxis?.uiScore ?? safeBefore,
        after: params.baselineDualAxis?.uiScore ?? safeBefore,
        delta: 0,
      },
      ux: {
        before: params.baselineDualAxis?.uxScore ?? safeBefore,
        after: params.baselineDualAxis?.uxScore ?? safeBefore,
        delta: 0,
      },
      categories: [],
      resolvedIssues: [],
      partiallyImprovedIssues: [],
      remainingIssues: [],
      severityChanges: [],
      evidence: [],
      scoreImpactReasons: [
        "Re-audit evidence was incomplete or malformed, so baseline score remained unchanged.",
      ],
      summaryHeadline: `Incomplete re-audit evidence · Score held at ${safeBefore}/100 (after snapshot score ${safeAfter}/100 discarded).`,
    };
  }

  const originalDocument = params.originalDocument!;
  const approvedDocument = params.approvedDocument!;
  const fixes = params.fixes;
  const resolvedSet = new Set(params.resolvedIssueIds);
  const resolvedByMeasurementSet = new Set(params.resolvedByMeasurementIds ?? []);
  const appliedChangesSummary = params.appliedChangesSummary ?? [];
  const beforeAuditIssues = params.beforeAuditIssues ?? [];
  const afterAuditIssues = params.afterAuditIssues ?? [];

  const beforeOverallScore = Math.round(params.baselineScore);
  const afterOverallScore = params.validationPassed
    ? Math.round(params.afterScore)
    : beforeOverallScore;
  const overallDelta = afterOverallScore - beforeOverallScore;

  // Derive consistent before & after Dual-Axis and Category scores using existing computeDualAxisScoresFromIssues
  const baselineFixIssueInputs = fixes.map((f) => ({
    axis: f.axis,
    category: inferIssueCategory(f),
    severity: f.severity,
    principle: f.principle,
  }));
  const baselineComputed = computeDualAxisScoresFromIssues(
    baselineFixIssueInputs,
    Math.max(1, originalDocument.elements.length),
  );

  const beforeUIScore = Math.round(
    params.baselineDualAxis?.uiScore ?? baselineComputed.dualAxis.uiScore,
  );
  const beforeUXScore = Math.round(
    params.baselineDualAxis?.uxScore ?? baselineComputed.dualAxis.uxScore,
  );

  // Compare raw AuditIssues via existing compareAuditResults when both before/after AuditIssue lists exist
  const baseStubAudit = {
    id: params.baselineAuditId ?? reAuditId,
    projectId: "audit-comparison",
    inputIds: [] as string[],
    status: "complete" as const,
    issueIds: beforeAuditIssues.map((i) => i.id),
    recommendationIds: [] as string[],
    createdAt: reAuditedAt,
  };
  const auditComparison =
    beforeAuditIssues.length > 0 || afterAuditIssues.length > 0
      ? compareAuditResults(
          {
            audit: baseStubAudit,
            score: { overall: beforeOverallScore, categories: baselineComputed.uxScore.categories, scale: { min: 0, max: 100 } },
            issues: [...beforeAuditIssues],
            recommendations: [],
          },
          {
            audit: { ...baseStubAudit, id: reAuditId, issueIds: afterAuditIssues.map((i) => i.id) },
            score: { overall: afterOverallScore, categories: baselineComputed.uxScore.categories, scale: { min: 0, max: 100 } },
            issues: [...afterAuditIssues],
            recommendations: [],
          },
        )
      : null;

  const newMeasuredIssues = auditComparison
    ? afterAuditIssues.filter((i) => auditComparison.newIssueIds.includes(i.id))
    : [];

  const remainingFixInputs = fixes
    .filter((f) => !resolvedSet.has(f.id))
    .map((f) => ({
      axis: f.axis,
      category: inferIssueCategory(f),
      severity: f.severity,
      principle: f.principle,
    }));
  const afterRegressionInputs = newMeasuredIssues.map((i) => ({
    axis: i.axis,
    category: i.category,
    severity: i.severity,
    principle: i.principle,
  }));

  const afterComputed = params.validationPassed
    ? computeDualAxisScoresFromIssues(
        [...remainingFixInputs, ...afterRegressionInputs],
        Math.max(1, approvedDocument.elements.length),
      )
    : baselineComputed;

  const afterUIScore = params.validationPassed
    ? Math.round(params.afterDualAxis?.uiScore ?? afterComputed.dualAxis.uiScore)
    : beforeUIScore;
  const afterUXScore = params.validationPassed
    ? Math.round(params.afterDualAxis?.uxScore ?? afterComputed.dualAxis.uxScore)
    : beforeUXScore;

  // Classify every original issue: Resolved vs Partially Improved vs Still Unresolved
  const resolvedIssues: IssueResolutionDetail[] = [];
  const partiallyImprovedIssues: IssueResolutionDetail[] = [];
  const remainingIssues: IssueResolutionDetail[] = [];
  const severityChanges: IssueSeverityChange[] = [];
  const evidence: ScoreExplanationEvidenceItem[] = [];

  for (const fix of fixes) {
    const category = inferIssueCategory(fix);
    const axis: AuditAxis = fix.axis ?? CATEGORY_AXIS_MAP[category];
    const isResolved = params.validationPassed && resolvedSet.has(fix.id);
    const { provenance, matchingChanges } = resolveIssueProvenance(
      fix,
      appliedChangesSummary,
      resolvedByMeasurementSet,
    );

    if (isResolved) {
      const provLabel = formatProvenanceLabel(provenance);
      const resolvedEvidence = buildResolvedEvidenceStatement({
        fix,
        provenance,
        matchingChanges,
        originalDocument,
        approvedDocument,
      });

      resolvedIssues.push({
        issueId: fix.id,
        issueNumber: fix.number,
        title: fix.title,
        category,
        categoryLabel: fix.categoryLabel || auditCategoryLabels[category],
        axis,
        beforeSeverity: fix.severity,
        afterSeverity: "resolved",
        status: "resolved",
        provenance,
        provenanceLabel: provLabel,
        evidenceStatement: resolvedEvidence.evidenceStatement,
        ...(resolvedEvidence.changeSummary ? { changeSummary: resolvedEvidence.changeSummary } : {}),
      });

      severityChanges.push({
        issueId: fix.id,
        issueNumber: fix.number,
        title: fix.title,
        category,
        beforeSeverity: fix.severity,
        afterSeverity: "resolved",
        label: `${formatSeverityTitle(fix.severity)} → Resolved`,
      });

      evidence.push({
        id: `ev-${fix.id}`,
        title: fix.title,
        category,
        provenance,
        provenanceLabel: provLabel,
        ...(resolvedEvidence.elementLabel ? { elementLabel: resolvedEvidence.elementLabel } : {}),
        ...(resolvedEvidence.beforeValue ? { beforeValue: resolvedEvidence.beforeValue } : {}),
        ...(resolvedEvidence.afterValue ? { afterValue: resolvedEvidence.afterValue } : {}),
        detail: resolvedEvidence.evidenceStatement,
      });
      continue;
    }

    // Match any corresponding remaining issue in afterAuditIssues to see if severity objectively changed
    const matchedAfterAudit = afterAuditIssues.find(
      (afterIssue) =>
        afterIssue.category === category &&
        ((fix.targetElementId && afterIssue.evidence?.elementId === fix.targetElementId) ||
          afterIssue.title.toLowerCase() === fix.title.toLowerCase()),
    );
    const matchedSeverity = matchedAfterAudit?.severity;

    if (matchedSeverity && matchedSeverity !== fix.severity) {
      severityChanges.push({
        issueId: fix.id,
        issueNumber: fix.number,
        title: fix.title,
        category,
        beforeSeverity: fix.severity,
        afterSeverity: matchedSeverity,
        label: `${formatSeverityTitle(fix.severity)} → ${formatSeverityTitle(matchedSeverity)}`,
      });
    }

    const partial = params.validationPassed
      ? detectPartialImprovement({
          fix,
          originalDocument,
          approvedDocument,
          matchedAfterSeverity: matchedSeverity,
        })
      : { improved: false, detail: "" };

    const detail: IssueResolutionDetail = {
      issueId: fix.id,
      issueNumber: fix.number,
      title: fix.title,
      category,
      categoryLabel: fix.categoryLabel || auditCategoryLabels[category],
      axis,
      beforeSeverity: fix.severity,
      afterSeverity: matchedSeverity ?? fix.severity,
      status: partial.improved ? "partially-improved" : "unresolved",
      ...(fix.applied ? { provenance, provenanceLabel: formatProvenanceLabel(provenance) } : {}),
      evidenceStatement: !params.validationPassed
        ? "Validation failed before re-audit; issue remains unresolved."
        : partial.improved
          ? partial.detail
          : fix.applied
            ? "Edited or staged, but objective re-audit did not verify resolution of the underlying violation."
            : "No resolved modification was verified for this issue in the approved design.",
    };

    if (partial.improved) {
      partiallyImprovedIssues.push(detail);
    } else {
      remainingIssues.push(detail);
    }
  }

  // Build real CategoryScoreComparison entries for categories relevant to this audit/re-audit
  const presentCategories = new Set<AuditCategory>();
  for (const fix of fixes) presentCategories.add(inferIssueCategory(fix));
  for (const issue of newMeasuredIssues) presentCategories.add(issue.category);

  const categories: CategoryScoreComparison[] = Array.from(presentCategories).map((category) => {
    const beforeCatScore = Math.round(baselineComputed.uxScore.categories[category] ?? 100);
    const afterCatScore = params.validationPassed
      ? Math.round(afterComputed.uxScore.categories[category] ?? beforeCatScore)
      : beforeCatScore;
    const delta = afterCatScore - beforeCatScore;
    const resolvedCount = resolvedIssues.filter((i) => i.category === category).length;
    const remainingCount =
      remainingIssues.filter((i) => i.category === category).length +
      partiallyImprovedIssues.filter((i) => i.category === category).length +
      newMeasuredIssues.filter((i) => i.category === category).length;

    let explanation = `${auditCategoryLabels[category]} remained unchanged at ${beforeCatScore}/100.`;
    if (delta > 0 && resolvedCount > 0) {
      explanation = `${auditCategoryLabels[category]} improved by +${delta} pts (${beforeCatScore} → ${afterCatScore}) after ${resolvedCount} verified issue${resolvedCount === 1 ? "" : "s"} resolved.`;
    } else if (delta < 0) {
      explanation = `${auditCategoryLabels[category]} regressed by ${delta} pts (${beforeCatScore} → ${afterCatScore}) due to new or worsened measured findings.`;
    } else if (remainingCount > 0) {
      explanation = `${auditCategoryLabels[category]} stayed at ${beforeCatScore}/100 with ${remainingCount} unresolved finding${remainingCount === 1 ? "" : "s"}.`;
    }

    return {
      category,
      label: auditCategoryLabels[category],
      axis: CATEGORY_AXIS_MAP[category],
      beforeScore: beforeCatScore,
      afterScore: afterCatScore,
      delta,
      resolvedCount,
      remainingCount,
      explanation,
    };
  });

  // Determine overall validationStatus
  let validationStatus: ScoreExplanationStatus = "unchanged";
  if (!params.validationPassed) {
    validationStatus = "validation-failed";
  } else if (overallDelta < 0 || (newMeasuredIssues.length > 0 && resolvedIssues.length === 0)) {
    validationStatus = "regressed";
  } else if (overallDelta > 0 || resolvedIssues.length > 0) {
    validationStatus = "improved";
  }

  // Generate factual, evidence-only Score Impact Reasons ("Why did your score change?")
  const scoreImpactReasons: string[] = [];
  if (!params.validationPassed) {
    scoreImpactReasons.push(
      params.validationFailureMessage ??
        "Validation rejected unsafe or conflicting changes, so no re-audit score change was applied.",
    );
  } else {
    if (resolvedIssues.length > 0) {
      const highOrCritical = resolvedIssues.filter(
        (i) => i.beforeSeverity === "critical" || i.beforeSeverity === "high",
      ).length;
      const provenanceCounts = new Map<IssueResolutionProvenance, number>();
      for (const item of resolvedIssues) {
        const key = item.provenance ?? "objective-measurement";
        provenanceCounts.set(key, (provenanceCounts.get(key) ?? 0) + 1);
      }
      const provSummary = Array.from(provenanceCounts.entries())
        .map(([p, count]) => `${count} via ${formatProvenanceLabel(p)}`)
        .join(", ");

      scoreImpactReasons.push(
        `${resolvedIssues.length} baseline issue${resolvedIssues.length === 1 ? " was" : "s were"} objectively resolved (${provSummary})${highOrCritical > 0 ? `, including ${highOrCritical} high/critical priority finding${highOrCritical === 1 ? "" : "s"}` : ""}.`,
      );
    }

    for (const cat of categories.filter((c) => c.delta > 0)) {
      scoreImpactReasons.push(cat.explanation);
    }
    for (const cat of categories.filter((c) => c.delta < 0)) {
      scoreImpactReasons.push(cat.explanation);
    }

    if (partiallyImprovedIssues.length > 0) {
      scoreImpactReasons.push(
        `${partiallyImprovedIssues.length} issue${partiallyImprovedIssues.length === 1 ? " showed" : "s showed"} partial improvement but did not yet pass full resolution thresholds.`,
      );
    }

    if (newMeasuredIssues.length > 0) {
      scoreImpactReasons.push(
        `${newMeasuredIssues.length} new regression finding${newMeasuredIssues.length === 1 ? " was" : "s were"} detected in the re-audited design (${newMeasuredIssues.map((i) => i.title).slice(0, 2).join("; ")}).`,
      );
    }

    const totalRemaining = remainingIssues.length + partiallyImprovedIssues.length;
    if (totalRemaining > 0) {
      scoreImpactReasons.push(
        `${totalRemaining} issue${totalRemaining === 1 ? " remains" : "s remain"} unresolved (${remainingIssues
          .concat(partiallyImprovedIssues)
          .slice(0, 2)
          .map((i) => i.categoryLabel)
          .join(", ")}).`,
      );
    }

    if (resolvedIssues.length === 0 && newMeasuredIssues.length === 0) {
      scoreImpactReasons.push(
        "No baseline issues were objectively resolved in the re-audited design, so the overall score remained unchanged.",
      );
    }
  }

  let summaryHeadline = `Score unchanged at ${afterOverallScore}/100 (+0)`;
  let regressionWarning: string | undefined;

  if (validationStatus === "validation-failed") {
    summaryHeadline = `Validation blocked re-audit · Score preserved at ${beforeOverallScore}/100`;
  } else if (validationStatus === "regressed") {
    summaryHeadline = `Score decreased by ${overallDelta} pts (${beforeOverallScore} → ${afterOverallScore}/100)`;
    regressionWarning =
      newMeasuredIssues.length > 0
        ? `Re-audit detected ${newMeasuredIssues.length} newly introduced finding${newMeasuredIssues.length === 1 ? "" : "s"} in the approved snapshot.`
        : "Re-audit detected lower measured quality across one or more audit categories.";
  } else if (validationStatus === "improved") {
    summaryHeadline =
      overallDelta > 0
        ? `+${overallDelta} overall improvement (${beforeOverallScore} → ${afterOverallScore}/100)`
        : `${resolvedIssues.length} issue${resolvedIssues.length === 1 ? "" : "s"} resolved (${beforeOverallScore} → ${afterOverallScore}/100)`;
  }

  return {
    version: "v1",
    validationStatus,
    reAuditId,
    ...(params.baselineAuditId ? { baselineAuditId: params.baselineAuditId } : {}),
    reAuditedAt,
    beforeOverallScore,
    afterOverallScore,
    overallDelta,
    ui: {
      before: beforeUIScore,
      after: afterUIScore,
      delta: afterUIScore - beforeUIScore,
    },
    ux: {
      before: beforeUXScore,
      after: afterUXScore,
      delta: afterUXScore - beforeUXScore,
    },
    categories,
    resolvedIssues,
    partiallyImprovedIssues,
    remainingIssues,
    severityChanges,
    evidence,
    scoreImpactReasons,
    summaryHeadline,
    ...(regressionWarning ? { regressionWarning } : {}),
  };
}

export interface ValidatedReauditRequestPayload {
  projectId: string;
  baselineAuditId?: string;
  baselineScore: number;
  baselineDualAxis?: DualAxisScoreSummary;
  originalDocument: EditorDocument;
  approvedDesign: DesignArtifactSnapshot;
  fixes: DualPaneFixItem[];
}

export function parseAndValidateReauditPayload(
  rawBody: unknown,
): { ok: true; data: ValidatedReauditRequestPayload } | { ok: false; error: string } {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return { ok: false, error: "Invalid re-audit request body." };
  }

  const body = rawBody as Record<string, unknown>;
  if (typeof body.projectId !== "string" || body.projectId.trim().length === 0) {
    return { ok: false, error: "projectId is required." };
  }
  if (typeof body.baselineScore !== "number" || !Number.isFinite(body.baselineScore) || body.baselineScore < 0 || body.baselineScore > 100) {
    return { ok: false, error: "baselineScore must be a valid number between 0 and 100." };
  }

  const origDoc = body.originalDocument as Partial<EditorDocument> | undefined;
  if (!origDoc || typeof origDoc !== "object" || !Array.isArray(origDoc.elements)) {
    return { ok: false, error: "originalDocument with elements array is required." };
  }

  const approved = body.approvedDesign as Partial<DesignArtifactSnapshot> | undefined;
  if (
    !approved ||
    typeof approved !== "object" ||
    typeof approved.id !== "string" ||
    approved.id.trim().length === 0 ||
    typeof approved.revision !== "number" ||
    !Number.isFinite(approved.revision) ||
    !approved.document ||
    !Array.isArray(approved.document.elements) ||
    !Array.isArray(approved.appliedChangeIds)
  ) {
    return { ok: false, error: "Valid approvedDesign snapshot is required." };
  }

  if (!Array.isArray(body.fixes)) {
    return { ok: false, error: "fixes array is required." };
  }

  return {
    ok: true,
    data: {
      projectId: body.projectId.trim(),
      ...(typeof body.baselineAuditId === "string" && body.baselineAuditId.trim()
        ? { baselineAuditId: body.baselineAuditId.trim() }
        : {}),
      baselineScore: body.baselineScore,
      ...(body.baselineDualAxis && typeof body.baselineDualAxis === "object"
        ? { baselineDualAxis: body.baselineDualAxis as DualAxisScoreSummary }
        : {}),
      originalDocument: origDoc as EditorDocument,
      approvedDesign: approved as DesignArtifactSnapshot,
      fixes: body.fixes as DualPaneFixItem[],
    },
  };
}
