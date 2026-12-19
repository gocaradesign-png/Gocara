"use client";

import { useState } from "react";
import { auditCategoryLabels, type AuditCategory, type ImprovementHistoryEntry, type ProjectVersion } from "@/lib/domain";

import { EmptyStateIcon } from "@/components/ui/icons";

type Props = {
  improvementHistory: ImprovementHistoryEntry[];
  versions: ProjectVersion[];
  originalAuditScore: number | null;
  originalIssueCount: number | null;
};

export function ProgressSection({
  improvementHistory,
  versions,
  originalAuditScore,
  originalIssueCount,
}: Props) {
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const completedEntries = improvementHistory
    .filter((entry) => entry.status === "validated")
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  const newestFirstEntries = [...completedEntries].reverse();

  const selectedEntry = selectedEntryId
    ? completedEntries.find((entry) => entry.id === selectedEntryId)
    : null;

  const latestEntry = completedEntries[completedEntries.length - 1];
  const currentScore = latestEntry?.scoreAfter ?? originalAuditScore;
  const currentIssueCount = latestEntry?.issuesAfter ?? originalIssueCount;
  const totalImprovement = originalAuditScore !== null && currentScore !== null
    ? currentScore - originalAuditScore
    : 0;
  const latestResolvedCount = latestEntry?.resolvedIssueCount;
  const categoriesWithProgress = (Object.keys(auditCategoryLabels) as AuditCategory[]).filter((category) =>
    completedEntries.some((entry) =>
      entry.categoryScoresBefore?.[category] !== undefined && entry.categoryScoresAfter?.[category] !== undefined,
    ),
  );

  if (originalAuditScore === null) {
    return (
      <section className="progress-empty-state" aria-labelledby="progress-empty-title">
        <span aria-hidden="true" style={{ display: "inline-grid", placeItems: "center" }}><EmptyStateIcon size={18} /></span>
        <h2 id="progress-empty-title">Progress tracking is not available yet</h2>
        <p>Complete an audit and validate an improvement to start tracking your progress.</p>
      </section>
    );
  }

  return (
    <section className="progress-section" aria-labelledby="progress-title">
      <div className="progress-header">
        <div>
          <p className="eyebrow">PROGRESS TRACKING</p>
          <h2 id="progress-title">Improvement Journey</h2>
        </div>
      </div>

      <div className="progress-overview">
        <div className="progress-card progress-card-score">
          <span>Original and current UX score</span>
          <div className="score-progress">
            <strong aria-label={`Original UX score: ${originalAuditScore}`}>{originalAuditScore}</strong>
            <span>→</span>
            <strong className="score-current" aria-label={`Current UX score: ${currentScore ?? "not available"}`}>
              {currentScore ?? "—"}
            </strong>
          </div>
          <small className={totalImprovement > 0 ? "progress-positive" : totalImprovement < 0 ? "progress-negative" : "progress-neutral"}>
            {totalImprovement > 0 ? "+" : ""}{totalImprovement} points
          </small>
        </div>

        <div className="progress-card progress-card-issues">
          <span>Original and current issues</span>
          <div className="issue-progress">
            <strong aria-label={`Original issue count: ${originalIssueCount ?? "not available"}`}>
              {originalIssueCount ?? "—"}
            </strong>
            <span>→</span>
            <strong className="issue-current" aria-label={`Current issue count: ${currentIssueCount ?? "not available"}`}>
              {currentIssueCount ?? "—"}
            </strong>
          </div>
          <small className="progress-positive">
            {latestResolvedCount ?? "—"} resolved in latest validation
          </small>
        </div>

        <div className="progress-card progress-card-count">
          <span>Completed improvements</span>
          <strong>{completedEntries.length}</strong>
          <small>completed</small>
        </div>
      </div>

      {completedEntries.length > 0 ? (
        <>
          <section className="score-progression" aria-labelledby="score-progression-title">
            <h3 id="score-progression-title">Score Progression</h3>
            <div className="score-timeline" aria-label="UX score from oldest to newest">
              <div className="score-timeline-item score-timeline-original">
                <span className="score-label">Original</span>
                <strong className="score-value">{originalAuditScore}</strong>
              </div>
              {completedEntries.map((entry, index) => (
                <div
                  key={entry.id}
                  className="score-timeline-item"
                  onClick={() => setSelectedEntryId(entry.id)}
                  role="button"
                  tabIndex={0}
                  aria-label={`View improvement ${index + 1}: ${entry.title}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedEntryId(entry.id);
                    }
                  }}
                >
                  <span className="score-label">{entry.title || `Improvement ${index + 1}`}</span>
                  <strong className="score-value">{entry.scoreAfter}</strong>
                  <small className={entry.scoreDelta > 0 ? "delta-positive" : entry.scoreDelta < 0 ? "delta-negative" : "delta-neutral"}>
                    {entry.scoreDelta > 0 ? "+" : ""}{entry.scoreDelta}
                  </small>
                </div>
              ))}
            </div>
          </section>

          {categoriesWithProgress.length > 0 && (
            <section className="category-progress" aria-labelledby="category-progress-title">
              <h3 id="category-progress-title">Category Progress</h3>
              <div className="category-progress-list">
                {categoriesWithProgress.map((category) => (
                  <div className="category-progress-item" key={category}>
                    <h4>{auditCategoryLabels[category]}</h4>
                    <ol>
                      {completedEntries.map((entry, index) => {
                        const before = entry.categoryScoresBefore?.[category];
                        const after = entry.categoryScoresAfter?.[category];
                        if (before === undefined || after === undefined) return null;
                        const delta = after - before;
                        return (
                          <li key={entry.id}>
                            <span>{entry.title || `Improvement ${index + 1}`}</span>
                            <strong>{before} → {after}</strong>
                            <small className={delta > 0 ? "delta-positive" : delta < 0 ? "delta-negative" : "delta-neutral"}>
                              {delta > 0 ? "+" : ""}{delta}
                            </small>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="improvement-timeline" aria-labelledby="improvement-timeline-title">
            <h3 id="improvement-timeline-title">Improvement Timeline</h3>
            <div className="timeline-list">
              {newestFirstEntries.map((entry) => (
                <TimelineEntry
                  key={entry.id}
                  entry={entry}
                  isSelected={selectedEntryId === entry.id}
                  onSelect={() => setSelectedEntryId(entry.id)}
                  version={entry.versionId ? versions.find((v) => v.id === entry.versionId) : undefined}
                />
              ))}
            </div>
          </section>
        </>
      ) : (
        <p className="progress-no-improvements" role="status">
          No completed improvements yet. Validate an applied improvement to start your score progression and history.
        </p>
      )}

      {selectedEntry && (
        <ImprovementDetail
          entry={selectedEntry}
          version={selectedEntry.versionId ? versions.find((v) => v.id === selectedEntry.versionId) : undefined}
          onClose={() => setSelectedEntryId(null)}
        />
      )}
    </section>
  );
}

function TimelineEntry({
  entry,
  isSelected,
  onSelect,
  version,
}: {
  entry: ImprovementHistoryEntry;
  isSelected: boolean;
  onSelect: () => void;
  version?: ProjectVersion;
}) {
  const categoryLabel = entry.category ? auditCategoryLabels[entry.category] : undefined;
  const date = new Date(entry.timestamp).toLocaleDateString();

  return (
    <article
      className={`timeline-entry ${isSelected ? "timeline-entry-selected" : ""}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="timeline-entry-header">
        <div>
          <h4>{entry.title}</h4>
          <div className="timeline-entry-meta">
            {entry.issueTitle && <span className="timeline-issue">{entry.issueTitle}</span>}
            {categoryLabel && <span className="timeline-category">{categoryLabel}</span>}
            <time dateTime={entry.timestamp}>{date}</time>
          </div>
        </div>
        <div className="timeline-entry-score">
          <span className="score-before">{entry.scoreBefore}</span>
          <span>→</span>
          <span className="score-after">{entry.scoreAfter}</span>
        </div>
      </div>
      <div className="timeline-entry-footer">
        <small className={entry.scoreDelta > 0 ? "delta-positive" : entry.scoreDelta < 0 ? "delta-negative" : "delta-neutral"}>
          {entry.scoreDelta > 0 ? "+" : ""}{entry.scoreDelta} points
        </small>
        <small>{entry.resolvedIssueCount} resolved</small>
        {version && <small className="version-link">Version: {version.label}</small>}
      </div>
    </article>
  );
}

function ImprovementDetail({
  entry,
  version,
  onClose,
}: {
  entry: ImprovementHistoryEntry;
  version?: ProjectVersion;
  onClose: () => void;
}) {
  const categoryLabel = entry.category ? auditCategoryLabels[entry.category] : undefined;
  const date = new Date(entry.timestamp).toLocaleString();

  return (
    <div className="improvement-detail-panel">
      <div className="improvement-detail-header">
        <div>
          <p className="eyebrow">IMPROVEMENT DETAIL</p>
          <h3>{entry.title}</h3>
        </div>
        <button className="button button-secondary" type="button" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="improvement-detail-content">
        <div className="detail-section">
          <span>Timestamp</span>
          <strong>{date}</strong>
        </div>

        {entry.issueTitle && (
          <div className="detail-section">
            <span>Original Issue</span>
            <strong>{entry.issueTitle}</strong>
          </div>
        )}

        {categoryLabel && (
          <div className="detail-section">
            <span>Category</span>
            <strong>{categoryLabel}</strong>
          </div>
        )}

        {entry.problem && (
          <div className="detail-section detail-section-problem">
            <span>Problem</span>
            <p>{entry.problem}</p>
          </div>
        )}

        {entry.whyItMatters && (
          <div className="detail-section detail-section-why">
            <span>Why it matters</span>
            <p>{entry.whyItMatters}</p>
          </div>
        )}

        <div className="detail-section detail-section-scores">
          <div className="score-comparison">
            <span>Score Before</span>
            <strong>{entry.scoreBefore}</strong>
          </div>
          <div className="score-comparison">
            <span>Score After</span>
            <strong>{entry.scoreAfter}</strong>
          </div>
          <div className="score-comparison score-comparison-delta">
            <span>Change</span>
            <strong className={entry.scoreDelta > 0 ? "delta-positive" : entry.scoreDelta < 0 ? "delta-negative" : "delta-neutral"}>
              {entry.scoreDelta > 0 ? "+" : ""}{entry.scoreDelta}
            </strong>
          </div>
        </div>

        <div className="detail-section detail-section-issues">
          <div className="issue-comparison">
            <span>Issues Resolved</span>
            <strong className="delta-positive">{entry.resolvedIssueCount}</strong>
          </div>
          <div className="issue-comparison">
            <span>Issues Remaining</span>
            <strong>{entry.remainingIssueCount}</strong>
          </div>
        </div>

        {entry.changes && entry.changes.length > 0 && (
          <div className="detail-section">
            <span>Changes Made</span>
            <ul className="changes-list">
              {entry.changes.map((change, index) => (
                <li key={index}>{change}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="detail-section">
          <span>Validation Status</span>
          <strong className={`status-${entry.status}`}>
            {entry.status === "validated" ? "Validated" : entry.status === "failed" ? "Failed" : "Pending"}
          </strong>
        </div>

        {version ? (
          <div className="detail-section">
            <span>Related Version</span>
            <strong>{version.label}</strong>
            <small>Saved on {new Date(version.createdAt).toLocaleDateString()}</small>
          </div>
        ) : (
          <div className="detail-section">
            <span>Related Version</span>
            <strong className="status-pending">Version not saved</strong>
          </div>
        )}
      </div>
    </div>
  );
}
