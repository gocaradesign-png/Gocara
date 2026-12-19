import type {
  AiVisualRedesignPlanResult,
  AiVisualRedesignRequest,
  ProposedAiRedesignChange,
} from "../domain/ai-visual-redesign.ts";
import {
  compileDeterministicFallbackProposals,
  planAiVisualRedesign,
} from "./ai-visual-redesign-planner.ts";

export interface AiVisualRedesignProvider {
  readonly id: string;
  readonly mode: "openai-structured" | "deterministic-fallback";
  planRedesign(request: AiVisualRedesignRequest): Promise<AiVisualRedesignPlanResult>;
}

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_REDESIGN_MODEL = "gpt-4.1-mini";
const REQUEST_TIMEOUT_MS = 14_000;

export class DeterministicVisualRedesignPlannerProvider implements AiVisualRedesignProvider {
  readonly id = "deterministic-visual-redesign-planner";
  readonly mode = "deterministic-fallback" as const;

  async planRedesign(request: AiVisualRedesignRequest): Promise<AiVisualRedesignPlanResult> {
    const fallbackProposals = compileDeterministicFallbackProposals(request);
    return planAiVisualRedesign({
      request,
      rawProposals: fallbackProposals,
      providerMeta: {
        id: this.id,
        mode: this.mode,
        usedFallback: true,
      },
    });
  }
}

export class OpenAiVisualRedesignPlannerProvider implements AiVisualRedesignProvider {
  readonly id = "openai-visual-redesign-planner";
  readonly mode = "openai-structured" as const;
  private readonly deterministicFallback = new DeterministicVisualRedesignPlannerProvider();
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;

  constructor(
    apiKey: string,
    model = DEFAULT_REDESIGN_MODEL,
    fetcher: typeof fetch = fetch,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ) {
    this.apiKey = apiKey;
    this.model = model;
    this.fetcher = fetcher;
    this.timeoutMs = timeoutMs;
  }

  async planRedesign(request: AiVisualRedesignRequest): Promise<AiVisualRedesignPlanResult> {
    if (!this.apiKey.trim()) {
      return this.deterministicFallback.planRedesign(request);
    }

    // Cost & payload control: compact structured summary only (never raw screenshots or heavy HTML)
    const compactPayload = {
      inputType: request.inputType,
      pageMetadata: request.pageMetadata,
      selectedDirection: request.selectedDirection,
      selectedVisualSystem: {
        id: request.selectedVisualSystem.id,
        visualDirection: request.selectedVisualSystem.visualDirection,
        palette: {
          background: request.selectedVisualSystem.palette.background,
          surface: request.selectedVisualSystem.palette.surface,
          textPrimary: request.selectedVisualSystem.palette.textPrimary,
          textSecondary: request.selectedVisualSystem.palette.textSecondary,
          primaryAccent: request.selectedVisualSystem.palette.primaryAccent,
          primaryAccentText: request.selectedVisualSystem.palette.primaryAccentText,
          borderSubtle: request.selectedVisualSystem.palette.borderSubtle,
          rolesSummary: request.selectedVisualSystem.palette.rolesSummary,
        },
        typography: request.selectedVisualSystem.typography,
        components: request.selectedVisualSystem.components,
      },
      designGoals: request.designGoals.slice(0, 4),
      accessibilityConstraints: request.accessibilityConstraints,
      issues: request.issues.slice(0, 20).map((issue) => ({
        id: issue.id,
        category: issue.category,
        severity: issue.severity,
        title: issue.title,
        targetElementId: issue.evidence?.elementId,
      })),
      appliedLockedFixes: request.existingFixes
        .filter((f) => f.applied || f.status === "fixed" || f.status === "validated")
        .map((f) => ({ id: f.id, elementId: f.targetElementId, patch: f.patch })),
      canvasBackgroundColor: request.document.backgroundColor,
      elements: request.document.elements.slice(0, 90).map((el) => ({
        id: el.id,
        type: el.type,
        role: request.document.reconstruction?.elementRoles?.[el.id],
        text: el.text?.slice(0, 60),
        width: el.width,
        height: el.height,
        fontSize: el.fontSize,
        fontWeight: el.fontWeight,
        color: el.color,
        backgroundColor: el.backgroundColor,
        borderRadius: el.borderRadius,
        padding: el.padding,
      })),
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetcher(OPENAI_RESPONSES_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          input: [
            {
              role: "system",
              content:
                "You are Gocara's structured AI Visual Redesign Planner. Propose ONLY structured JSON changes inside { changes: [...] }. Each change must use an exact elementId from elements (or 'document-canvas' for backgroundColor only), allowed properties (backgroundColor, color, borderColor, fontSize, fontWeight, borderRadius, padding, height, alignment), colors strictly from the selectedVisualSystem.palette, >=4.5:1 WCAG contrast, >=44px interactive heights, and never modify images, logos, text copy, or appliedLockedFixes. Categories: color, typography, spacing, component, layout, hierarchy, accessibility, branding.",
            },
            {
              role: "user",
              content: JSON.stringify(compactPayload),
            },
          ],
          text: {
            format: { type: "json_object" },
          },
          max_output_tokens: 3_500,
        }),
      });

      if (!response.ok) {
        const fallback = await this.deterministicFallback.planRedesign(request);
        return {
          ...fallback,
          provider: {
            ...fallback.provider,
            warningMessage: "Some AI suggestions could not be safely applied.",
          },
        };
      }

      const envelope = (await response.json()) as {
        output?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string }>;
        }>;
      };
      const rawText = envelope.output
        ?.find((o) => o.type === "message")
        ?.content?.find((c) => c.type === "output_text")?.text;
      if (!rawText) {
        const fallback = await this.deterministicFallback.planRedesign(request);
        return {
          ...fallback,
          provider: {
            ...fallback.provider,
            warningMessage: "Some AI suggestions could not be safely applied.",
          },
        };
      }

      const parsed = JSON.parse(rawText) as { changes?: ProposedAiRedesignChange[] };
      if (!parsed || !Array.isArray(parsed.changes)) {
        const fallback = await this.deterministicFallback.planRedesign(request);
        return {
          ...fallback,
          provider: {
            ...fallback.provider,
            warningMessage: "Some AI suggestions could not be safely applied.",
          },
        };
      }

      const planned = planAiVisualRedesign({
        request,
        rawProposals: parsed.changes.slice(0, 80),
        providerMeta: {
          id: this.id,
          mode: "openai-structured",
          usedFallback: false,
        },
      });

      if (planned.acceptedChanges.length === 0) {
        const fallback = await this.deterministicFallback.planRedesign(request);
        return {
          ...fallback,
          rejectedChanges: planned.rejectedChanges,
          provider: {
            ...fallback.provider,
            warningMessage: "Some AI suggestions could not be safely applied.",
          },
        };
      }

      return planned;
    } catch {
      const fallback = await this.deterministicFallback.planRedesign(request);
      return {
        ...fallback,
        provider: {
          ...fallback.provider,
          warningMessage: "Some AI suggestions could not be safely applied.",
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
