"use client";

import { auditCategoryLabels, type AuditCategory, type AuditComparison, type AuditIssue } from "@/lib/domain";

type Props = {
  comparison: AuditComparison;
};

function IssueList({ issues, emptyMessage }: { issues: AuditIssue[]; emptyMessage: string }) {
  if (issues.length === 0) return <p className="no-issue-changes">{emptyMessage}</p>;
  return (
    <ul className="comparison-issue-list">
      {issues.map((issue) => (
        <li key={issue.id}>
          <strong>{issue.title}</strong>
          <span>{issue.severity} · {issue.category}</span>
          <p>{issue.summary}</p>
        </li>
      ))}
    </ul>
  );
}

export function ComparisonView({ comparison }: Props) {
  const scoreDeltaColor = comparison.scoreDelta > 0 ? "#236249" : comparison.scoreDelta < 0 ? "#b55349" : "#7d8983";
  const scoreDeltaSign = comparison.scoreDelta > 0 ? "+" : "";
  const originalIssues = new Map((comparison.originalIssues ?? []).map((issue) => [issue.id, issue]));
  const improvedIssues = new Map((comparison.improvedIssues ?? []).map((issue) => [issue.id, issue]));
  const matches = comparison.issueMatches ?? [];
  const resolvedIssues = comparison.resolvedIssueIds.flatMap((id) => originalIssues.get(id) ?? []);
  const newIssues = (comparison.unmatchedAfterIssueIds ?? comparison.newIssueIds)
    .flatMap((id) => improvedIssues.get(id) ?? []);
  const remainingMatches = matches.filter((match) => match.status === "remaining" || match.status === "improved");
  const uncertainMatches = matches.filter((match) => match.status === "uncertain");
  const statusText = comparison.improvementStatus === "improved"
    ? "Overall score improved"
    : comparison.improvementStatus === "decreased"
      ? "Overall score decreased"
      : comparison.improvementStatus === "mixed"
        ? "Mixed results"
        : "No measurable change";

  return (
    <section className="comparison-view" aria-labelledby="comparison-title">
      <h2 id="comparison-title" className="visually-hidden">Before and After Comparison</h2>

      <div className="comparison-overview">
        <div className="comparison-score-cards">
          <div className="score-card score-card-original">
            <span>Before</span>
            <strong>{comparison.originalScore}</strong>
            <small>Baseline UX Score</small>
          </div>
          <div className="score-card score-card-delta">
            <span>Change</span>
            <strong style={{ color: scoreDeltaColor }}>{scoreDeltaSign}{comparison.scoreDelta}</strong>
            <small>Score Delta</small>
          </div>
          <div className="score-card score-card-improved">
            <span>After</span>
            <strong>{comparison.improvedScore}</strong>
            <small>Re-audit UX Score</small>
          </div>
        </div>

        <p className={`comparison-outcome comparison-outcome-${comparison.improvementStatus ?? "unchanged"}`} role="status">
          {statusText}. A positive score delta means the audit score increased; issue matches are shown separately.
        </p>

        <div className="comparison-summary">
          <div className="summary-item">
            <span>Issues Resolved</span>
            <strong className="summary-positive">{comparison.resolvedIssueIds.length}</strong>
          </div>
          <div className="summary-item">
            <span>Issues Remaining</span>
            <strong>{comparison.remainingIssueIds.length}</strong>
          </div>
          <div className="summary-item">
            <span>New Issues</span>
            <strong>{comparison.newIssueIds.length}</strong>
          </div>
        </div>
      </div>

      <div className="comparison-categories">
        <h3>Category Breakdown</h3>
        <div className="category-comparison-list">
          {Object.entries(auditCategoryLabels).map(([category, label]) => {
            const key = category as AuditCategory;
            const originalScore = comparison.originalCategoryScores[key] ?? 0;
            const improvedScore = comparison.improvedCategoryScores[key] ?? 0;
            const delta = comparison.categoryDeltas[key] ?? 0;
            const deltaColor = delta > 0 ? "#236249" : delta < 0 ? "#b55349" : "#7d8983";
            const deltaSign = delta > 0 ? "+" : "";
            const status = delta > 0 ? "improved" : delta < 0 ? "decreased" : "unchanged";

            return (
              <div className="category-comparison-item" key={category}>
                <div className="category-comparison-header">
                  <span className="category-name">{label}</span>
                  <span className={`category-status category-status-${status}`}>{status}</span>
                </div>
                <div className="category-comparison-scores">
                  <div className="category-score-cell"><span>Before</span><strong>{originalScore}</strong></div>
                  <div className="category-score-cell category-score-delta"><span>Change</span><strong style={{ color: deltaColor }}>{deltaSign}{delta}</strong></div>
                  <div className="category-score-cell"><span>After</span><strong>{improvedScore}</strong></div>
                </div>
                <div className="category-comparison-bar">
                  <div className="category-bar-track" />
                  <div className="category-bar-fill category-bar-original" style={{ width: `${originalScore}%` }} />
                  <div className="category-bar-fill category-bar-improved" style={{ width: `${improvedScore}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="comparison-issues">
        <h3>Issue Changes</h3>
        <div className="issue-change-group">
          <h4>Resolved Issues ({resolvedIssues.length})</h4>
          <p className="issue-change-description">Only baseline issues without a corresponding issue in the new audit are counted as resolved.</p>
          <IssueList issues={resolvedIssues} emptyMessage="No issues were confidently classified as resolved." />
        </div>
        <div className="issue-change-group">
          <h4>Remaining Issues ({remainingMatches.length})</h4>
          <IssueList
            issues={remainingMatches.flatMap((match) => match.afterIssueId ? improvedIssues.get(match.afterIssueId) ?? [] : [])}
            emptyMessage="No confidently matched issues remain."
          />
          {remainingMatches.map((match) => (
            <p className="issue-change-description" key={`${match.beforeIssueId}-${match.afterIssueId}`}>
              Match confidence: {match.confidence}% — {match.reason}
            </p>
          ))}
        </div>
        {uncertainMatches.length > 0 && (
          <div className="issue-change-group">
            <h4>Uncertain Matches ({uncertainMatches.length})</h4>
            <p className="issue-change-description">These possible matches are conservatively counted as remaining, not resolved.</p>
            <IssueList
              issues={uncertainMatches.flatMap((match) => match.afterIssueId ? improvedIssues.get(match.afterIssueId) ?? [] : [])}
              emptyMessage="No uncertain matches."
            />
            {uncertainMatches.map((match) => (
              <div className="issue-change-description" key={`${match.beforeIssueId}-${match.afterIssueId}`}>
                <p>
                  Baseline: {originalIssues.get(match.beforeIssueId ?? "")?.title ?? "Unmatched baseline issue"}
                  {" → "}
                  Re-audit: {improvedIssues.get(match.afterIssueId ?? "")?.title ?? "No corresponding issue"}
                </p>
                <p>Match confidence: {match.confidence}% — {match.reason}</p>
              </div>
            ))}
          </div>
        )}
        <div className="issue-change-group">
          <h4>New Issues ({newIssues.length})</h4>
          <IssueList issues={newIssues} emptyMessage="No new issues were detected." />
        </div>
        {matches.filter((match) => match.status === "improved").map((match) => (
          <p className="issue-change-description" key={`improved-${match.beforeIssueId}`}>
            Severity decreased from {match.severityBefore} to {match.severityAfter}: {match.reason}
          </p>
        ))}
      </div>
    </section>
  );
}
