import assert from "node:assert/strict";
import test from "node:test";
import { analyzeProjectDesignSystem, computeDesignSystemVersionHash } from "./analyzer.ts";
import type { PageDesignSnapshot } from "../domain/design-system.ts";
import type { EditorDocument } from "../domain/editor.ts";

function page(id: string, title: string, document: EditorDocument): PageDesignSnapshot {
  return {
    pageId: id,
    title,
    route: `/${id}`,
    source: "manual",
    viewport: { width: document.width, height: document.height },
    document,
    baselineScore: 80,
    effectiveScore: 80,
    auditIssuesCount: 2,
    hasApprovedDesign: false,
    isValidated: false,
  };
}

test("design-system analysis returns the real insufficient-screen state", () => {
  const snapshot = analyzeProjectDesignSystem({
    projectId: "p-one",
    projectName: "One Screen",
    pages: [
      page("home", "Home", {
        id: "home-doc",
        width: 1200,
        height: 800,
        backgroundColor: "#FFFFFF",
        source: "manual",
        elements: [],
      }),
    ],
  });

  assert.equal(snapshot.status, "insufficient-screens");
  assert.equal(snapshot.pagesAnalyzed, 1);
  assert.equal(snapshot.consistency.overall, 0);
  assert.equal(
    snapshot.insufficientMessage,
    "Add more screens to unlock Design System Intelligence.",
  );
});

test("design-system analysis extracts real cross-page button and typography evidence", () => {
  const snapshot = analyzeProjectDesignSystem({
    projectId: "p-multi",
    projectName: "Multi Screen",
    pages: [
      page("home", "Home", {
        id: "home-doc",
        width: 1200,
        height: 800,
        backgroundColor: "#FFFFFF",
        source: "manual",
        elements: [
          {
            id: "home-h1",
            type: "text",
            text: "Welcome",
            x: 100,
            y: 120,
            width: 500,
            height: 60,
            fontSize: 48,
            fontWeight: 700,
            color: "#111111",
          },
          {
            id: "home-cta",
            type: "button",
            text: "Get started",
            x: 100,
            y: 220,
            width: 180,
            height: 44,
            fontSize: 16,
            fontWeight: 700,
            color: "#FFFFFF",
            backgroundColor: "#2563EB",
            borderRadius: 8,
            padding: 16,
          },
        ],
      }),
      page("pricing", "Pricing", {
        id: "pricing-doc",
        width: 1200,
        height: 800,
        backgroundColor: "#FFFFFF",
        source: "manual",
        elements: [
          {
            id: "pricing-h1",
            type: "text",
            text: "Pricing",
            x: 100,
            y: 120,
            width: 500,
            height: 54,
            fontSize: 44,
            fontWeight: 600,
            color: "#111111",
          },
          {
            id: "pricing-cta",
            type: "button",
            text: "Choose plan",
            x: 100,
            y: 220,
            width: 180,
            height: 44,
            fontSize: 16,
            fontWeight: 700,
            color: "#FFFFFF",
            backgroundColor: "#2563EB",
            borderRadius: 12,
            padding: 16,
          },
        ],
      }),
    ],
  });

  assert.equal(snapshot.status, "complete");
  assert.equal(snapshot.pagesAnalyzed, 2);
  assert.ok(snapshot.tokens.colors.length > 0);
  assert.ok(snapshot.tokens.typography.length > 0);
  assert.ok(snapshot.components.some((component) => component.name === "Primary Button"));
  assert.ok(snapshot.consistency.overall >= 0 && snapshot.consistency.overall <= 100);
});

test("design-system version hash changes when extracted documents change", () => {
  const first = page("home", "Home", {
    id: "home-doc",
    width: 1200,
    height: 800,
    backgroundColor: "#FFFFFF",
    source: "manual",
    elements: [],
  });
  const second = structuredClone(first);
  second.document.backgroundColor = "#000000";

  assert.notEqual(computeDesignSystemVersionHash([first]), computeDesignSystemVersionHash([second]));
});
