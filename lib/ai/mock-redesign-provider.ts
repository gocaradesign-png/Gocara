import type {
  EditableElement,
  RedesignProposal,
  RedesignVariationStyle,
} from "@/lib/domain";
import type { RedesignProvider, RedesignProviderRequest } from "@/lib/ai/redesign-provider";

const styles: readonly RedesignVariationStyle[] = ["conservative", "balanced", "strong"];

export class DeterministicMockRedesignProvider implements RedesignProvider {
  readonly id = "deterministic-mock-redesign";
  readonly name = "Development Mock";
  readonly capabilities = {
    kind: "mock" as const,
    supportsVision: false,
    supportsStructuredChanges: true,
  };

  async propose(request: RedesignProviderRequest): Promise<RedesignProposal> {
    const proposals = await this.proposeVariations(request);
    return proposals[0];
  }

  async proposeVariations(request: RedesignProviderRequest): Promise<RedesignProposal[]> {
    const issue = request.issues.find((candidate) => request.sourceIssueIds.includes(candidate.id));
    if (!issue) throw new Error("A matching source issue is required to create a redesign proposal.");

    const match = request.editorElementMatches[0];
    const element = match
      ? request.currentEditorDocument?.elements.find((candidate) => candidate.id === match.elementId)
      : undefined;
    const idSeed = `${request.projectId}:${request.designInputId}:${issue.id}:${request.currentEditorDocument?.id ?? "no-document"}`;

    return styles.map((style) => {
      const change = element && match && match.confidence !== "low"
        ? makeChange(issue.category, style, element, match.supportedProperties, idSeed)
        : null;
      return {
        id: `mock-proposal-${style}-${hash(idSeed).toString(36)}`,
        variationId: `mock-variation-${style}-${hash(idSeed).toString(36)}`,
        variationStyle: style,
        projectId: request.projectId,
        designInputId: request.designInputId,
        sourceIssueIds: [...request.sourceIssueIds],
        title: `${capitalize(style)} option: ${issue.title}`,
        summary: `${styleDescription(style)} for the ${issue.category} finding.`,
        rationale: change
          ? `${match?.reason} ${change.reason}`
          : `No sufficiently confident editable element mapping was found for ${issue.title}.`,
        expectedBenefit: `If appropriate, this ${style} adjustment may help address ${issue.category} without changing unrelated design elements.`,
        affectedRegions: issue.evidence?.affectedArea || issue.evidence?.affectedRegion
          ? [issue.evidence.affectedArea ?? issue.evidence.affectedRegion ?? ""]
          : issue.evidence?.location?.label
            ? [issue.evidence.location.label]
            : [issue.title],
        affectedElementIds: change ? [change.elementId] : [],
        elementMatches: match ? [match] : [],
        changes: change ? [change] : [],
        confidence: match && match.confidence !== "low" ? match.relevance : 0.25,
        status: "pending_review",
        limitations: [
          "Development Mock: generated deterministically, not by an AI model.",
          "The screenshot was not analyzed by this provider; visual mapping is based on the supplied audit and editor data.",
          ...(change ? [] : ["No sufficiently confident, category-compatible editor element was available for changes."]),
          ...request.constraints.map((constraint) => `Constraint noted but not evaluated: ${constraint}`),
        ],
        createdAt: new Date().toISOString(),
      };
    });
  }
}

function makeChange(
  category: string,
  style: RedesignVariationStyle,
  element: EditableElement,
  supported: readonly (keyof EditableElement)[],
  seed: string,
): RedesignProposal["changes"][number] | null {
  const candidates = getSuggestions(category, style, element)
    .filter(([property]) => supported.includes(property) && element[property] !== undefined);
  const suggestion = candidates[0];
  if (!suggestion) return null;

  const [property, value] = suggestion;
  const beforeValue = element[property];
  if (beforeValue === undefined || Object.is(beforeValue, value)) return null;
  return {
    id: `mock-change-${style}-${hash(`${seed}:${property}:${style}`).toString(36)}`,
    operation: "update",
    elementId: element.id,
    before: { [property]: beforeValue },
    after: { [property]: value },
    changedProperties: [property],
    reason: `${styleDescription(style)}; the change is limited to a category-compatible property.`,
  };
}

function getSuggestions(
  category: string,
  style: RedesignVariationStyle,
  element: EditableElement,
): [keyof EditableElement, string | number][] {
  const intensity = style === "conservative" ? 1 : style === "balanced" ? 2 : 4;
  switch (category) {
    case "layout-spacing":
      return [["padding", Math.min(2000, (element.padding ?? 0) + intensity * 2)], ["x", Math.max(0, element.x + intensity)]];
    case "typography":
      return [["fontSize", Math.min(200, (element.fontSize ?? 16) + intensity)], ["fontWeight", Math.min(900, (element.fontWeight ?? 400) + intensity * 50)]];
    case "color-contrast":
    case "accessibility":
      return [["color", style === "conservative" ? "#111111" : style === "balanced" ? "#000000" : "#ffffff"]];
    case "alignment":
      return element.type === "text" || element.type === "button" || element.type === "input"
        ? [["alignment", style === "strong" ? "right" : "center"]]
        : [["x", Math.max(0, element.x + intensity * 2)]];
    case "visual-hierarchy":
    case "cta-clarity":
      return [
        ["fontWeight", Math.min(900, (element.fontWeight ?? 400) + intensity * 50)],
        ["fontSize", Math.min(200, (element.fontSize ?? 16) + intensity)],
      ];
    case "consistency":
      return [["borderRadius", Math.min(2000, (element.borderRadius ?? 0) + intensity)]];
    default:
      return [];
  }
}

function styleDescription(style: RedesignVariationStyle): string {
  if (style === "conservative") return "A conservative, minimal adjustment";
  if (style === "balanced") return "A balanced adjustment";
  return "A stronger, more visible adjustment";
}

function capitalize(value: string): string {
  return value[0].toUpperCase() + value.slice(1);
}

function hash(value: string): number {
  return Array.from(value).reduce((total, char) => ((total << 5) - total + char.charCodeAt(0)) | 0, 0) >>> 0;
}
