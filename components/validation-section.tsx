"use client";

import { useRef, useState } from "react";
import type { AuditResponse } from "@/lib/ai/provider";
import { compareAuditResults } from "@/lib/ai/audit-comparison";
import type { AuditComparison, AuditIssue, EditorDocument, ImprovementHistoryEntry } from "@/lib/domain";
import { renderAuditImage } from "@/lib/editor/render-audit-image";
import { ApplicationState } from "@/components/application-state";
import { ComparisonView } from "@/components/comparison-view";
import { EmptyStateIcon } from "@/components/ui/icons";
import { auditErrorMessage } from "@/lib/client/api-error-messages";

type ValidationUiState = "ready" | "analyzing" | "completed" | "failed";

type Props = {
  projectId: string;
  originalAudit: AuditResponse | null;
  screenshotFile: File | null;
  improvedEditorDocument: EditorDocument | null;
  selectedIssue: AuditIssue | null;
  currentVersionId: string | null;
  changes: string[];
  onRecordImprovement: (entry: Omit<ImprovementHistoryEntry, "id" | "timestamp">) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAuditResponse(value: unknown): value is AuditResponse {
  if (!isRecord(value) || !isRecord(value.audit) || !isRecord(value.score)) return false;
  return typeof value.audit.id === "string" &&
    typeof value.score.overall === "number" &&
    Array.isArray(value.issues) &&
    Array.isArray(value.recommendations) &&
    isRecord(value.provider) &&
    typeof value.provider.id === "string" &&
    typeof value.provider.state === "string";
}

function providerDescription(result: AuditResponse): string {
  if (result.provider?.state === "mock") return "Deterministic mock re-audit";
  if (result.provider?.state === "connected") {
    return `Real vision re-audit (${result.provider.id})`;
  }
  return `Re-audit provider: ${result.provider?.id ?? "unknown"}`;
}

export function ValidationSection({
  projectId,
  originalAudit,
  screenshotFile,
  improvedEditorDocument,
  selectedIssue,
  currentVersionId,
  changes,
  onRecordImprovement,
}: Props) {
  const [validationState, setValidationState] = useState<ValidationUiState>("ready");
  const [validationResult, setValidationResult] = useState<AuditResponse | null>(null);
  const [comparison, setComparison] = useState<AuditComparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestInFlight = useRef(false);

  async function handleRunReAudit() {
    if (requestInFlight.current) return;
    if (!originalAudit || !screenshotFile || !improvedEditorDocument) {
      setError("Complete an initial screenshot audit and open the editor before validating.");
      setValidationState("failed");
      return;
    }

    requestInFlight.current = true;
    setValidationState("analyzing");
    setError(null);
    let safeError = auditErrorMessage(500);

    try {
      const renderedImage = await renderAuditImage(screenshotFile, improvedEditorDocument);
      const formData = new FormData();
      formData.append("projectId", projectId);
      formData.append("image", renderedImage);
      const response = await fetch("/api/audits", { method: "POST", body: formData });
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        safeError = auditErrorMessage(502);
        throw new Error("Invalid audit response.");
      }

      if (!response.ok) {
        safeError = auditErrorMessage(response.status);
        throw new Error("Re-audit request failed.");
      }
      if (!isAuditResponse(body)) {
        safeError = auditErrorMessage(502);
        throw new Error("Invalid audit response.");
      }

      const comparisonData = compareAuditResults(originalAudit, body);
      onRecordImprovement({
        projectId,
        versionId: currentVersionId ?? undefined,
        validationId: body.audit.id,
        title: selectedIssue?.title ?? "Validated design re-audit",
        sourceIssueId: selectedIssue?.id,
        issueTitle: selectedIssue?.title,
        category: selectedIssue?.category,
        problem: selectedIssue?.problem,
        whyItMatters: selectedIssue?.whyItMatters,
        scoreBefore: comparisonData.originalScore,
        scoreAfter: comparisonData.improvedScore,
        scoreDelta: comparisonData.scoreDelta,
        categoryScoresBefore: comparisonData.originalCategoryScores,
        categoryScoresAfter: comparisonData.improvedCategoryScores,
        issuesBefore: comparisonData.originalIssueCount,
        issuesAfter: comparisonData.improvedIssueCount,
        resolvedIssueCount: comparisonData.resolvedIssueIds.length,
        remainingIssueCount: comparisonData.remainingIssueIds.length,
        changes,
        status: "validated",
      });

      setValidationResult(body);
      setComparison(comparisonData);
      setValidationState("completed");
    } catch {
      setError(safeError);
      setValidationState(validationResult && comparison ? "completed" : "failed");
    } finally {
      requestInFlight.current = false;
    }
  }

  if (!originalAudit || !screenshotFile || !improvedEditorDocument) {
    return (
      <section className="validation-empty-state">
        <span aria-hidden="true" style={{ display: "inline-grid", placeItems: "center" }}><EmptyStateIcon size={18} /></span>
        <h2>Complete an audit and open the editor to validate a design</h2>
        <p>Validation sends a temporary image of the current editor design through the existing audit service. It does not change the original screenshot or run automatically after applying an edit.</p>
      </section>
    );
  }

  if (validationState === "ready") {
    return (
      <section className="validation-ready-state">
        <p className="eyebrow eyebrow-green">READY TO VALIDATE</p>
        <h2>Run a fresh audit on the current editor design.</h2>
        <p>The first audit stays as the baseline. The new audit measures the current screenshot with its editor overlays, even if no changes have been made yet.</p>
        <button className="button button-primary" type="button" onClick={handleRunReAudit}>
          Run Re-audit
        </button>
      </section>
    );
  }

  if (validationState === "analyzing") {
    return (
      <ApplicationState
        tone="loading"
        title="Auditing the current design"
        description="Gocara is preparing a temporary image of the editor and sending it through the audit provider."
      />
    );
  }

  if (validationState === "failed") {
    return (
      <ApplicationState
        tone="error"
        title="Validation failed"
        description={error ?? "Unable to complete the re-audit. Try again."}
        action={<button className="button button-primary" type="button" onClick={handleRunReAudit}>Try again</button>}
      />
    );
  }

  if (validationResult && comparison) {
    return (
      <div className="validation-complete">
        {error && <p className="workflow-error" role="alert">{error}</p>}
        <div className="validation-header">
          <div>
            <p className="eyebrow eyebrow-green">VALIDATION COMPLETE</p>
            <h2>Before &amp; After Comparison</h2>
            <p>{providerDescription(validationResult)}</p>
          </div>
          <button className="button button-secondary" type="button" onClick={handleRunReAudit}>
            Run again
          </button>
        </div>
        <ComparisonView comparison={comparison} />
      </div>
    );
  }

  return null;
}
