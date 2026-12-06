import "server-only";

import { randomUUID } from "node:crypto";
import { AuditResponseValidationError, validateAuditResponse } from "@/lib/ai/audit-response-validator";
import { getAuditResponseJsonSchema, getAuditSystemPrompt, getAuditUserPrompt } from "@/lib/ai/audit-prompt";
import { reconcileAiAuditWithLayerA } from "@/lib/audit/dual-axis-engine";
import {
  AiProviderUnavailableError,
  type AiProvider,
  type AuditImage,
  type AuditRequest,
  type AuditResponse,
} from "@/lib/ai/provider";

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
const REQUEST_TIMEOUT_MS = 45_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getStructuredOutput(value: unknown): string {
  if (!isRecord(value)) {
    throw new AuditResponseValidationError("The vision provider returned malformed response data.");
  }
  const envelope = value;
  if (envelope.status !== "completed" || !Array.isArray(envelope.output)) {
    throw new AuditResponseValidationError("The vision provider did not complete a valid audit response.");
  }

  const textParts: string[] = [];
  for (const item of envelope.output) {
    if (!isRecord(item) || item.type !== "message" || item.role !== "assistant" || !Array.isArray(item.content)) {
      continue;
    }
    for (const part of item.content) {
      if (!isRecord(part)) continue;
      if (part.type === "refusal") {
        throw new AuditResponseValidationError("The vision provider refused the audit request.");
      }
      if (part.type === "output_text" && typeof part.text === "string") {
        textParts.push(part.text);
      }
    }
  }

  if (textParts.length !== 1) {
    throw new AuditResponseValidationError("The vision provider returned malformed structured output.");
  }
  return textParts[0];
}

function normalizeAuditOutput(value: unknown, request: AuditRequest, providerId: string): unknown {
  if (!isRecord(value) || !isRecord(value.audit) || !Array.isArray(value.issues) ||
    !Array.isArray(value.recommendations) || value.issues.length > 8 ||
    value.recommendations.length > 8 || value.issues.length !== value.recommendations.length) {
    throw new AuditResponseValidationError("The vision provider returned an incomplete audit.");
  }

  const auditId = `audit-${randomUUID()}`;
  const timestamp = new Date().toISOString();
  const issueIdMap = new Map<string, string>();
  const issueIds = value.issues.map((issue, index) => {
    if (!isRecord(issue) || typeof issue.id !== "string" || !issue.id.trim() || issue.id.length > 200 ||
      issueIdMap.has(issue.id)) {
      throw new AuditResponseValidationError("The vision provider returned invalid issue references.");
    }
    const id = `${auditId}-issue-${index + 1}`;
    issueIdMap.set(issue.id, id);
    return id;
  });

  const recommendationIds = value.recommendations.map((recommendation, index) => {
    if (!isRecord(recommendation)) {
      throw new AuditResponseValidationError("The vision provider returned an invalid recommendation.");
    }
    return `${auditId}-recommendation-${index + 1}`;
  });

  const issues = value.issues.map((issue, index) => {
    if (!isRecord(issue)) {
      throw new AuditResponseValidationError("The vision provider returned an invalid issue.");
    }
    return {
      id: issueIds[index],
      auditId,
      category: issue.category,
      severity: issue.severity,
      title: issue.title,
      summary: issue.summary,
      problem: issue.problem,
      whyItMatters: issue.whyItMatters,
      evidence: issue.evidence,
      createdAt: timestamp,
    };
  });

  const recommendations = value.recommendations.map((recommendation, index) => {
    if (!isRecord(recommendation)) {
      throw new AuditResponseValidationError("The vision provider returned an invalid recommendation.");
    }
    const sourceIssueId = recommendation.issueId;
    return {
      id: recommendationIds[index],
      issueId: typeof sourceIssueId === "string" ? issueIdMap.get(sourceIssueId) ?? sourceIssueId : sourceIssueId,
      title: recommendation.title,
      rationale: recommendation.rationale,
      suggestedAction: recommendation.suggestedAction,
      priority: recommendation.priority,
    };
  });

  const inputIds = request.inputs.map((input) => input.id);
  return {
    audit: {
      id: auditId,
      projectId: request.projectId,
      inputIds,
      status: "complete",
      score: value.audit.score,
      issueIds,
      recommendationIds,
      provider: providerId,
      createdAt: timestamp,
      completedAt: timestamp,
    },
    score: value.score,
    issues,
    recommendations,
  };
}

