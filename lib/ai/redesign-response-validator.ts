import type {
  EditableElement,
  EditorDocument,
  EditorElementMatch,
  RedesignProposal,
  RedesignProposalStatus,
  RedesignVariationStyle,
} from "@/lib/domain";
import type { RedesignProviderRequest } from "@/lib/ai/redesign-provider";

const elementTypes = ["text", "button", "container", "image", "input"] as const;
const alignments = ["left", "center", "right"] as const;
const proposalStatuses: readonly RedesignProposalStatus[] = [
  "pending_review",
  "approved",
  "rejected",
  "applied",
];
const elementKeys = new Set<keyof EditableElement>([
  "id",
  "type",
  "text",
  "x",
  "y",
  "width",
  "height",
  "fontSize",
  "fontWeight",
  "color",
  "backgroundColor",
  "borderRadius",
  "padding",
  "margin",
  "alignment",
  "figmaNodeId",
]);
const changeableKeys = new Set<keyof EditableElement>([
  "text",
  "x",
  "y",
  "width",
  "height",
  "fontSize",
  "fontWeight",
  "color",
  "backgroundColor",
  "borderRadius",
  "padding",
  "margin",
  "alignment",
]);
const proposalKeys = new Set([
  "id",
  "variationId",
  "variationStyle",
  "projectId",
  "designInputId",
  "sourceIssueIds",
  "title",
  "summary",
  "rationale",
  "expectedBenefit",
  "affectedRegions",
  "affectedElementIds",
  "elementMatches",
  "changes",
  "confidence",
  "status",
  "limitations",
  "createdAt",
]);
const changeKeys = new Set(["id", "operation", "elementId", "before", "after", "changedProperties", "reason"]);
const matchKeys = new Set([
  "issueId",
  "elementId",
  "elementLabel",
  "elementType",
  "text",
  "geometry",
  "relevance",
  "confidence",
  "reason",
  "evidenceRelationship",
  "supportedProperties",
]);
const variationStyles: readonly RedesignVariationStyle[] = ["conservative", "balanced", "strong"];

export class RedesignResponseValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RedesignResponseValidationError";
  }
}

export function validateRedesignEditorDocument(value: unknown): EditorDocument {
  if (!isRecord(value) || !isString(value.id, 160) ||
    !isFiniteNumber(value.width) || value.width < 1 || value.width > 20000 ||
    !isFiniteNumber(value.height) || value.height < 1 || value.height > 20000 ||
    !Array.isArray(value.elements) || value.elements.length > 500) {
    fail("The editor document is invalid.");
  }
  validateElement({ backgroundColor: value.backgroundColor }, true);
  if (typeof value.backgroundColor !== "string") fail("The editor background color is invalid.");
  if (value.sourceDesignInputId !== undefined && !isString(value.sourceDesignInputId, 160)) {
    fail("The editor source design input ID is invalid.");
  }

  const elements = value.elements.map((element) => {
    if (!isRecord(element)) fail("The editor document contains an invalid element.");
    validateElement(element, false);
    return element as unknown as EditableElement;
  });
  if (new Set(elements.map((element) => element.id)).size !== elements.length) {
    fail("The editor document contains duplicate element IDs.");
  }

  return {
    id: value.id,
    width: value.width,
    height: value.height,
    backgroundColor: value.backgroundColor,
    elements,
    ...(value.sourceDesignInputId ? { sourceDesignInputId: value.sourceDesignInputId } : {}),
  };
}

