import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SCROLL_AUTH_STORAGE_KEY,
  computeScrollProgress,
  shouldTriggerScrollAuthPrompt,
} from "./scroll-gate.ts";

describe("Landing Page 55% Scroll Auth Gate", () => {
  it("should use exact session storage key gocara_scroll_auth_prompted", () => {
    assert.equal(SCROLL_AUTH_STORAGE_KEY, "gocara_scroll_auth_prompted");
  });

  it("should normalize scroll depth between 0 and 1 safely", () => {
    assert.equal(computeScrollProgress({ scrollY: 0, viewportHeight: 800, documentHeight: 2000 }), 0);
    assert.equal(computeScrollProgress({ scrollY: 660, viewportHeight: 800, documentHeight: 2000 }), 0.55);
    assert.equal(computeScrollProgress({ scrollY: 1500, viewportHeight: 800, documentHeight: 2000 }), 1);
    assert.equal(computeScrollProgress({ scrollY: 200, viewportHeight: 900, documentHeight: 800 }), 0);
  });

  it("should trigger only once per session at >=55% scroll for unauthenticated visitors", () => {
    assert.equal(
      shouldTriggerScrollAuthPrompt({
        scrollProgress: 0.54,
        isAuthenticated: false,
        isAuthLoading: false,
        isModalAlreadyOpen: false,
        alreadyPromptedInSession: false,
      }),
      false,
    );

    assert.equal(
      shouldTriggerScrollAuthPrompt({
        scrollProgress: 0.55,
        isAuthenticated: false,
        isAuthLoading: false,
        isModalAlreadyOpen: false,
        alreadyPromptedInSession: false,
      }),
      true,
    );

    assert.equal(
      shouldTriggerScrollAuthPrompt({
        scrollProgress: 0.85,
        isAuthenticated: false,
        isAuthLoading: false,
        isModalAlreadyOpen: false,
        alreadyPromptedInSession: true,
      }),
      false,
    );

    assert.equal(
      shouldTriggerScrollAuthPrompt({
        scrollProgress: 0.75,
        isAuthenticated: true,
        isAuthLoading: false,
        isModalAlreadyOpen: false,
        alreadyPromptedInSession: false,
      }),
      false,
    );

    assert.equal(
      shouldTriggerScrollAuthPrompt({
        scrollProgress: 0.75,
        isAuthenticated: false,
        isAuthLoading: false,
        isModalAlreadyOpen: true,
        alreadyPromptedInSession: false,
      }),
      false,
    );
  });
});
