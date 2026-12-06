import type { AuditCategory, AuditIssue, ImprovementPlan } from "@/lib/domain/audit";
import type { EditableElement, EditorDocument } from "@/lib/domain/editor";
import type { EditorElementMatch } from "@/lib/domain/redesign";

const supportedByCategory: Record<AuditCategory, readonly (keyof EditableElement)[]> = {
  "layout-spacing": ["padding", "width", "height", "x", "y"],
  alignment: ["alignment", "x", "y"],
  typography: ["fontSize", "fontWeight", "color", "alignment"],
  "visual-hierarchy": ["fontSize", "fontWeight", "color", "width", "height"],
  "color-contrast": ["color", "backgroundColor"],
  "cta-clarity": ["text", "fontSize", "fontWeight", "color", "backgroundColor", "width", "height", "borderRadius", "padding"],
  accessibility: ["fontSize", "fontWeight", "color", "backgroundColor", "padding", "width", "height"],
  consistency: ["fontSize", "fontWeight", "color", "backgroundColor", "borderRadius", "padding", "margin", "alignment"],
};

const stopWords = new Set([
  "about", "after", "also", "and", "are", "for", "from", "has", "have", "into",
  "issue", "more", "should", "that", "the", "their", "this", "through", "with",
]);

function tokens(value: string): Set<string> {
  return new Set(
    value.toLowerCase().match(/[a-z0-9]+/g)?.filter((token) => token.length > 2 && !stopWords.has(token)) ?? [],
  );
}

function categoryRoleScore(category: AuditCategory, element: EditableElement): number {
  switch (category) {
    case "typography":
      return element.type === "text" ? 0.34 : element.type === "button" || element.type === "input" ? 0.18 : 0;
    case "cta-clarity":
      return element.type === "button" ? 0.38 : element.type === "text" && tokens(element.text ?? "").has("button") ? 0.18 : 0;
    case "layout-spacing":
      return element.type === "container" ? 0.34 : 0.12;
    case "alignment":
      return element.type === "container" || element.type === "button" || element.type === "text" ? 0.2 : 0.08;
    case "visual-hierarchy":
      return element.type === "text" ? 0.24 : element.type === "button" ? 0.16 : 0.08;
    case "color-contrast":
      return element.color !== undefined || element.backgroundColor !== undefined ? 0.26 : 0;
    case "accessibility":
      return element.type === "text" || element.type === "button" || element.type === "input" ? 0.22 : 0.08;
    case "consistency":
      return 0.12;
    default:
      return 0;
  }
}

function getEvidenceText(issue: AuditIssue, plan: ImprovementPlan): string {
  const evidence = issue.evidence;
  const location = evidence?.location;
  return [
    issue.title,
    issue.summary,
    issue.problem,
    issue.whyItMatters,
    evidence?.affectedArea,
    evidence?.observedCondition,
    evidence?.affectedRegion,
    evidence?.uiElement,
    evidence?.description,
    location?.label,
    location?.selector,
    plan.steps.map((step) => `${step.whatToChange} ${step.whyToChange}`).join(" "),
  ].filter(Boolean).join(" ");
}

function getSupportedProperties(category: AuditCategory, element: EditableElement): (keyof EditableElement)[] {
  const hasTextControls = element.type === "text" || element.type === "button";
  return supportedByCategory[category].filter((property) =>
    Object.prototype.hasOwnProperty.call(element, property) &&
    element[property] !== undefined &&
    (!["text", "fontSize", "fontWeight", "alignment", "color"].includes(property) || hasTextControls)
  );
}

