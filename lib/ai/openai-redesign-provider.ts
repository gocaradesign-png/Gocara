import "server-only";

import { randomUUID } from "node:crypto";
import {
  RedesignResponseValidationError,
  validateRedesignVariations,
} from "@/lib/ai/redesign-response-validator";
import {
  RedesignProviderError,
  RedesignProviderResponseError,
  type RedesignProvider,
  type RedesignProviderRequest,
} from "@/lib/ai/redesign-provider";
import { getRedesignResponseJsonSchema, getRedesignSystemPrompt, getRedesignUserPrompt } from "@/lib/ai/redesign-prompt";
import type { EditorElementMatch, RedesignProposal, RedesignVariationStyle } from "@/lib/domain";

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
const REQUEST_TIMEOUT_MS = 45_000;
const modelVariationFields = new Set([
  "style",
  "title",
  "summary",
  "rationale",
  "expectedBenefit",
  "affectedRegions",
  "selectedElements",
  "changes",
  "confidence",
  "limitations",
]);
const modelChangeFields = new Set(["elementId", "property", "value", "reason"]);
const modelSelectionFields = new Set(["elementId", "reason", "evidenceRelationship"]);
const variationStyles: readonly RedesignVariationStyle[] = ["conservative", "balanced", "strong"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStructuredOutput(value: unknown): string {
  if (!isRecord(value) || value.status !== "completed" || !Array.isArray(value.output)) {
    throw new RedesignProviderResponseError();
  }

  const parts: string[] = [];
  for (const item of value.output) {
    if (!isRecord(item) || item.type !== "message" || item.role !== "assistant" || !Array.isArray(item.content)) {
      continue;
    }
    for (const part of item.content) {
      if (!isRecord(part)) continue;
      if (part.type === "refusal") throw new RedesignProviderResponseError();
      if (part.type === "output_text" && typeof part.text === "string") parts.push(part.text);
    }
  }
  if (parts.length !== 1) throw new RedesignProviderResponseError();
  return parts[0];
}

function normalizeModelVariation(value: unknown, request: RedesignProviderRequest): unknown {
  if (!isRecord(value) || Object.keys(value).some((key) => !modelVariationFields.has(key)) ||
    !variationStyles.includes(value.style as RedesignVariationStyle) ||
    !Array.isArray(value.selectedElements) || value.selectedElements.length > 5 ||
    !Array.isArray(value.changes) || value.changes.length > 30) {
    throw new RedesignResponseValidationError("The model variation structure is invalid.");
  }

  const candidates = new Map(request.editorElementMatches.map((match) => [match.elementId, match]));
  const elements = new Map((request.currentEditorDocument?.elements ?? []).map((element) => [element.id, element]));
  const selected = new Map<string, EditorElementMatch>();
  for (const selection of value.selectedElements) {
    if (!isRecord(selection) || Object.keys(selection).some((key) => !modelSelectionFields.has(key)) ||
      typeof selection.elementId !== "string" ||
      typeof selection.reason !== "string" || typeof selection.evidenceRelationship !== "string" ||
      selection.reason.trim().length === 0 || selection.reason.length > 600 ||
      selection.evidenceRelationship.trim().length === 0 || selection.evidenceRelationship.length > 600 ||
      selected.has(selection.elementId)) {
      throw new RedesignResponseValidationError("The model selected an invalid editor candidate.");
    }
    const candidate = candidates.get(selection.elementId);
    if (!candidate) throw new RedesignResponseValidationError("The model selected an unknown editor candidate.");
    selected.set(selection.elementId, {
      ...candidate,
      reason: selection.reason,
      evidenceRelationship: selection.evidenceRelationship,
    });
  }

  const touchedProperties = new Set<string>();
  const proposalId = `openai-proposal-${randomUUID()}`;
  const changes = value.changes.map((change, index) => {
    if (!isRecord(change) || Object.keys(change).some((key) => !modelChangeFields.has(key))) {
      throw new RedesignResponseValidationError("The model proposed an invalid editor change.");
    }
    const { elementId, property, value: proposedValue, reason } = change;
    const candidateMatch = typeof elementId === "string" ? selected.get(elementId) : undefined;
    const supportedProperty = typeof property === "string"
      ? candidateMatch?.supportedProperties.find((candidate) => candidate === property)
      : undefined;
    if (typeof elementId !== "string" || !elements.has(elementId) || !selected.has(elementId) ||
      !supportedProperty ||
      (typeof proposedValue !== "string" && typeof proposedValue !== "number") ||
      typeof reason !== "string" || reason.trim().length === 0 || reason.length > 1000) {
      throw new RedesignResponseValidationError("The model proposed an unsupported editor change.");
    }

    const key = `${elementId}:${property}`;
    if (touchedProperties.has(key)) {
      throw new RedesignResponseValidationError("The model proposed a duplicate editor change.");
    }
    touchedProperties.add(key);

    const element = elements.get(elementId);
    if (!element) throw new RedesignResponseValidationError("The model referenced an unknown editor element.");
    const beforeValue = element[supportedProperty];
    if (beforeValue === undefined) {
      throw new RedesignResponseValidationError("The model proposed a property missing from the editor element.");
    }

    return {
      id: `${proposalId}-change-${index + 1}`,
      operation: "update" as const,
      elementId,
      before: { [supportedProperty]: beforeValue },
      after: { [supportedProperty]: proposedValue },
      changedProperties: [supportedProperty],
      reason,
    };
  });

  return {
    id: proposalId,
    variationId: `openai-variation-${value.style}-${randomUUID()}`,
    variationStyle: value.style,
    projectId: request.projectId,
    designInputId: request.designInputId,
    sourceIssueIds: [...request.sourceIssueIds],
    title: value.title,
    summary: value.summary,
    rationale: value.rationale,
    expectedBenefit: value.expectedBenefit,
    affectedRegions: value.affectedRegions,
    elementMatches: [...selected.values()],
    affectedElementIds: [...new Set(changes.map((change) => change.elementId))],
    changes,
    confidence: value.confidence,
    status: "pending_review",
    limitations: value.limitations,
    createdAt: new Date().toISOString(),
  };
}

function normalizeModelVariations(value: unknown, request: RedesignProviderRequest): unknown[] {
  if (!isRecord(value) || Object.keys(value).some((key) => key !== "variations") ||
    !Array.isArray(value.variations) || value.variations.length < 1 || value.variations.length > 3) {
    throw new RedesignProviderResponseError();
  }
  const normalized: unknown[] = [];
  for (const variation of value.variations) {
    try {
      normalized.push(normalizeModelVariation(variation, request));
    } catch (error) {
      if (!(error instanceof RedesignResponseValidationError)) throw error;
    }
  }
  if (normalized.length === 0) throw new RedesignProviderResponseError();
  return normalized;
}

export class OpenAiRedesignProvider implements RedesignProvider {
  readonly id = "openai-redesign";
  readonly name = "Real OpenAI Vision AI Proposal";
  readonly capabilities = {
    kind: "vision" as const,
    supportsVision: true,
    supportsStructuredChanges: true,
  };

  constructor(
    private readonly apiKey: string,
    private readonly model = DEFAULT_OPENAI_MODEL,
    private readonly fetcher: typeof fetch = fetch,
    private readonly timeoutMs = REQUEST_TIMEOUT_MS,
  ) {}

  async propose(request: RedesignProviderRequest): Promise<RedesignProposal> {
    const variations = await this.proposeVariations(request);
    return variations[0];
  }

  async proposeVariations(request: RedesignProviderRequest): Promise<RedesignProposal[]> {
    if (!this.apiKey.trim()) {
      throw new RedesignProviderError("OpenAI is configured for redesign but no API key is available.", 503);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetcher(OPENAI_RESPONSES_URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          instructions: getRedesignSystemPrompt(),
          input: [{
            role: "user",
            content: [
              { type: "input_text", text: getRedesignUserPrompt(request) },
              { type: "input_image", image_url: imageToDataUrl(request), detail: "high" },
            ],
          }],
          text: {
            format: {
              type: "json_schema",
              name: "gocara_redesign_proposal",
              strict: true,
              schema: getRedesignResponseJsonSchema(),
            },
          },
          max_output_tokens: 8_000,
          store: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok) throw new RedesignProviderError("The redesign provider is unavailable.", 502);

      let envelope: unknown;
      try {
        envelope = await response.json();
      } catch {
        if (controller.signal.aborted) throw new RedesignProviderError("The redesign provider timed out.", 504);
        throw new RedesignProviderResponseError();
      }

      let modelVariations: unknown;
      try {
        modelVariations = JSON.parse(readStructuredOutput(envelope));
      } catch (error) {
        if (error instanceof RedesignProviderResponseError) throw error;
        throw new RedesignProviderResponseError();
      }

      const normalized = normalizeModelVariations(modelVariations, request);
      try {
        return validateRedesignVariations(normalized, request);
      } catch (error) {
        if (error instanceof RedesignResponseValidationError) throw new RedesignProviderResponseError();
        throw error;
      }
    } catch (error) {
      if (error instanceof RedesignProviderError || error instanceof RedesignProviderResponseError) throw error;
      if (error instanceof RedesignResponseValidationError) throw new RedesignProviderResponseError();
      if (controller.signal.aborted) throw new RedesignProviderError("The redesign provider timed out.", 504);
      throw new RedesignProviderError("The redesign provider could not complete the proposal.", 502);
    } finally {
      clearTimeout(timeout);
    }
  }
}

function imageToDataUrl(request: RedesignProviderRequest): string {
  const base64 = Buffer.from(request.image.bytes).toString("base64");
  return `data:${request.image.mimeType};base64,${base64}`;
}