export function validateRedesignProposal(
  value: unknown,
  request: RedesignProviderRequest,
): RedesignProposal {
  if (!isRecord(value)) fail("The redesign proposal must be an object.");
  if (JSON.stringify(value).length > 100_000 || Object.keys(value).some((key) => !proposalKeys.has(key))) {
    fail("The redesign proposal is too large or contains unsupported fields.");
  }

  const sourceIssueIds = stringArray(value.sourceIssueIds, "sourceIssueIds", 20);
  if (sourceIssueIds.length === 0 || new Set(sourceIssueIds).size !== sourceIssueIds.length ||
    sourceIssueIds.some((id) => !request.sourceIssueIds.includes(id))) {
    fail("The proposal contains an unknown source issue.");
  }
  if (!isString(value.id, 160) || !isString(value.projectId, 160) || !isString(value.designInputId, 160)) {
    fail("The proposal is missing project or design input identifiers.");
  }
  if (value.variationId !== undefined && !isString(value.variationId, 160)) {
    fail("The proposal variation ID is invalid.");
  }
  if (value.variationStyle !== undefined && !variationStyles.includes(value.variationStyle as RedesignVariationStyle)) {
    fail("The proposal variation style is invalid.");
  }
  if (value.projectId !== request.projectId || value.designInputId !== request.designInputId) {
    fail("The proposal project or design input does not match the request.");
  }
  if (!isString(value.title, 240) || !isString(value.summary, 1000) ||
    !isString(value.rationale, 4000) || !isString(value.expectedBenefit, 2000)) {
    fail("The proposal is missing required explanatory text.");
  }
  if (!proposalStatuses.includes(value.status as RedesignProposalStatus)) {
    fail("The proposal status is invalid.");
  }
  if (value.status !== "pending_review") {
    fail("Provider proposals must remain pending until the designer approves them.");
  }
  if (!isString(value.createdAt, 64) || Number.isNaN(Date.parse(value.createdAt))) {
    fail("The proposal timestamp is invalid.");
  }
  if (value.confidence !== undefined &&
    (typeof value.confidence !== "number" || !Number.isFinite(value.confidence) || value.confidence < 0 || value.confidence > 1)) {
    fail("Proposal confidence must be between zero and one.");
  }

  const affectedRegions = stringArray(value.affectedRegions, "affectedRegions", 20);
  const affectedElementIds = stringArray(value.affectedElementIds, "affectedElementIds", 30);
  const limitations = stringArray(value.limitations, "limitations", 20);
  if (new Set(affectedElementIds).size !== affectedElementIds.length ||
    !Array.isArray(value.changes) || value.changes.length > 30) {
    fail("Proposal changes must be a list of supported operations.");
  }

  const elements = new Map(
    (request.currentEditorDocument?.elements ?? []).map((element) => [element.id, element]),
  );
  const selectedIssueId = request.sourceIssueIds[0];
  const candidateMatches = new Map(request.editorElementMatches.map((match) => [match.elementId, match]));
  const elementMatches = value.elementMatches === undefined
    ? []
    : validateElementMatches(value.elementMatches, selectedIssueId, candidateMatches);
  const selectedMatches = new Map(elementMatches.map((match) => [match.elementId, match]));
  const changes = value.changes.map((change, index) => validateChange(change, index, elements));
  if (changes.some((change) => change.operation !== "update" || change.changedProperties.length !== 1)) {
    fail("Redesign variations may only contain single-property updates to existing elements.");
  }
  const addedIds = new Set(changes.filter((change) => change.operation === "add").map((change) => change.elementId));
  if (affectedElementIds.some((id) => !elements.has(id) && !addedIds.has(id))) {
    fail("The proposal references an unknown affected editor element.");
  }
  if (changes.some((change) => !affectedElementIds.includes(change.elementId))) {
    fail("Every changed element must be listed as affected.");
  }
  for (const change of changes) {
    if (change.operation !== "update") continue;
    const match = selectedMatches.get(change.elementId);
    if (!match) fail("Every updated element must have a reviewed issue mapping.");
    for (const property of change.changedProperties) {
      if (!match.supportedProperties.includes(property)) {
        fail("A proposed property is incompatible with its issue mapping.");
      }
      const currentElement = elements.get(change.elementId);
      if (!change.before || !Object.prototype.hasOwnProperty.call(change.before, property) ||
        !currentElement || !Object.is(change.before[property], currentElement[property])) {
        fail("A proposed change does not match the current editor value.");
      }
    }
  }

  return {
    id: value.id,
    ...(value.variationId !== undefined ? { variationId: value.variationId } : {}),
    ...(value.variationStyle !== undefined ? { variationStyle: value.variationStyle as RedesignVariationStyle } : {}),
    projectId: value.projectId,
    designInputId: value.designInputId,
    sourceIssueIds,
    title: value.title,
    summary: value.summary,
    rationale: value.rationale,
    expectedBenefit: value.expectedBenefit,
    affectedRegions,
    affectedElementIds,
    ...(value.elementMatches !== undefined ? { elementMatches } : {}),
    changes,
    ...(value.confidence !== undefined ? { confidence: value.confidence } : {}),
    status: value.status as RedesignProposalStatus,
    limitations,
    createdAt: value.createdAt,
  };
}

