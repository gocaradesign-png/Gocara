import type { DualAxisScoreSummary } from "../domain/audit.ts";
import type { CodeGenerationResult } from "../domain/code-generation.ts";
import type {
  CommentThread,
  FinalLaunchApproval,
  LaunchBlocker,
  LaunchCategoryEvaluation,
  LaunchChecklistItem,
  LaunchCheckStatus,
  LaunchReadinessReport,
  ReviewRequest,
} from "../domain/collaboration.ts";
import type { DesignSystemSnapshot } from "../domain/design-system.ts";
import type { EditorDocument } from "../domain/editor.ts";
import { validateCanonicalApprovalForCodegen } from "../handoff/code-generator.ts";
import { buildDeveloperHandoff } from "../handoff/developer-handoff.ts";
import { computeFigmaDocumentHash } from "../figma/sync-status.ts";
import type {
  DesignArtifactSnapshot,
  DesignValidationReport,
  DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";

export interface HumanReviewAcknowledgementMap {
  [checklistItemId: string]: {
    acknowledged: boolean;
    acknowledgedByName?: string;
    acknowledgedAt?: string;
  };
}

export interface EvaluateLaunchReadinessInput {
  projectId: string;
  projectName: string;
  reportId?: string;
  currentScore: number;
  currentDualAxis?: DualAxisScoreSummary | null;
  fixes: ReadonlyArray<DualPaneFixItem>;
  updatedDesign: DesignArtifactSnapshot;
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  designSystemSnapshot?: DesignSystemSnapshot | null;
  latestReview?: ReviewRequest | null;
  threads?: ReadonlyArray<CommentThread>;
  codeGenerationResult?: CodeGenerationResult | null;
  hasGeneratedCode?: boolean;
  humanAcknowledgements?: HumanReviewAcknowledgementMap;
  finalApproval?: FinalLaunchApproval | null;
  generatedAt?: string;
}

const CATEGORY_WEIGHTS: Record<LaunchCategoryEvaluation["category"], number> = {
  "ux-quality": 14,
  "visual-quality": 10,
  accessibility: 14,
  "design-consistency": 8,
  "responsive-readiness": 8,
  "content-readiness": 6,
  "interaction-readiness": 8,
  validation: 14,
  "review-approval": 10,
  "handoff-readiness": 8,
};

function isUnresolved(fix: DualPaneFixItem): boolean {
  return fix.status !== "validated" && !fix.applied;
}

function hasPendingUnapprovedDraft(
  updatedDesign: DesignArtifactSnapshot,
  approvedDesign: DesignArtifactSnapshot | null,
): boolean {
  if (!approvedDesign) return true;
  if (updatedDesign.revision !== approvedDesign.revision) return true;
  return (
    computeFigmaDocumentHash(updatedDesign.document) !==
    computeFigmaDocumentHash(approvedDesign.document)
  );
}

function scoreCategory(weight: number, status: LaunchCheckStatus): number {
  if (status === "pass") return weight;
  if (status === "warning") return Math.round(weight * 0.6);
  if (status === "insufficient-evidence") return Math.round(weight * 0.4);
  return 0;
}

function hasTargetElementWithContrastIssue(fixes: ReadonlyArray<DualPaneFixItem>): boolean {
  return fixes.some(
    (f) =>
      isUnresolved(f) &&
      (f.category === "color-contrast" || f.category === "accessibility") &&
      (f.severity === "critical" || f.severity === "high"),
  );
}

function hasShortButtons(doc: EditorDocument): number {
  return doc.elements.filter((el) => el.type === "button" && Math.round(el.height) < 44).length;
}

/**
 * Computes an objective, evidence-backed Launch Readiness Report strictly from persisted
 * audit, design, validation, design-system, handoff, and collaboration records.
 * Never alters UX Score or Design Consistency Score.
 */
export function evaluateLaunchReadiness(
  input: EvaluateLaunchReadinessInput,
): LaunchReadinessReport {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const reportId =
    input.reportId ?? `launch-${input.projectId}-${Date.now()}`;
  const threads = input.threads ?? [];
  const acks = input.humanAcknowledgements ?? {};
  const activeDoc = (input.approvedDesign ?? input.updatedDesign).document;
  const dualAxis: DualAxisScoreSummary = input.currentDualAxis ?? {
    overall: input.currentScore,
    uiScore: input.currentScore,
    uxScore: input.currentScore,
    uiSubcategories: {
      "color-balance": input.currentScore,
      "visual-hierarchy": input.currentScore,
      typography: input.currentScore,
      "spacing-alignment": input.currentScore,
      "grouping-gestalt": input.currentScore,
    },
    uxSubcategories: {
      "accessibility-contrast": input.currentScore,
      "interaction-targets": input.currentScore,
      "cta-clarity": input.currentScore,
      "cognitive-load": input.currentScore,
      usability: input.currentScore,
    },
  };

  const isValidationCurrent = Boolean(
    input.approvedDesign &&
      input.validationReport &&
      !input.validationReport.validationFailed &&
      input.validationReport.summary.passed &&
      input.validationReport.approvedSnapshotId === input.approvedDesign.id &&
      input.validationReport.approvedRevision === input.approvedDesign.revision,
  );
  const unapprovedEditsExist = hasPendingUnapprovedDraft(
    input.updatedDesign,
    input.approvedDesign,
  );

  const unresolvedCritical = input.fixes.filter(
    (f) => isUnresolved(f) && f.severity === "critical",
  );
  const unresolvedHigh = input.fixes.filter(
    (f) => isUnresolved(f) && f.severity === "high",
  );
  const unresolvedVisual = input.fixes.filter(
    (f) =>
      isUnresolved(f) &&
      (f.axis === "UI" || f.category === "visual-hierarchy" || f.category === "alignment"),
  );

  // 1. UX Quality
  const uxStatus: LaunchCheckStatus =
    unresolvedCritical.length > 0 || input.currentScore < 60
      ? "fail"
      : unresolvedHigh.length > 0 || input.currentScore < 80
        ? "warning"
        : "pass";

  // 2. Visual Quality
  const visualStatus: LaunchCheckStatus =
    dualAxis.uiScore < 60
      ? "fail"
      : unresolvedVisual.length > 0 || dualAxis.uiScore < 80
        ? "warning"
        : "pass";

  // 3. Accessibility
  const shortButtons = hasShortButtons(activeDoc);
  const a11yBlocking = hasTargetElementWithContrastIssue(input.fixes) || shortButtons > 0;
  const a11yStatus: LaunchCheckStatus =
    a11yBlocking || dualAxis.uxSubcategories["accessibility-contrast"] < 60
      ? "fail"
      : dualAxis.uxSubcategories["accessibility-contrast"] < 80
        ? "warning"
        : "pass";

  // 4. Design Consistency (from Phase 11)
  const ds = input.designSystemSnapshot ?? null;
  const dsScore =
    ds && ds.status !== "insufficient-screens" && ds.pagesAnalyzed >= 2
      ? ds.consistency.overall
      : null;
  const dsHighIssues = ds
    ? ds.issues.filter((i) => i.severity === "high" || i.severity === "critical")
    : [];
  const consistencyStatus: LaunchCheckStatus =
    dsScore === null
      ? "insufficient-evidence"
      : dsHighIssues.length > 0 || dsScore < 60
        ? "warning"
        : dsScore < 80
          ? "warning"
          : "pass";

  // 5. Responsive Readiness (strictly from real Developer Handoff / capture evidence)
  const handoff =
    isValidationCurrent && input.approvedDesign && input.validationReport
      ? buildDeveloperHandoff({
          projectId: input.projectId,
          projectName: input.projectName,
          approvedDesign: input.approvedDesign,
          validationReport: input.validationReport,
        })
      : null;
  const responsiveEvidence = handoff?.responsive.evidenceStatus ?? "not-available";
  const responsiveStatus: LaunchCheckStatus =
    responsiveEvidence === "available"
      ? "pass"
      : responsiveEvidence === "partial"
        ? "warning"
        : "insufficient-evidence";

  // 6. Content / Copy Readiness (Human-review ack allowed ONLY for human copy check)
  const copyAck = acks["check-content-copy"];
  const hasPlaceholderCopy = activeDoc.elements.some((el) =>
    /lorem ipsum/i.test(el.text ?? ""),
  );
  const contentStatus: LaunchCheckStatus = hasPlaceholderCopy
    ? "fail"
    : copyAck?.acknowledged
      ? "pass"
      : "warning";

  // 7. Interaction / CTA Readiness
  const ctaElements = activeDoc.elements.filter((el) => el.type === "button");
  const ctaIssues = input.fixes.filter(
    (f) => isUnresolved(f) && (f.category === "cta-clarity" || f.category === "accessibility"),
  );
  const interactionStatus: LaunchCheckStatus =
    ctaElements.length === 0
      ? "insufficient-evidence"
      : shortButtons > 0 || ctaIssues.some((f) => f.severity === "critical")
        ? "fail"
        : ctaIssues.length > 0
          ? "warning"
          : "pass";

  // 8. Validation
  const validationStatusField: LaunchReadinessReport["validationStatus"] = input.validationReport?.validationFailed
    ? "failed"
    : isValidationCurrent && !unapprovedEditsExist
      ? "passed"
      : "not-validated";
  const validationCheckStatus: LaunchCheckStatus =
    validationStatusField === "passed" ? "pass" : "fail";

  // 9. Review Approval
  const reviewStatus = input.latestReview?.status ?? "draft";
  const openBlockingThreads = threads.filter(
    (t) => t.status === "open" && t.isBlocking,
  );
  const unresolvedThreads = threads.filter((t) => t.status === "open");
  const reviewCheckStatus: LaunchCheckStatus =
    reviewStatus === "changes-requested" || openBlockingThreads.length > 0
      ? "fail"
      : reviewStatus === "approved"
        ? "pass"
        : "warning";

  // 10. Handoff Readiness
  const codegenGate = validateCanonicalApprovalForCodegen({
    approvedDesign: input.approvedDesign,
    validationReport: input.validationReport,
    updatedDesign: input.updatedDesign,
  });
  const handoffGenerated = Boolean(
    input.hasGeneratedCode || input.codeGenerationResult?.allowed,
  );
  const handoffStatus: LaunchCheckStatus = !codegenGate.allowed
    ? "fail"
    : handoff && handoffGenerated
      ? "pass"
      : "warning";

  const categories: LaunchCategoryEvaluation[] = [
    {
      category: "ux-quality",
      label: "UX Quality",
      status: uxStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["ux-quality"], uxStatus),
      maxWeight: CATEGORY_WEIGHTS["ux-quality"],
      evidenceSummary: `UX score ${input.currentScore}/100 · ${unresolvedCritical.length} critical, ${unresolvedHigh.length} high unresolved issues.`,
      details: [`Overall UX/UI score: ${input.currentScore}/100`, `UX Usability: ${dualAxis.uxScore}/100`],
    },
    {
      category: "visual-quality",
      label: "Visual Quality",
      status: visualStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["visual-quality"], visualStatus),
      maxWeight: CATEGORY_WEIGHTS["visual-quality"],
      evidenceSummary: `UI Visual Craft ${dualAxis.uiScore}/100 · ${unresolvedVisual.length} visual issues remaining.`,
      details: [`UI Visual Craft: ${dualAxis.uiScore}/100`],
    },
    {
      category: "accessibility",
      label: "Accessibility",
      status: a11yStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS.accessibility, a11yStatus),
      maxWeight: CATEGORY_WEIGHTS.accessibility,
      evidenceSummary:
        a11yStatus === "pass"
          ? "WCAG contrast and >=44px target checks pass."
          : `${shortButtons} interactive button(s) < 44px; contrast/accessibility score ${dualAxis.uxSubcategories["accessibility-contrast"]}/100.`,
      details: [`Contrast & accessibility subscore: ${dualAxis.uxSubcategories["accessibility-contrast"]}/100`],
    },
    {
      category: "design-consistency",
      label: "Design Consistency",
      status: consistencyStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["design-consistency"], consistencyStatus),
      maxWeight: CATEGORY_WEIGHTS["design-consistency"],
      evidenceSummary:
        dsScore === null
          ? "Single screen analyzed — add multiple screens for cross-page consistency evidence."
          : `Design Consistency ${dsScore}/100 across ${ds?.pagesAnalyzed ?? 0} screens (${dsHighIssues.length} high-severity drift issues).`,
      details:
        dsScore === null
          ? ["Multi-page design system evidence not available for single screen."]
          : [`Cross-page consistency: ${dsScore}/100`, `High severity issues: ${dsHighIssues.length}`],
    },
    {
      category: "responsive-readiness",
      label: "Responsive Readiness",
      status: responsiveStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["responsive-readiness"], responsiveStatus),
      maxWeight: CATEGORY_WEIGHTS["responsive-readiness"],
      evidenceSummary:
        handoff?.responsive.summary ??
        "Responsive layout evidence not verified until canonical design validation completes.",
      details: handoff
        ? [
            `Evidence status: ${handoff.responsive.evidenceStatus}`,
            handoff.responsive.mobileBehavior,
          ]
        : ["No validated Developer Handoff snapshot available yet."],
    },
    {
      category: "content-readiness",
      label: "Content / Copy Readiness",
      status: contentStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["content-readiness"], contentStatus),
      maxWeight: CATEGORY_WEIGHTS["content-readiness"],
      evidenceSummary: hasPlaceholderCopy
        ? "Placeholder Lorem Ipsum copy detected in design elements."
        : copyAck?.acknowledged
          ? `Stakeholder copy review acknowledged${copyAck.acknowledgedByName ? ` by ${copyAck.acknowledgedByName}` : ""}.`
          : "No placeholder text detected; awaiting human stakeholder copy acknowledgement.",
      details: [],
    },
    {
      category: "interaction-readiness",
      label: "Interaction / CTA Readiness",
      status: interactionStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["interaction-readiness"], interactionStatus),
      maxWeight: CATEGORY_WEIGHTS["interaction-readiness"],
      evidenceSummary:
        ctaElements.length === 0
          ? "No interactive CTA buttons detected in design elements."
          : `${ctaElements.length} CTA/button control(s) inspected; ${shortButtons} below 44px height.`,
      details: [],
    },
    {
      category: "validation",
      label: "Canonical Validation",
      status: validationCheckStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS.validation, validationCheckStatus),
      maxWeight: CATEGORY_WEIGHTS.validation,
      evidenceSummary:
        validationStatusField === "passed"
          ? `Validated at revision #${input.approvedDesign?.revision ?? 0} (${input.validationReport?.validatedScore ?? input.currentScore}/100).`
          : unapprovedEditsExist
            ? "Updated design has unapproved/unvalidated edits."
            : "Current approved design must pass Step 04 validation.",
      details: [],
    },
    {
      category: "review-approval",
      label: "Team Review Approval",
      status: reviewCheckStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["review-approval"], reviewCheckStatus),
      maxWeight: CATEGORY_WEIGHTS["review-approval"],
      evidenceSummary:
        reviewStatus === "approved" && openBlockingThreads.length === 0
          ? `Approved by ${input.latestReview?.reviewerName ?? "Reviewer"} (${unresolvedThreads.length} non-blocking threads open).`
          : reviewStatus === "changes-requested"
            ? `Changes requested by ${input.latestReview?.reviewerName ?? "Reviewer"}.`
            : openBlockingThreads.length > 0
              ? `${openBlockingThreads.length} blocking review comment thread(s) remain open.`
              : `Review status: ${reviewStatus}.`,
      details: [],
    },
    {
      category: "handoff-readiness",
      label: "Developer Handoff Readiness",
      status: handoffStatus,
      scoreContribution: scoreCategory(CATEGORY_WEIGHTS["handoff-readiness"], handoffStatus),
      maxWeight: CATEGORY_WEIGHTS["handoff-readiness"],
      evidenceSummary: !codegenGate.allowed
        ? codegenGate.reason ?? "Approve and validate design before handoff."
        : handoffGenerated
          ? "Developer handoff and production code package verified."
          : "Developer handoff spec ready; generate target code bundle to complete.",
      details: [],
    },
  ];

  const readinessScore = Math.min(
    100,
    Math.max(
      0,
      categories.reduce((sum, c) => sum + c.scoreContribution, 0),
    ),
  );

  // Explicit Blockers (never hidden or auto-passed)
  const blockers: LaunchBlocker[] = [];
  for (const crit of unresolvedCritical) {
    blockers.push({
      id: `blocker-crit-${crit.id}`,
      severity: "critical",
      title: `Critical issue unresolved: ${crit.title}`,
      description: crit.whatIsWrong,
      category: crit.category === "accessibility" || crit.category === "color-contrast" ? "accessibility" : "ux-quality",
      targetStep: "improve",
    });
  }
  if (a11yBlocking && unresolvedCritical.every((c) => c.category !== "accessibility" && c.category !== "color-contrast")) {
    blockers.push({
      id: "blocker-a11y-barrier",
      severity: "high",
      title: "High-severity accessibility or touch-target issue unresolved",
      description: `WCAG contrast or >=44px button target check failed (${shortButtons} undersized button(s)).`,
      category: "accessibility",
      targetStep: "improve",
    });
  }
  if (input.validationReport?.validationFailed) {
    blockers.push({
      id: "blocker-validation-failed",
      severity: "critical",
      title: "Design validation failed",
      description: input.validationReport.failureMessage ?? "Last Step 04 validation check failed.",
      category: "validation",
      targetStep: "validate",
    });
  }
  if (!input.approvedDesign || unapprovedEditsExist) {
    blockers.push({
      id: "blocker-unapproved-changes",
      severity: "critical",
      title: input.approvedDesign
        ? "Updated design has unapproved edits"
        : "Design has not been approved yet",
      description: "Review and approve your latest edits in Step 03 before validating for launch.",
      category: "validation",
      targetStep: "review",
    });
  } else if (!isValidationCurrent) {
    blockers.push({
      id: "blocker-not-validated",
      severity: "critical",
      title: "Current approved revision is not validated",
      description: "Run Step 04 Validate Approved Design & Re-audit so approvedDesign matches validation.",
      category: "validation",
      targetStep: "validate",
    });
  }
  if (reviewStatus === "changes-requested") {
    blockers.push({
      id: "blocker-review-rejected",
      severity: "high",
      title: "Reviewer requested changes",
      description: "Address requested feedback in the Review Center and request re-review.",
      category: "review-approval",
      targetStep: "review",
    });
  }
  if (openBlockingThreads.length > 0) {
    blockers.push({
      id: "blocker-open-blocking-comments",
      severity: "high",
      title: `${openBlockingThreads.length} blocking review comment thread(s) open`,
      description: openBlockingThreads.map((t) => t.targetLabel).join(", "),
      category: "review-approval",
      targetStep: "review",
    });
  }

  // Interactive Checklist mapped from actual state (automated items cannot be manually bypassed)
  const checklist: LaunchChecklistItem[] = [
    {
      id: "check-ux-critical",
      category: "ux-quality",
      section: "UX",
      label: "Zero unresolved critical UX issues",
      status: unresolvedCritical.length === 0 ? "pass" : "fail",
      kind: "automated",
      acknowledged: unresolvedCritical.length === 0,
      evidence: `${unresolvedCritical.length} unresolved critical issue(s).`,
      targetStep: "improve",
    },
    {
      id: "check-visual-score",
      category: "visual-quality",
      section: "Visual",
      label: "UI Visual Craft >= 80/100",
      status: dualAxis.uiScore >= 80 ? "pass" : "warning",
      kind: "automated",
      acknowledged: dualAxis.uiScore >= 80,
      evidence: `UI Visual Craft is ${dualAxis.uiScore}/100.`,
      targetStep: "improve",
    },
    {
      id: "check-wcag-contrast",
      category: "accessibility",
      section: "Accessibility",
      label: "WCAG contrast & >=44px touch targets pass",
      status: a11yStatus,
      kind: "automated",
      acknowledged: a11yStatus === "pass",
      evidence:
        a11yStatus === "pass"
          ? "Automated contrast and target size checks passed."
          : `Contrast subscore ${dualAxis.uxSubcategories["accessibility-contrast"]}/100, ${shortButtons} undersized button(s).`,
      targetStep: "improve",
    },
    {
      id: "check-consistency-ds",
      category: "design-consistency",
      section: "Consistency",
      label: "Cross-page Design System consistency checked",
      status: consistencyStatus,
      kind: "automated",
      acknowledged: consistencyStatus === "pass",
      evidence:
        dsScore === null
          ? "Single-screen project — multi-page consistency not applicable yet."
          : `Consistency ${dsScore}/100 (${dsHighIssues.length} high-severity issue(s)).`,
    },
    {
      id: "check-responsive-evidence",
      category: "responsive-readiness",
      section: "Responsive",
      label: "Responsive layout evidence verified",
      status: responsiveStatus,
      kind: "automated",
      acknowledged: responsiveStatus === "pass",
      evidence: `Responsive evidence status: ${responsiveEvidence}.`,
      targetStep: "export",
    },
    {
      id: "check-content-copy",
      category: "content-readiness",
      section: "Content",
      label: "Product copy reviewed by stakeholder",
      status: contentStatus,
      kind: hasPlaceholderCopy ? "automated" : "human-review",
      acknowledged: Boolean(copyAck?.acknowledged) && !hasPlaceholderCopy,
      ...(copyAck?.acknowledgedByName ? { acknowledgedByName: copyAck.acknowledgedByName } : {}),
      ...(copyAck?.acknowledgedAt ? { acknowledgedAt: copyAck.acknowledgedAt } : {}),
      evidence: hasPlaceholderCopy
        ? "Placeholder text found — human approval blocked until removed."
        : copyAck?.acknowledged
          ? "Stakeholder confirmed final copy."
          : "Requires stakeholder confirmation.",
    },
    {
      id: "check-review-approved",
      category: "review-approval",
      section: "Review",
      label: "Team review approved without blocking threads",
      status: reviewCheckStatus,
      kind: "automated",
      acknowledged: reviewCheckStatus === "pass",
      evidence: `Review status: ${reviewStatus}; open blocking threads: ${openBlockingThreads.length}.`,
      targetStep: "review",
    },
    {
      id: "check-canonical-validated",
      category: "validation",
      section: "Validation",
      label: "Approved design passed canonical Step 04 validation & re-audit",
      status: validationCheckStatus,
      kind: "automated",
      acknowledged: validationCheckStatus === "pass",
      evidence:
        validationStatusField === "passed"
          ? `Approved revision #${input.approvedDesign?.revision} matches validation report.`
          : "Canonical validation incomplete or outdated.",
      targetStep: "validate",
    },
    {
      id: "check-handoff-ready",
      category: "handoff-readiness",
      section: "Handoff",
      label: "Developer Handoff & Code Export available",
      status: handoffStatus,
      kind: "automated",
      acknowledged: handoffStatus === "pass",
      evidence: handoffGenerated
        ? "Developer handoff and generated code bundle ready."
        : codegenGate.allowed
          ? "Developer handoff specification ready."
          : "Blocked until design validation passes.",
      targetStep: "export",
    },
  ];

  const objectiveInvariantsPass =
    unresolvedCritical.length === 0 &&
    !a11yBlocking &&
    !hasPlaceholderCopy &&
    validationStatusField === "passed" &&
    Boolean(input.approvedDesign) &&
    !unapprovedEditsExist;

  const canApproveLaunch =
    objectiveInvariantsPass &&
    blockers.length === 0 &&
    reviewStatus === "approved";

  // Owner may override ONLY human-review gap (e.g. review pending or copy review not yet signed), NEVER objective validation/security/critical/a11y invariants!
  const canApproveWithOwnerOverride =
    !canApproveLaunch &&
    objectiveInvariantsPass &&
    reviewStatus !== "changes-requested" &&
    openBlockingThreads.length === 0;

  const warnings = categories
    .filter((c) => c.status === "warning")
    .map((c) => `${c.label}: ${c.evidenceSummary}`);
  const passedChecks = categories
    .filter((c) => c.status === "pass")
    .map((c) => `${c.label}: ${c.evidenceSummary}`);
  const insufficientEvidence = categories
    .filter((c) => c.status === "insufficient-evidence")
    .map((c) => `${c.label}: ${c.evidenceSummary}`);

  return {
    id: reportId,
    projectId: input.projectId,
    projectName: input.projectName,
    readinessScore,
    uxScore: input.currentScore,
    uiScore: dualAxis.uiScore,
    uxUsabilityScore: dualAxis.uxScore,
    designConsistencyScore: dsScore,
    validationStatus: validationStatusField,
    reviewStatus,
    approvedRevision: input.approvedDesign?.revision ?? null,
    approvedSnapshotId: input.approvedDesign?.id ?? null,
    categories,
    checklist,
    blockers,
    warnings,
    passedChecks,
    insufficientEvidence,
    canApproveLaunch,
    canApproveWithOwnerOverride,
    finalApproval: input.finalApproval ?? null,
    generatedAt,
  };
}
