import type { DesignRecommendationSet } from "../domain/design-recommendation.ts";
import {
  DeterministicDesignDirectionProvider,
  type DesignRecommendationProvider,
  type DesignRecommendationProviderInput,
} from "./design-recommendation-provider.ts";

export interface DesignAdvisorEnrichmentClient {
  enrich(
    deterministicResult: DesignRecommendationSet,
  ): Promise<Partial<Pick<DesignRecommendationSet, "whyThisDirection" | "strengths" | "avoid" | "advisorRationale">> | null>;
}

const HEX_PATTERN = /#[0-9a-f]{3,8}\b/gi;

function extractAllowedHexes(set: DesignRecommendationSet): Set<string> {
  const allowed = new Set<string>();
  const addHex = (val?: string) => {
    if (val && /^#[0-9a-f]{3,8}$/i.test(val)) {
      allowed.add(val.toUpperCase());
    }
  };
  addHex(set.currentProfile.canvasBackgroundHex);
  addHex(set.currentProfile.surfaceColorHex);
  addHex(set.currentProfile.primaryTextColorHex);
  addHex(set.currentProfile.accentColorHex);
  for (const c of set.currentProfile.dominantColors) addHex(c.hex);

  const pal = set.recommendedVisualSystem.palette;
  addHex(pal.background);
  addHex(pal.surface);
  addHex(pal.textPrimary);
  addHex(pal.textSecondary);
  addHex(pal.primaryAccent);
  addHex(pal.primaryAccentText);
  addHex(pal.secondaryAccent);
  addHex(pal.borderSubtle);

  for (const alt of set.alternatives ?? []) {
    addHex(alt.palette.background);
    addHex(alt.palette.surface);
    addHex(alt.palette.textPrimary);
    addHex(alt.palette.primaryAccent);
  }
  return allowed;
}

function containsOnlyAllowedHexes(text: string, allowed: Set<string>): boolean {
  const matches = text.match(HEX_PATTERN);
  if (!matches) return true;
  return matches.every((hex) => allowed.has(hex.toUpperCase()));
}

function containsScoreClaim(text: string): boolean {
  return /\b(score\s*(will|jumps?|increases?|boosts?)|[0-9]{2,3}\s*\/\s*100|\+[0-9]+\s*pts?)\b/i.test(text);
}

/**
 * Validates AI-enriched copy so it cannot invent colors, alter metrics, or claim score improvements.
 */
export function validateAiAdvisorEnrichment(
  base: DesignRecommendationSet,
  candidate: unknown,
): Partial<Pick<DesignRecommendationSet, "whyThisDirection" | "strengths" | "avoid" | "advisorRationale">> | null {
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
    return null;
  }

  const raw = candidate as Record<string, unknown>;
  const allowedHexes = extractAllowedHexes(base);
  const out: Partial<
    Pick<DesignRecommendationSet, "whyThisDirection" | "strengths" | "avoid" | "advisorRationale">
  > = {};

  if (typeof raw.whyThisDirection === "string") {
    const trimmed = raw.whyThisDirection.trim();
    if (
      trimmed.length >= 16 &&
      trimmed.length <= 420 &&
      containsOnlyAllowedHexes(trimmed, allowedHexes) &&
      !containsScoreClaim(trimmed)
    ) {
      out.whyThisDirection = trimmed;
    }
  }

  if (Array.isArray(raw.strengths)) {
    const validItems = raw.strengths
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(
        (item) =>
          item.length >= 8 &&
          item.length <= 200 &&
          containsOnlyAllowedHexes(item, allowedHexes) &&
          !containsScoreClaim(item),
      )
      .slice(0, 5);
    if (validItems.length >= 2) {
      out.strengths = validItems;
    }
  }

  if (Array.isArray(raw.avoid)) {
    const validItems = raw.avoid
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(
        (item) =>
          item.length >= 8 &&
          item.length <= 200 &&
          containsOnlyAllowedHexes(item, allowedHexes) &&
          !containsScoreClaim(item),
      )
      .slice(0, 5);
    if (validItems.length >= 2) {
      out.avoid = validItems;
    }
  }

  if (typeof raw.advisorRationale === "object" && raw.advisorRationale !== null) {
    const br = raw.advisorRationale as Record<string, unknown>;
    if (
      typeof br.observation === "string" &&
      typeof br.whyItMatters === "string" &&
      typeof br.recommendedDirection === "string" &&
      typeof br.expectedEffect === "string"
    ) {
      const fields = [br.observation, br.whyItMatters, br.recommendedDirection, br.expectedEffect].map((s) =>
        s.trim(),
      );
      const validAll = fields.every(
        (f) =>
          f.length >= 10 &&
          f.length <= 260 &&
          containsOnlyAllowedHexes(f, allowedHexes) &&
          !containsScoreClaim(f),
      );
      if (validAll) {
        out.advisorRationale = {
          observation: fields[0]!,
          whyItMatters: fields[1]!,
          recommendedDirection: fields[2]!,
          expectedEffect: fields[3]!,
        };
      }
    }
  }

  return Object.keys(out).length > 0 ? out : null;
}

