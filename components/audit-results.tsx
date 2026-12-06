"use client";

import { auditCategoryLabels, type AuditIssue, type Recommendation } from "@/lib/domain";
import type { AuditResponse } from "@/lib/ai/provider";
import { useState } from "react";

type Props = { result: AuditResponse; onRunAgain: () => void; onIssueSelect?: (issue: AuditIssue) => void; isRunning?: boolean; canRunAgain?: boolean };

const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };

function getScoreInterpretation(score: number | undefined): string {
  if (score === undefined) return "Score unavailable";
  if (score >= 85) return "Excellent — refined polish needed";
  if (score >= 75) return "Strong — clear opportunities to refine";
  if (score >= 60) return "Functional — meaningful improvements available";
  return "Needs attention — foundational issues present";
}

function getScoreColor(score: number | undefined): string {
  if (score === undefined) return "#7d8983";
  if (score >= 85) return "#236249";
  if (score >= 75) return "#2d7455";
  if (score >= 60) return "#8b7355";
  return "#b55349";
}

export function AuditResults({ result, onRunAgain, onIssueSelect, isRunning = false, canRunAgain = true }: Props) {
  const issues = [...result.issues].sort((first, second) => severityOrder[first.severity] - severityOrder[second.severity]);
  const recommendations = new Map(result.recommendations.map((recommendation) => [recommendation.issueId, recommendation]));
  const providerLabel = result.provider?.capabilities.kind === "vision"
    ? `Vision AI · ${result.provider.id}`
    : "Deterministic Evidence Engine";
  const dualAxis = result.score.dualAxis;
  const scoreInterpretation = getScoreInterpretation(result.score.overall);
  const scoreColor = getScoreColor(result.score.overall);

  const criticalCount = issues.filter((i) => i.severity === "critical").length;
  const highCount = issues.filter((i) => i.severity === "high").length;

  return (
    <section className="audit-results" aria-labelledby="audit-results-title">
      <header className="audit-results-header">
        <div className="audit-results-header-content">
          <div className="audit-results-meta">
            <p className="eyebrow eyebrow-green">UX AUDIT COMPLETE</p>
            <div className="audit-score-badge" style={{ backgroundColor: scoreColor }}>
              <span className="audit-score-value">{result.score.overall ?? "—"}</span>
              <span className="audit-score-label">/100</span>
            </div>
          </div>
          <h2 id="audit-results-title">{scoreInterpretation}</h2>
          <p className="audit-results-summary">
            {result.issues.length} issue{result.issues.length !== 1 ? "s" : ""} detected · {criticalCount} critical · {highCount} high priority
          </p>
          <div className="audit-results-provider">
            <span className="provider-badge">{providerLabel}</span>
          </div>
        </div>
        <button className="button button-secondary" type="button" onClick={onRunAgain} disabled={isRunning || !canRunAgain} title={canRunAgain ? undefined : "Capture the saved website before running another audit."}>
          {isRunning ? "Running audit…" : "Run again"}
        </button>
      </header>

      <div className="audit-score-grid">
        <div className="overall-score">
          <span>Overall Score</span>
          <strong style={{ color: scoreColor }}>{result.score.overall ?? "—"}</strong>
          <p>{scoreInterpretation}</p>
          {dualAxis && (
            <div style={{ display: "flex", gap: "12px", marginTop: "8px", fontSize: "13px", fontWeight: 600, color: "#111622" }}>
              <span>UI Craft: {dualAxis.uiScore}/100</span>
              <span>UX Usability: {dualAxis.uxScore}/100</span>
            </div>
          )}
        </div>
        <div className="category-scores">
          {Object.entries(result.score.categories).map(([category, score]) => (
            <div className="category-score" key={category}>
              <span>{auditCategoryLabels[category as keyof typeof auditCategoryLabels]}</span>
              <div className="category-score-bar">
                <div className="category-score-track" />
                <div className="category-score-fill" style={{ width: `${score ?? 0}%`, backgroundColor: getScoreColor(score) }} />
                <strong style={{ color: getScoreColor(score) }}>{score ?? "—"}</strong>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="issues-heading">
        <div>
          <p className="eyebrow">DETECTED ISSUES</p>
          <h2>What needs attention</h2>
        </div>
      </div>

      {issues.length === 0 ? (
        <div className="audit-empty-issues" role="status">
          <h3>No issues found</h3>
          <p>The selected provider returned no findings for this screenshot. Review the score and category details, or run the audit again.</p>
        </div>
      ) : <div className="issue-list">
        {issues.map((issue) => (
          <IssueCard issue={issue} recommendation={recommendations.get(issue.id)} key={issue.id} onStartFix={onIssueSelect} />
        ))}
      </div>}
    </section>
  );
}

function IssueCard({ issue, recommendation, onStartFix }: { issue: AuditIssue; recommendation?: Recommendation; onStartFix?: (issue: AuditIssue) => void }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const evidence = issue.evidence;
  const priority = recommendation?.priority ?? issue.severity;

  return (
    <article className="audit-issue">
      <header className="audit-issue-header">
        <div className="audit-issue-meta">
          {issue.axis && <span className="issue-category">[{issue.axis}]</span>}
          <span className={`severity severity-${issue.severity}`}>{issue.severity}</span>
          <span className="issue-category">{issue.principle ?? auditCategoryLabels[issue.category]}</span>
        </div>
        <span className="issue-priority">Priority: {priority}</span>
      </header>
      <h3 className="audit-issue-title">{issue.title}</h3>
      <button
        className="issue-expand-button"
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        aria-controls={`issue-details-${issue.id}`}
      >
        {isExpanded ? "Hide details" : "Show details"}
      </button>
      {isExpanded && (
        <div id={`issue-details-${issue.id}`} className="issue-details">
          {evidence && (
            <div className="issue-evidence">
              <strong>Evidence</strong>
              <dl>
                {evidence.observedCondition && (
                  <>
                    <dt>Observed</dt>
                    <dd>{evidence.observedCondition}</dd>
                  </>
                )}
                {evidence.uiElement && (
                  <>
                    <dt>Element</dt>
                    <dd>{evidence.uiElement}</dd>
                  </>
                )}
                {evidence.affectedRegion && (
                  <>
                    <dt>Region</dt>
                    <dd>{evidence.affectedRegion}</dd>
                  </>
                )}
                {evidence.description && (
                  <>
                    <dt>Details</dt>
                    <dd>{evidence.description}</dd>
                  </>
                )}
              </dl>
            </div>
          )}
          <div className="issue-problem">
            <strong>Problem</strong>
            <p>{issue.problem}</p>
          </div>
          <div className="issue-why-it-matters">
            <strong>Why it matters</strong>
            <p>{issue.whyItMatters}</p>
          </div>
          <div className="issue-how-to-fix">
            <strong>How to Fix</strong>
            <p className="recommendation-text">{recommendation?.suggestedAction ?? "No recommendation is available yet."}</p>
          </div>
          {onStartFix && (
            <div className="issue-actions">
              <button className="button button-primary" type="button" onClick={() => onStartFix(issue)}>
                Start Fix
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
