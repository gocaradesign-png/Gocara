import { test } from "node:test";
import assert from "node:assert/strict";
import { matchEditorElements } from "./editor-element-matcher.ts";
import { type EditorDocument, type EditableElement } from "../domain/editor.ts";
import type { AuditIssue, ImprovementPlan } from "../domain/audit.ts";

const FIGMA_NODE_ID = "12:0";

function makeElement(overrides: Partial<EditableElement> = {}): EditableElement {
  return {
    id: "el-1",
    type: "text",
    text: "Sample Heading",
    x: 50,
    y: 50,
    width: 300,
    height: 40,
    fontSize: 24,
    fontWeight: 600,
    color: "#1f2d28",
    backgroundColor: "transparent",
    borderRadius: 0,
    padding: 0,
    alignment: "left",
    ...overrides,
  };
}

function makeDocument(elements: EditableElement[]): EditorDocument {
  return {
    id: "doc-1",
    width: 800,
    height: 600,
    backgroundColor: "#ffffff",
    elements,
  };
}

function makeIssue(): AuditIssue {
  return {
    id: "issue-1",
    auditId: "audit-1",
    category: "typography",
    severity: "low",
    title: "Heading font size",
    summary: "The heading font size may not scale with the design.",
    problem: "The heading may be too small.",
    whyItMatters: "Small headings reduce scannability.",
    evidence: {
      affectedArea: "heading",
      uiElement: "Heading",
      location: { label: "Heading" },
    },
    createdAt: "2026-10-24T00:00:00.000Z",
  };
}

function makePlan(): ImprovementPlan {
  return {
    issueId: "issue-1",
    issueTitle: "Heading font size",
    issueCategory: "typography",
    issueSeverity: "low",
    steps: [
      {
        id: "step-1",
        whatToChange: "Increase the heading font size.",
        whyToChange: "Improve scannability.",
        expectedBenefit: "Better hierarchy.",
      },
    ],
  };
}

test("the editor element heuristic keeps matching figma design elements", () => {
  const document = makeDocument([{ ...makeElement(), figmaNodeId: FIGMA_NODE_ID }]);
  const matches = matchEditorElements(makeIssue(), makePlan(), document);

  assert.equal(matches.length, 1);
  assert.equal(matches[0]?.elementId, "el-1");
  assert.equal(matches[0]?.elementType, "text");
});

test("the editor element heuristic is unchanged when an element carries a figma node id", () => {
  const withFigma = matchEditorElements(makeIssue(), makePlan(), makeDocument([makeElement({ figmaNodeId: FIGMA_NODE_ID })]));
  const withoutFigma = matchEditorElements(makeIssue(), makePlan(), makeDocument([makeElement()]));

  assert.equal(withFigma.length, 1);
  assert.equal(withoutFigma.length, 1);
  assert.equal(withFigma[0]?.elementId, withoutFigma[0]?.elementId);
  assert.equal(withFigma[0]?.relevance, withoutFigma[0]?.relevance);
  assert.equal(withFigma[0]?.confidence, withoutFigma[0]?.confidence);
});