export function validateRedesignVariations(
  value: unknown,
  request: RedesignProviderRequest,
): RedesignProposal[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3) {
    fail("The redesign provider must return between one and three variations.");
  }

  const valid: RedesignProposal[] = [];
  const variationIds = new Set<string>();
  const proposalIds = new Set<string>();
  const styles = new Set<RedesignVariationStyle>();
  for (const candidate of value) {
    try {
      const proposal = validateRedesignProposal(candidate, request);
      if (!proposal.variationId || !proposal.variationStyle || !proposal.elementMatches) {
        fail("Each redesign variation must include its identity and editor mappings.");
      }
      if (variationIds.has(proposal.variationId) || proposalIds.has(proposal.id) ||
        styles.has(proposal.variationStyle)) {
        fail("Redesign variation IDs, proposal IDs, and styles must be unique.");
      }
      variationIds.add(proposal.variationId);
      proposalIds.add(proposal.id);
      styles.add(proposal.variationStyle);
      valid.push(proposal);
    } catch (error) {
      if (!(error instanceof RedesignResponseValidationError)) throw error;
    }
  }
  if (valid.length === 0) fail("The redesign provider returned no valid variations.");
  return valid;
}

function validateElementMatches(
  value: unknown,
  issueId: string,
  candidates: Map<string, EditorElementMatch>,
): EditorElementMatch[] {
  if (!Array.isArray(value) || value.length > 5) fail("Proposal element mappings are invalid.");
  const seen = new Set<string>();
  return value.map((item) => {
    const geometry = isRecord(item) ? item.geometry : undefined;
    if (!isRecord(item) || Object.keys(item).some((key) => !matchKeys.has(key)) ||
      !isString(item.issueId, 160) || item.issueId !== issueId ||
      !isString(item.elementId, 160) || seen.has(item.elementId) ||
      !isString(item.elementLabel, 120) ||
      !["text", "button", "container", "image", "input"].includes(String(item.elementType)) ||
      (item.text !== undefined && !isString(item.text, 500)) ||
      !isRecord(geometry) ||
      Object.keys(geometry).some((key) => !["x", "y", "width", "height"].includes(key)) ||
      !["x", "y", "width", "height"].every((key) =>
        typeof geometry[key] === "number" && Number.isFinite(geometry[key])) ||
      typeof item.relevance !== "number" || !Number.isFinite(item.relevance) ||
      item.relevance < 0 || item.relevance > 1 ||
      !["high", "medium", "low"].includes(String(item.confidence)) ||
      !isString(item.reason, 600) || !isString(item.evidenceRelationship, 600) ||
      !Array.isArray(item.supportedProperties) ||
      item.supportedProperties.length > 13 ||
      new Set(item.supportedProperties).size !== item.supportedProperties.length ||
      item.supportedProperties.some((property) => typeof property !== "string")) {
      fail("Proposal element mappings contain invalid fields.");
    }

    const candidate = candidates.get(item.elementId);
    if (!candidate ||
      candidate.elementType !== item.elementType ||
      candidate.text !== item.text ||
      JSON.stringify(candidate.geometry) !== JSON.stringify(geometry) ||
      item.supportedProperties.some((property) => !candidate.supportedProperties.includes(property as keyof EditableElement)) ||
      item.relevance !== candidate.relevance || item.confidence !== candidate.confidence) {
      fail("A proposal mapping references an unsupported editor candidate.");
    }
    seen.add(item.elementId);
    return {
      issueId: item.issueId,
      elementId: item.elementId,
      elementLabel: item.elementLabel,
      elementType: item.elementType as EditorElementMatch["elementType"],
      ...(item.text === undefined ? {} : { text: item.text }),
      geometry: {
        x: geometry.x as number,
        y: geometry.y as number,
        width: geometry.width as number,
        height: geometry.height as number,
      },
      relevance: item.relevance,
      confidence: item.confidence as EditorElementMatch["confidence"],
      reason: item.reason,
      evidenceRelationship: item.evidenceRelationship,
      supportedProperties: [...item.supportedProperties] as (keyof EditableElement)[],
    };
  });
}