export class VisionAuditProvider implements AiProvider {
  readonly id = "openai";
  readonly capabilities = { kind: "vision" as const, supportsVision: true };

  constructor(
    private readonly apiKey: string,
    private readonly model = DEFAULT_OPENAI_MODEL,
    private readonly fetcher: typeof fetch = fetch,
    private readonly timeoutMs = REQUEST_TIMEOUT_MS,
  ) {}

  preparePrompt(request: AuditRequest) {
    return {
      system: getAuditSystemPrompt(),
      user: getAuditUserPrompt({
        projectId: request.projectId,
        fileName: request.image.fileName,
        inputIds: request.inputs.map((input) => input.id),
        evidenceSnapshot: request.evidenceSnapshot,
      }),
    };
  }

  async audit(request: AuditRequest): Promise<AuditResponse> {
    if (!this.apiKey.trim()) {
      throw new AiProviderUnavailableError("OpenAI is not configured.");
    }

    const prompt = this.preparePrompt(request);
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
          instructions: prompt.system,
          input: [{
            role: "user",
            content: [
              { type: "input_text", text: prompt.user },
              { type: "input_image", image_url: imageToDataUrl(request.image), detail: "high" },
            ],
          }],
          text: {
            format: {
              type: "json_schema",
              name: "gocara_audit",
              strict: true,
              schema: getAuditResponseJsonSchema(),
            },
          },
          max_output_tokens: 8_000,
          store: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new AiProviderUnavailableError("The vision provider request failed.");
      }

      let envelope: unknown;
      try {
        envelope = await response.json();
      } catch {
        if (controller.signal.aborted) {
          throw new AiProviderUnavailableError("The vision provider request timed out.");
        }
        throw new AuditResponseValidationError("The vision provider returned malformed response data.");
      }

      const outputText = getStructuredOutput(envelope);
      let modelOutput: unknown;
      try {
        modelOutput = JSON.parse(outputText);
      } catch {
        throw new AuditResponseValidationError("The vision provider returned invalid JSON.");
      }

      const normalizedOutput = normalizeAuditOutput(modelOutput, request, this.id);
      const validated = validateAuditResponse(normalizedOutput, {
        projectId: request.projectId,
        inputIds: request.inputs.map((input) => input.id),
      });

      if (request.evidenceSnapshot) {
        const reconciled = reconcileAiAuditWithLayerA({
          auditId: validated.audit.id,
          projectId: request.projectId,
          inputIds: request.inputs.map((input) => input.id),
          providerId: this.id,
          aiIssues: validated.issues,
          aiRecommendations: validated.recommendations,
          snapshot: request.evidenceSnapshot,
          createdAt: validated.audit.createdAt,
        });
        return {
          audit: reconciled.audit,
          score: reconciled.score,
          issues: reconciled.issues,
          recommendations: reconciled.recommendations,
        };
      }
      return validated;
    } catch (error) {
      if (error instanceof AuditResponseValidationError || error instanceof AiProviderUnavailableError) {
        throw error;
      }
      if (controller.signal.aborted) {
        throw new AiProviderUnavailableError("The vision provider request timed out.");
      }
      throw new AiProviderUnavailableError("The vision provider could not complete the audit.");
    } finally {
      clearTimeout(timeout);
    }
  }

  async improve(): Promise<never> {
    throw new AiProviderUnavailableError("AI improvements are not configured.");
  }
}

export function imageToBase64(image: AuditImage): string {
  return Buffer.from(image.bytes).toString("base64");
}

export function imageToDataUrl(image: AuditImage): string {
  return `data:${image.mimeType};base64,${imageToBase64(image)}`;
}