function makeReason(
  issue: AuditIssue,
  element: EditableElement,
  relevance: number,
  propertyCount: number,
): { reason: string; evidenceRelationship: string } {
  const label = element.text?.trim() || element.id;
  const role = element.type === "text" && (element.fontSize ?? 0) >= 20
    ? "large text element, which may represent a heading"
    : `${element.type} element`;

  if (propertyCount === 0) {
    return {
      reason: `${label} does not expose a supported editable property for this issue, so it is shown only as a low-confidence reference.`,
      evidenceRelationship: "No category-compatible editable properties are available.",
    };
  }
  if (relevance < 0.35) {
    return {
      reason: `${label} is only a weak match based on its ${element.type} role; the audit evidence does not identify it clearly.`,
      evidenceRelationship: "No strong evidence-to-element relationship was found.",
    };
  }
  if (issue.category === "typography" && element.type === "text") {
    return {
      reason: `${role} supports typography adjustments, matching the ${issue.category} finding.`,
      evidenceRelationship: "The audit category and editable text role are compatible.",
    };
  }
  if (issue.category === "cta-clarity" && element.type === "button") {
    return {
      reason: `Button "${label}" is an actionable control and matches the call-to-action finding.`,
      evidenceRelationship: "The issue concerns action clarity and the element is a button.",
    };
  }
  if (issue.category === "layout-spacing" && element.type === "container") {
    return {
      reason: `Container "${label}" can control layout spacing for the affected area.`,
      evidenceRelationship: "The issue concerns layout and spacing, and the element is a container.",
    };
  }
  return {
    reason: `${label} has a compatible ${element.type} role and editable properties for this issue.`,
    evidenceRelationship: "The element role and supported properties align with the audit category.",
  };
}

function geometryScore(issue: AuditIssue, document: EditorDocument, element: EditableElement): number {
  const coordinates = issue.evidence?.location?.coordinates;
  if (coordinates && document.width > 0 && document.height > 0) {
    const dx = (element.x + element.width / 2 - coordinates.x) / document.width;
    const dy = (element.y + element.height / 2 - coordinates.y) / document.height;
    const distance = Math.sqrt(dx * dx + dy * dy);
    return Math.max(0, 0.18 * (1 - Math.min(distance, 1)));
  }

  const region = `${issue.evidence?.affectedArea ?? ""} ${issue.evidence?.affectedRegion ?? ""} ${issue.evidence?.location?.label ?? ""}`.toLowerCase();
  if (!region) return 0;
  const centerY = (element.y + element.height / 2) / document.height;
  if (/\b(top|header|heading|hero)\b/.test(region)) return centerY < 0.45 ? 0.12 : 0;
  if (/\b(bottom|footer)\b/.test(region)) return centerY > 0.65 ? 0.12 : 0;
  if (/\b(middle|center|content)\b/.test(region)) return centerY >= 0.25 && centerY <= 0.75 ? 0.08 : 0;
  return 0;
}

export function matchEditorElements(
  issue: AuditIssue,
  plan: ImprovementPlan,
  document?: EditorDocument,
): EditorElementMatch[] {
  if (!document || document.elements.length === 0) return [];

  const evidenceTokens = tokens(getEvidenceText(issue, plan));
  return document.elements.map((element) => {
    const supportedProperties = getSupportedProperties(issue.category, element);
    const contextTokens = tokens(`${element.id} ${element.type} ${element.text ?? ""}`);
    const overlap = [...contextTokens].filter((token) => evidenceTokens.has(token)).length;
    const textScore = contextTokens.size === 0 ? 0 : Math.min(0.28, (overlap / contextTokens.size) * 0.28);
    const hasEvidenceLabel = Boolean(issue.evidence?.uiElement || issue.evidence?.location?.label || issue.evidence?.location?.selector);
    const roleScore = categoryRoleScore(issue.category, element);
    const propertyScore = supportedProperties.length > 0 ? 0.12 : 0;
    const evidenceScore = hasEvidenceLabel && textScore > 0 ? 0.12 : 0;
    const relevance = Math.min(1, Math.round((
      0.08 + roleScore + propertyScore + textScore + evidenceScore + geometryScore(issue, document, element)
    ) * 100) / 100);
    const confidence: EditorElementMatch["confidence"] =
      relevance >= 0.68 ? "high" : relevance >= 0.38 ? "medium" : "low";
    const explanation = makeReason(issue, element, relevance, supportedProperties.length);

    return {
      issueId: issue.id,
      elementId: element.id,
      elementLabel: element.text?.trim().slice(0, 120) || element.id,
      elementType: element.type,
      ...(element.text === undefined ? {} : { text: element.text.slice(0, 500) }),
      geometry: {
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      },
      relevance,
      confidence,
      ...explanation,
      supportedProperties,
    };
  }).sort((first, second) =>
    second.relevance - first.relevance || first.elementId.localeCompare(second.elementId),
  ).slice(0, 5);
}
