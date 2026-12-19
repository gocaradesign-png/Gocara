"use client";

import { useState } from "react";
import type { ProjectVersion, EditorDocument } from "@/lib/domain";
import { EmptyStateIcon } from "@/components/ui/icons";

type Props = {
  versions: ProjectVersion[];
  currentVersionId: string | null;
  onSaveVersion: (name: string) => void;
  onRestoreVersion: (versionId: string) => void;
  currentEditorDocument: EditorDocument | null;
};

export function VersionHistory({ versions, currentVersionId, onSaveVersion, onRestoreVersion, currentEditorDocument }: Props) {
  const [isSaving, setIsSaving] = useState(false);
  const [versionName, setVersionName] = useState("");
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);

  const sortedVersions = [...versions].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const selectedVersion = selectedVersionId ? versions.find((v) => v.id === selectedVersionId) : null;

  function handleSaveVersion() {
    if (!versionName.trim()) return;
    onSaveVersion(versionName.trim());
    setVersionName("");
    setIsSaving(false);
  }

  function handleRestoreClick(versionId: string) {
    setSelectedVersionId(versionId);
    setShowRestoreConfirm(true);
  }

  function handleConfirmRestore() {
    if (selectedVersionId) {
      onRestoreVersion(selectedVersionId);
      setShowRestoreConfirm(false);
      setSelectedVersionId(null);
    }
  }

  function handleCancelRestore() {
    setShowRestoreConfirm(false);
    setSelectedVersionId(null);
  }

  return (
    <section className="version-history" aria-labelledby="version-history-title">
      <div className="version-history-header">
        <div>
          <p className="eyebrow">VERSION HISTORY</p>
          <h2 id="version-history-title">Design Snapshots</h2>
        </div>
        {!isSaving ? (
          <button
            className="button button-primary"
            type="button"
            onClick={() => setIsSaving(true)}
            disabled={!currentEditorDocument}
          >
            Save Version
          </button>
        ) : (
          <div className="save-version-form">
            <input
              type="text"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              placeholder="Version name (e.g., Homepage CTA fix)"
              aria-label="Version name"
              maxLength={50}
            />
            <button
              className="button button-primary"
              type="button"
              onClick={handleSaveVersion}
              disabled={!versionName.trim()}
            >
              Save
            </button>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => {
                setIsSaving(false);
                setVersionName("");
              }}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
      {!currentEditorDocument && (
        <p className="version-history-empty-hint" role="status">
          Open the editor and apply an improvement before saving a local version snapshot.
        </p>
      )}

      {sortedVersions.length === 0 ? (
        <div className="version-history-empty">
          <span aria-hidden="true" style={{ display: "inline-grid", placeItems: "center" }}><EmptyStateIcon size={18} /></span>
          <h3>No versions saved yet</h3>
          <p>Saved snapshots stay in this browser session. Open the editor to create the first version.</p>
        </div>
      ) : (
        <div className="version-history-list">
          {sortedVersions.map((version) => (
            <VersionCard
              key={version.id}
              version={version}
              isCurrent={version.id === currentVersionId}
              isSelected={version.id === selectedVersionId}
              onSelect={() => setSelectedVersionId(version.id)}
              onRestore={() => handleRestoreClick(version.id)}
            />
          ))}
        </div>
      )}

      {selectedVersion && (
        <div className="version-details-panel">
          <div className="version-details-header">
            <h3>{selectedVersion.label}</h3>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setSelectedVersionId(null)}
            >
              Close
            </button>
          </div>
          <div className="version-details-content">
            <div className="version-detail-row">
              <span>Created</span>
              <strong>{new Date(selectedVersion.createdAt).toLocaleString()}</strong>
            </div>
            <div className="version-detail-row">
              <span>UX Score</span>
              <strong>
                {selectedVersion.score !== undefined && selectedVersion.score !== null ? `${selectedVersion.score}/100` : "—"}
                {selectedVersion.scoreDelta !== undefined && selectedVersion.scoreDelta !== null && (
                  <span className={`score-delta-badge ${selectedVersion.scoreDelta > 0 ? "score-delta-positive" : selectedVersion.scoreDelta < 0 ? "score-delta-negative" : "score-delta-neutral"}`}>
                    {selectedVersion.scoreDelta > 0 ? `+${selectedVersion.scoreDelta}` : String(selectedVersion.scoreDelta)}
                  </span>
                )}
              </strong>
            </div>
            <div className="version-detail-row">
              <span>Issue Count</span>
              <strong>{selectedVersion.issueCount ?? "—"}</strong>
            </div>
            <div className="version-detail-row">
              <span>Source</span>
              <strong>{selectedVersion.source}</strong>
            </div>
            {selectedVersion.notes && (
              <div className="version-detail-row version-detail-notes">
                <span>Notes</span>
                <p>{selectedVersion.notes}</p>
              </div>
            )}
            {selectedVersion.changes && selectedVersion.changes.length > 0 && (
              <div className="version-detail-row">
                <span>Changes</span>
                <ul className="version-changes-list">
                  {selectedVersion.changes.map((change: string, index: number) => (
                    <li key={index}>{change}</li>
                  ))}
                </ul>
              </div>
            )}
            {selectedVersion.validationId && (
              <div className="version-detail-row">
                <span>Validation</span>
                <strong>Completed</strong>
              </div>
            )}
          </div>
          <div className="version-details-actions">
            {!selectedVersion.isCurrentVersion && (
              <button
                className="button button-primary"
                type="button"
                onClick={() => handleRestoreClick(selectedVersion.id)}
              >
                Restore Version
              </button>
            )}
          </div>
        </div>
      )}

      {showRestoreConfirm && selectedVersion && (
        <div className="dialog-backdrop" onClick={handleCancelRestore}>
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="restore-confirm-title" aria-describedby="restore-confirm-description" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") handleCancelRestore(); }}>
            <h3 id="restore-confirm-title">Restore Version?</h3>
            <p id="restore-confirm-description">
              This will replace your current editor state with the saved version &ldquo;{selectedVersion.label}&rdquo;. Any unsaved changes will be lost.
            </p>
            <div className="dialog-actions">
              <button className="button button-secondary" type="button" onClick={handleCancelRestore}>
                Cancel
              </button>
              <button className="button button-primary" type="button" onClick={handleConfirmRestore}>
                Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function VersionCard({ version, isCurrent, isSelected, onSelect, onRestore }: { version: ProjectVersion; isCurrent: boolean; isSelected: boolean; onSelect: () => void; onRestore: () => void }) {
  return (
    <article
      className={`version-card ${isCurrent ? "version-card-current" : ""} ${isSelected ? "version-card-selected" : ""}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      aria-current={isCurrent}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="version-card-header">
        <div>
          <h4>{version.label}</h4>
          <time dateTime={version.createdAt}>
            {new Date(version.createdAt).toLocaleDateString()} at {new Date(version.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </time>
        </div>
        {isCurrent && <span className="current-badge">Current</span>}
      </div>
      <div className="version-card-stats">
        <div className="version-stat">
          <span>Score</span>
          <strong>
            {version.score !== undefined && version.score !== null ? `${version.score}/100` : "—"}
            {version.scoreDelta !== undefined && version.scoreDelta !== null && (
              <span className={`score-delta-badge ${version.scoreDelta > 0 ? "score-delta-positive" : version.scoreDelta < 0 ? "score-delta-negative" : "score-delta-neutral"}`}>
                {version.scoreDelta > 0 ? `+${version.scoreDelta}` : String(version.scoreDelta)}
              </span>
            )}
          </strong>
        </div>
        <div className="version-stat">
          <span>Issues</span>
          <strong>{version.issueCount ?? "—"}</strong>
        </div>
      </div>
      {!isCurrent && (
        <button
          className="button button-secondary version-restore-button"
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRestore();
          }}
        >
          Restore
        </button>
      )}
    </article>
  );
}
