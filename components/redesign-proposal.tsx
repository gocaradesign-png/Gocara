"use client";

import type { AuditIssue, EditorDocument, EditorElementMatch, RedesignProposal } from "@/lib/domain";
import type { RedesignProviderMetadata } from "@/lib/ai/redesign-provider";

type Props = {
  proposal: RedesignProposal;
  variations: RedesignProposal[];
  currentDocument: EditorDocument;
  provider: RedesignProviderMetadata;
  issue: AuditIssue;
  error?: string | null;
  onSelectVariation: (variationId: string) => void;
  onApprove: () => void;
  onReject: () => void;
};

const propertyLabels: Record<string, string> = {
  text: "Text",
  x: "X position",
  y: "Y position",
  width: "Width",
  height: "Height",
  fontSize: "Font size",
  fontWeight: "Font weight",
  color: "Text color",
  backgroundColor: "Background color",
  borderRadius: "Border radius",
  padding: "Padding",
  margin: "Margin",
  alignment: "Alignment",
};

const confidenceLabels = { high: "High", medium: "Medium", low: "Low" } as const;

export function RedesignProposalReview({
  proposal,
  variations,
  currentDocument,
  provider,
  issue,
  error,
  onSelectVariation,
  onApprove,
  onReject,
}: Props) {
  const providerLabel = provider.capabilities.kind === "vision"
    ? "Real OpenAI Vision AI Proposal"
    : "Development Mock";
  const elements = new Map(currentDocument.elements.map((element) => [element.id, element]));
  const selectedMapping = proposal.elementMatches?.[0];
  const hasConfidentMapping = proposal.changes.length === 0 ||
    proposal.changes.every((change) => proposal.elementMatches?.some(
      (match) => match.elementId === change.elementId && match.confidence !== "low",
    ));
  const changeStates = proposal.changes.map((change) => getChangeReviewState(
    change,
    elements.get(change.elementId),
    proposal.elementMatches?.find((match) => match.elementId === change.elementId),
  ));
  const changesAreSafe = changeStates.every((state) => state === "Safe to apply");
  const hasConflict = changeStates.includes("Conflicted");
  const hasUnavailableTarget = changeStates.some((state) =>
    state === "Missing element" || state === "Unsupported",
  );

  return (
    <section className="redesign-proposal" aria-labelledby="redesign-proposal-title">
      <header className="redesign-proposal-header">
        <div>
          <p className="eyebrow">PROPOSAL REVIEW</p>
          <h3 id="redesign-proposal-title">Redesign Proposal Variations</h3>
        </div>
        <span className="redesign-provider-badge">{providerLabel}</span>
      </header>

      <div className="redesign-proposal-section">
        <h4>Issue addressed</h4>
        <p><strong>{issue.title}</strong> · {issue.category} · {issue.severity}</p>
        <p>{issue.summary}</p>
        <p>{issue.whyItMatters}</p>
        {issue.evidence?.description && <p>Evidence: {issue.evidence.description}</p>}
      </div>

      {variations.length > 1 && (
        <fieldset className="redesign-variation-picker">
          <legend>Choose one variation to review</legend>
          {variations.map((variation) => (
            <label className="redesign-variation-option" key={variation.variationId ?? variation.id}>
              <input
                type="radio"
                name="redesign-variation"
                value={variation.variationId}
                checked={variation.variationId === proposal.variationId}
                onChange={() => variation.variationId && onSelectVariation(variation.variationId)}
              />
              <span>
                <strong>{variation.variationStyle ?? "balanced"}</strong>
                <small>{variation.title}</small>
                <small>{variation.changes.length} proposed change{variation.changes.length === 1 ? "" : "s"}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      <p className="redesign-proposal-title">{proposal.title}</p>
      <p>{proposal.summary}</p>
      {error && <p className="redesign-error" role="alert">{error}</p>}
      {provider.fallbackReason && <p className="redesign-provider-note">{provider.fallbackReason}</p>}

      <div className="redesign-proposal-section">
        <h4>Why</h4>
        <p>{proposal.rationale}</p>
      </div>
      <div className="redesign-proposal-section">
        <h4>Expected benefit</h4>
        <p>{proposal.expectedBenefit}</p>
        {proposal.confidence !== undefined && (
          <p>Proposal confidence: {Math.round(proposal.confidence * 100)}%</p>
        )}
      </div>

      <div className="redesign-proposal-section">
        <h4>Editor element match</h4>
        {selectedMapping ? (
          <>
            <p>
              <strong>{selectedMapping.elementLabel}</strong> · {selectedMapping.elementType} · {confidenceLabels[selectedMapping.confidence]} confidence
              {" "}({Math.round(selectedMapping.relevance * 100)}%)
            </p>
            <p>Why this element: {selectedMapping.reason}</p>
            <p>Evidence relationship: {selectedMapping.evidenceRelationship}</p>
          </>
        ) : (
          <p>No editor element could be mapped to this issue.</p>
        )}
      </div>

      <div className="redesign-proposal-section">
        <h4>What will change</h4>
        {proposal.changes.length > 0 ? (
          <ul>
            {proposal.changes.map((change, index) => {
              const element = elements.get(change.elementId);
              const mapping = proposal.elementMatches?.find((candidate) => candidate.elementId === change.elementId);
              const property = change.changedProperties[0];
              const currentValue = property ? element?.[property] : undefined;
              const proposedValue = property ? change.after?.[property] : undefined;
              return (
                <li key={change.id}>
                  <strong>{element?.text?.trim() || element?.id || change.elementId}</strong>
                  <p className={changeStates[index] === "Safe to apply" ? "redesign-change-safe" : "redesign-conflict-notice"} role="status">
                    {changeStates[index]}
                  </p>
                  <ul>
                    <li>Property: {propertyLabels[String(property)] ?? String(property)}</li>
                    <li>Current: {String(currentValue ?? "unset")}</li>
                    <li>Proposed: {String(proposedValue ?? "unset")}</li>
                  </ul>
                  <p>Reason: {change.reason}</p>
                  {mapping && <p>Match confidence: {confidenceLabels[mapping.confidence]} · {mapping.reason}</p>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p>This variation contains no applicable editor changes. Review it or reject it without applying changes.</p>
        )}
      </div>

      <div className="redesign-proposal-section">
        <h4>Limitations</h4>
        <ul>{proposal.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul>
      </div>

      {!hasConfidentMapping && (
        <p className="redesign-conflict-notice" role="status">
          Mapping confidence is low. Review the affected elements carefully; this variation cannot be approved for automatic changes.
        </p>
      )}
      {hasConflict && (
        <p className="redesign-conflict-notice" role="status">
          This proposal was generated from an earlier editor state. A referenced value has changed, so review the affected elements before applying.
        </p>
      )}
      {hasUnavailableTarget && (
        <p className="redesign-conflict-notice" role="status">
          At least one change is unsupported or its editor element is missing. This variation cannot be approved.
        </p>
      )}

      <div className="redesign-proposal-actions">
        <button
          className="button button-primary"
          type="button"
          onClick={onApprove}
          disabled={!hasConfidentMapping || !changesAreSafe || proposal.changes.length === 0}
        >
          Review &amp; Approve Selected
        </button>
        <button className="button button-secondary" type="button" onClick={onReject}>
          Reject
        </button>
      </div>
      <p className="redesign-provider-note">Selecting a variation does not apply it. Approval opens the editor; conflicts are checked before changes enter editor history.</p>
    </section>
  );
}

function getChangeReviewState(
  change: RedesignProposal["changes"][number],
  element: EditorDocument["elements"][number] | undefined,
  mapping: EditorElementMatch | undefined,
): "Safe to apply" | "Conflicted" | "Unsupported" | "Missing element" {
  if (!element) return "Missing element";
  if (change.operation !== "update" || change.changedProperties.length !== 1) return "Unsupported";
  const property = change.changedProperties[0];
  if (!mapping || !mapping.supportedProperties.includes(property) ||
    !change.after || !Object.prototype.hasOwnProperty.call(change.after, property)) {
    return "Unsupported";
  }
  if (!change.before || !Object.prototype.hasOwnProperty.call(change.before, property) ||
    !Object.is(element[property], change.before[property])) {
    return "Conflicted";
  }
  return "Safe to apply";
}