function validateChange(
  value: unknown,
  index: number,
  existingElements: Map<string, EditableElement>,
): RedesignProposal["changes"][number] {
  if (!isRecord(value) || Object.keys(value).some((key) => !changeKeys.has(key)) ||
    !isString(value.id, 160) || !isString(value.elementId, 160)) {
    fail(`Proposal change ${index + 1} has invalid identifiers.`);
  }
  if (value.operation !== "add" && value.operation !== "update" && value.operation !== "remove") {
    fail(`Proposal change ${index + 1} uses an unsupported operation.`);
  }
  if (!isString(value.reason, 1000)) fail(`Proposal change ${index + 1} requires a reason.`);
  if (!Array.isArray(value.changedProperties) ||
    (value.operation !== "remove" && value.changedProperties.length === 0) ||
    (value.operation === "remove" && value.changedProperties.length !== 0) ||
    new Set(value.changedProperties).size !== value.changedProperties.length ||
    value.changedProperties.some((property) => typeof property !== "string" || !changeableKeys.has(property as keyof EditableElement))) {
    fail(`Proposal change ${index + 1} contains an unsupported property.`);
  }

  const changedProperties = value.changedProperties as (keyof EditableElement)[];
  const targetExists = existingElements.has(value.elementId);
  if (value.operation === "add") {
    if (targetExists || !isRecord(value.after) || value.after.id !== value.elementId || value.before !== undefined) {
      fail(`Proposal change ${index + 1} has an invalid add operation.`);
    }
    validateElement(value.after, false);
    const afterKeys = Object.keys(value.after).filter((key) => key !== "id" && key !== "type");
    if (afterKeys.length !== changedProperties.length || afterKeys.some((key) => !changedProperties.includes(key as keyof EditableElement))) {
      fail(`Proposal change ${index + 1} properties do not match the added element.`);
    }
    existingElements.set(value.elementId, value.after as unknown as EditableElement);
  } else {
    if (!targetExists) fail(`Proposal change ${index + 1} references an editor element that no longer exists.`);
    if (value.operation === "update") {
      const after = value.after;
      if (!isRecord(after)) fail(`Proposal change ${index + 1} requires updated values.`);
      validateElement(after, true);
      const afterKeys = Object.keys(after);
      if (afterKeys.length !== changedProperties.length || afterKeys.some((key) => !changedProperties.includes(key as keyof EditableElement))) {
        fail(`Proposal change ${index + 1} properties do not match its updated values.`);
      }
    } else if (value.after !== undefined) {
      fail(`Proposal change ${index + 1} has an invalid remove operation.`);
    }
    if (value.before !== undefined) {
      const before = value.before;
      if (!isRecord(before)) fail(`Proposal change ${index + 1} contains invalid before values.`);
      validateElement(before, true);
    }
  }

  return {
    id: value.id,
    operation: value.operation,
    elementId: value.elementId,
    ...(value.before !== undefined ? { before: value.before as unknown as Partial<EditableElement> } : {}),
    ...(value.after !== undefined ? { after: value.after as unknown as Partial<EditableElement> } : {}),
    changedProperties,
    reason: value.reason,
  };
}

function validateElement(value: Record<string, unknown>, partial: boolean): void {
  for (const [key, property] of Object.entries(value)) {
    if (!elementKeys.has(key as keyof EditableElement)) fail(`Unsupported editor property: ${key}.`);
    if (key === "id") {
      if (!isString(property, 160)) fail("Editor element ID is invalid.");
    } else if (key === "type") {
      if (!elementTypes.includes(property as (typeof elementTypes)[number])) fail("Editor element type is invalid.");
    } else if (key === "alignment") {
      if (!alignments.includes(property as (typeof alignments)[number])) fail("Editor alignment is invalid.");
    } else if (key === "text") {
      if (typeof property !== "string" || property.length > 2000) fail("Editor text value is invalid.");
    } else if (key === "color" || key === "backgroundColor") {
      if (typeof property !== "string" || property.length > 64 ||
        !(/^(#[0-9a-f]{3,8}|transparent|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\))$/i).test(property)) {
        fail("Editor color value is invalid.");
      }
    } else if (key === "figmaNodeId") {
      if (property !== undefined && (typeof property !== "string" || property.trim().length === 0 || property.length > 128)) {
        fail("Editor Figma node ID is invalid.");
      }
    } else if (typeof property !== "number" || !Number.isFinite(property)) {
      fail(`Editor numeric property ${key} is invalid.`);
    } else if ((key === "width" || key === "height") && (property < 1 || property > 20000)) {
      fail(`Editor dimension ${key} is out of range.`);
    } else if ((key === "x" || key === "y") && Math.abs(property) > 20000) {
      fail(`Editor position ${key} is out of range.`);
    } else if ((key === "fontSize" && (property < 1 || property > 200)) ||
      (key === "fontWeight" && (property < 100 || property > 900)) ||
      (["padding", "margin", "borderRadius"].includes(key) && (property < 0 || property > 2000))) {
      fail(`Editor style property ${key} is out of range.`);
    }
  }

  if (!partial && (!isString(value.id, 160) ||
    !elementTypes.includes(value.type as (typeof elementTypes)[number]) ||
    !isFiniteNumber(value.x) || !isFiniteNumber(value.y) ||
    !isFiniteNumber(value.width) || !isFiniteNumber(value.height))) {
    fail("Added editor element is missing required fields.");
  }
}

function stringArray(value: unknown, fieldName: string, maximum: number): string[] {
  if (!Array.isArray(value) || value.length > maximum ||
    value.some((item) => typeof item !== "string" || !isString(item, 500))) {
    fail(`${fieldName} must be a list of valid strings.`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maximum;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function fail(message: string): never {
  throw new RedesignResponseValidationError(message);
}