export class OpenAiDesignAdvisorEnrichmentClient implements DesignAdvisorEnrichmentClient {
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = "gpt-4.1-mini") {
    this.apiKey = apiKey;
    this.model = model;
  }

  async enrich(
    deterministicResult: DesignRecommendationSet,
  ): Promise<Partial<Pick<DesignRecommendationSet, "whyThisDirection" | "strengths" | "avoid" | "advisorRationale">> | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);

    try {
      const response = await fetch("https://api.openai.com/v1/responses", {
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
                "You are Gocara's Design Advisor. Refine only the prose explanations for the provided deterministic design profile. Never invent hex colors, metrics, elements, scores, or issues not present in the input JSON. Return strict JSON with optional keys: whyThisDirection, strengths (array), avoid (array), advisorRationale ({observation, whyItMatters, recommendedDirection, expectedEffect}).",
            },
            {
              role: "user",
              content: JSON.stringify({
                archetype: deterministicResult.archetypeLabel,
                confidence: deterministicResult.archetypeConfidence,
                palette: deterministicResult.recommendedVisualSystem.palette.rolesSummary,
                allowedHexes: Array.from(extractAllowedHexes(deterministicResult)),
                designGoals: deterministicResult.designGoals,
                strengths: deterministicResult.strengths,
                avoid: deterministicResult.avoid,
                whyThisDirection: deterministicResult.whyThisDirection,
                advisorRationale: deterministicResult.advisorRationale,
              }),
            },
          ],
          text: {
            format: { type: "json_object" },
          },
        }),
      });

      if (!response.ok) return null;
      const body = (await response.json()) as {
        output?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string }>;
        }>;
      };
      const text = body.output
        ?.find((o) => o.type === "message")
        ?.content?.find((c) => c.type === "output_text")?.text;
      if (!text) return null;

      return validateAiAdvisorEnrichment(deterministicResult, JSON.parse(text));
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Pipeline:
 * Deterministic Profile -> Deterministic Archetype -> Deterministic Visual System
 * -> Optional AI Explanation Enrichment -> Strict Validator -> Advisor Set
 */
export class HybridDesignAdvisorProvider implements DesignRecommendationProvider {
  readonly id: string;
  readonly mode: "deterministic" | "hybrid-ai-enriched";
  private readonly deterministic = new DeterministicDesignDirectionProvider();
  private readonly enrichmentClient?: DesignAdvisorEnrichmentClient;

  constructor(enrichmentClient?: DesignAdvisorEnrichmentClient) {
    this.enrichmentClient = enrichmentClient;
    this.mode = enrichmentClient ? "hybrid-ai-enriched" : "deterministic";
    this.id = enrichmentClient ? "hybrid-design-advisor" : this.deterministic.id;
  }

  async recommend(input: DesignRecommendationProviderInput): Promise<DesignRecommendationSet> {
    const base = await this.deterministic.recommend(input);
    if (!this.enrichmentClient) {
      return base;
    }

    const enriched = await this.enrichmentClient.enrich(base).catch(() => null);
    const validated = enriched ? validateAiAdvisorEnrichment(base, enriched) : null;
    if (!validated) {
      return {
        ...base,
        provider: {
          id: this.deterministic.id,
          mode: "deterministic",
        },
      };
    }

    return {
      ...base,
      ...(validated.whyThisDirection ? { whyThisDirection: validated.whyThisDirection } : {}),
      ...(validated.strengths ? { strengths: validated.strengths } : {}),
      ...(validated.avoid ? { avoid: validated.avoid } : {}),
      ...(validated.advisorRationale ? { advisorRationale: validated.advisorRationale } : {}),
      provider: {
        id: this.id,
        mode: "hybrid-ai-enriched",
      },
    };
  }
}
