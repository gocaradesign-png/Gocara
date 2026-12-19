"use client";

import { useEffect, useState } from "react";
import {
  BETA_BUG_CATEGORIES,
  BETA_FEEDBACK_TYPES,
  EARLY_ACCESS_LABEL,
  GOCARA_APP_VERSION,
  buildSafeDiagnosticContext,
} from "@/lib/beta/early-access";
import type { BetaFeedbackType } from "@/lib/db/schema";
import { GocaraLogo } from "../brand/gocara-logo";
import { CloseIcon } from "../ui/icons";

export interface BetaFeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialType?: BetaFeedbackType;
  initialRating?: number;
  route?: string;
  workflowStep?: string;
  projectId?: string;
}

export function BetaFeedbackModal(props: BetaFeedbackModalProps) {
  if (!props.isOpen) return null;
  return <BetaFeedbackDialogInner {...props} />;
}

function BetaFeedbackDialogInner({
  onClose,
  initialType = "general",
  initialRating,
  route,
  workflowStep,
  projectId,
}: BetaFeedbackModalProps) {
  const [type, setType] = useState<BetaFeedbackType>(initialType);
  const [rating, setRating] = useState<number | undefined>(initialRating);
  const [category, setCategory] = useState<string>("Audit");
  const [tryingToDo, setTryingToDo] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const safeCtx = buildSafeDiagnosticContext({
    route: route || (typeof window !== "undefined" ? window.location.pathname : "/"),
    workflowStep,
    projectId,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim() || message.trim().length < 3) {
      setError("Please share at least a brief sentence before submitting.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/beta/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          message: message.trim(),
          tryingToDo: type === "bug" && tryingToDo.trim() ? tryingToDo.trim() : undefined,
          category: type === "bug" ? category : undefined,
          rating,
          projectId: safeCtx.projectId,
          route: safeCtx.route,
          workflowStep: safeCtx.workflowStep,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Could not save your feedback right now.");
        return;
      }

      setSubmittedNotice(
        data?.notice || "Feedback recorded locally for Gocara Early Access review.",
      );
      setMessage("");
      setTryingToDo("");
    } catch {
      setError("Could not reach the local Gocara workspace to save feedback.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleResetAnother() {
    setSubmittedNotice(null);
    setError(null);
  }

  return (
    <div
      className="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="beta-feedback-title"
      data-testid="beta-feedback-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog" style={{ maxWidth: "540px", maxHeight: "90vh", overflowY: "auto" }}>
        <div
          className="dialog-header"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
              <GocaraLogo variant="icon-only" size={20} inverted idSuffix="beta-feedback" />
              <span className="early-access-pill">{EARLY_ACCESS_LABEL}</span>
            </div>
            <h2 id="beta-feedback-title" style={{ margin: "4px 0 2px" }}>
              Share Feedback or Report a Bug
            </h2>
            <p style={{ margin: 0 }}>
              You&apos;re using Gocara Early Access. Notes are saved locally to your workspace log.
            </p>
          </div>
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            aria-label="Close feedback modal"
            style={{ padding: "6px", minHeight: "32px", width: "32px", flexShrink: 0 }}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {submittedNotice ? (
          <div className="beta-feedback-success" data-testid="beta-feedback-success">
            <strong>Thank you — recorded locally</strong>
            <p>{submittedNotice}</p>
            <div className="dialog-actions" style={{ marginTop: "14px" }}>
              <button type="button" className="button button-secondary" onClick={handleResetAnother}>
                Send another note
              </button>
              <button type="button" className="button button-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="beta-feedback-form">
            <div className="beta-field-group">
              <label className="beta-field-label">Type</label>
              <div className="beta-type-grid" role="radiogroup" aria-label="Feedback type">
                {BETA_FEEDBACK_TYPES.map((item) => {
                  const selected = type === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`feedback-type-${item.value}`}
                      className={`beta-type-chip ${selected ? "is-selected" : ""}`}
                      onClick={() => setType(item.value)}
                    >
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {type === "bug" ? (
              <>
                <div className="beta-field-group">
                  <label htmlFor="beta-bug-category" className="beta-field-label">
                    Area (optional)
                  </label>
                  <select
                    id="beta-bug-category"
                    className="input"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {BETA_BUG_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="beta-field-group">
                  <label htmlFor="beta-trying-to-do" className="beta-field-label">
                    What were you trying to do?
                  </label>
                  <input
                    id="beta-trying-to-do"
                    type="text"
                    className="input"
                    value={tryingToDo}
                    onChange={(e) => setTryingToDo(e.target.value)}
                    placeholder="e.g. Export React + Tailwind from validated audit"
                    maxLength={400}
                  />
                </div>
              </>
            ) : null}

            <div className="beta-field-group">
              <label htmlFor="beta-feedback-message" className="beta-field-label">
                {type === "bug" ? "What happened?" : "Your feedback"}
              </label>
              <textarea
                id="beta-feedback-message"
                className="input"
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  type === "bug"
                    ? "Describe what happened or what looked wrong..."
                    : "Share what worked well or what felt confusing..."
                }
                maxLength={2000}
                required
              />
            </div>

            <div className="beta-field-group">
              <label className="beta-field-label">Quick rating (optional)</label>
              <div className="beta-rating-row" role="group" aria-label="Experience rating 1 to 5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    data-testid={`feedback-rating-${value}`}
                    className={`beta-rating-btn ${rating === value ? "is-selected" : ""}`}
                    onClick={() => setRating((prev) => (prev === value ? undefined : value))}
                    aria-pressed={rating === value}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>

            <div className="beta-diagnostic-box" data-testid="beta-diagnostic-preview">
              <div className="beta-diagnostic-header">Included safe context</div>
              <div className="beta-diagnostic-meta">
                <span>App v{GOCARA_APP_VERSION}</span>
                <span>Route: {safeCtx.route}</span>
                {safeCtx.workflowStep ? <span>Step: {safeCtx.workflowStep}</span> : null}
                {safeCtx.projectId ? <span>Project: {safeCtx.projectId}</span> : null}
              </div>
              <small>No API keys, tokens, passwords, cookies, or screenshots are attached.</small>
            </div>

            {error ? (
              <div className="beta-feedback-error" role="alert">
                {error}
              </div>
            ) : null}

            <div className="dialog-actions" style={{ marginTop: "14px" }}>
              <button type="button" className="button button-secondary" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="button button-primary"
                data-testid="submit-beta-feedback-btn"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Saving locally..." : "Save feedback locally"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
