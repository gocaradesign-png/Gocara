"use client";

import { useState, useSyncExternalStore } from "react";
import {
  EARLY_ACCESS_LABEL,
  EARLY_ACCESS_SUBTITLE,
  isOnboardingDismissed,
  markOnboardingDismissed,
} from "@/lib/beta/early-access";

export interface EarlyAccessOnboardingProps {
  userId?: string | null;
  onCreateProject?: () => void;
  onOpenDemo?: () => void;
}

const subscribeNoop = () => () => {};

export function EarlyAccessOnboarding({
  userId,
  onCreateProject,
  onOpenDemo,
}: EarlyAccessOnboardingProps) {
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [dismissedLocally, setDismissedLocally] = useState(false);

  const visible = isHydrated && !dismissedLocally && !isOnboardingDismissed(userId);
  if (!visible) return null;

  function handleDismiss() {
    markOnboardingDismissed(userId);
    setDismissedLocally(true);
  }

  return (
    <section
      className="beta-onboarding-card"
      aria-labelledby="beta-onboarding-title"
      data-testid="early-access-onboarding"
    >
      <div className="beta-onboarding-header">
        <div>
          <span className="early-access-pill">{EARLY_ACCESS_LABEL}</span>
          <h2 id="beta-onboarding-title">{EARLY_ACCESS_SUBTITLE.replace(/\.$/, "")}</h2>
          <p>
            Start from any supported design input, inspect prioritized UX fixes in live Before/After,
            validate score recovery, and export code or sync back to Figma.
          </p>
        </div>
        <button
          type="button"
          className="button button-secondary beta-onboarding-skip"
          data-testid="skip-onboarding-btn"
          onClick={handleDismiss}
        >
          Skip onboarding
        </button>
      </div>

      <div className="beta-onboarding-paths">
        <div className="beta-onboarding-path">
          <strong>1. Screenshot</strong>
          <span>Upload PNG, JPG, or WebP UI captures for spatial mapping and reconstruction.</span>
        </div>
        <div className="beta-onboarding-path">
          <strong>2. Website</strong>
          <span>Capture full scrollable pages, discover internal routes, and audit DOM structure.</span>
        </div>
        <div className="beta-onboarding-path">
          <strong>3. Figma</strong>
          <span>Connect a Figma frame link for editable redesign, validation, and Figma Bridge sync.</span>
        </div>
      </div>

      <div className="beta-onboarding-footer">
        <span className="beta-onboarding-loop" aria-label="Core workflow">
          Audit → Understand → Fix → Review → Validate → Export / Sync
        </span>
        <div className="beta-onboarding-actions">
          {onOpenDemo ? (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                handleDismiss();
                onOpenDemo();
              }}
            >
              Try Demo Project
            </button>
          ) : null}
          {onCreateProject ? (
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                handleDismiss();
                onCreateProject();
              }}
            >
              Got it, start a project
            </button>
          ) : (
            <button type="button" className="button button-primary" onClick={handleDismiss}>
              Got it
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
