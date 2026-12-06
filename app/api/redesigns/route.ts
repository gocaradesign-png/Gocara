import { NextResponse } from "next/server";
import {
  auditCategoryLabels,
  MAX_SCREENSHOT_BYTES,
  type AuditCategory,
  type AuditIssue,
  type ImprovementPlan,
  type IssueSeverity,
  type RedesignRequest,
} from "@/lib/domain";
import { validateAuditImage, ImageValidationError } from "@/lib/ai/image-validation";
import { matchEditorElements } from "@/lib/ai/editor-element-matcher";
import { getRedesignProvider } from "@/lib/ai/redesign-registry";
import {
  RedesignResponseValidationError,
  validateRedesignEditorDocument,
  validateRedesignVariations,
} from "@/lib/ai/redesign-response-validator";
import {
  RedesignProviderError,
  RedesignProviderResponseError,
  type RedesignProviderRequest,
} from "@/lib/ai/redesign-provider";

const severityValues: readonly IssueSeverity[] = ["critical", "high", "medium", "low"];
const categoryValues = Object.keys(auditCategoryLabels) as AuditCategory[];
const maximumTextLength = 4000;
const maximumRequestBytes = MAX_SCREENSHOT_BYTES + 8 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const formData = await parseMultipartFormData(request);
    const imageFile = formData.get("screenshot");
    if (!(imageFile instanceof File)) {
      return NextResponse.json({ error: "A screenshot image is required for a redesign proposal." }, { status: 400 });
    }

    const projectId = requiredFormString(formData, "projectId", 160);
    const designInputId = requiredFormString(formData, "designInputId", 160);
    const sourceIssueIds = parseJsonField(formData, "sourceIssueIds", isStringArray);
    const issues = parseJsonField(formData, "issues", isIssueArray);
    const improvementPlan = parseJsonField(formData, "improvementPlan", isImprovementPlan);
    const normalizedIssues = issues.map(normalizeIssue);
    const normalizedImprovementPlan: ImprovementPlan = {
      issueId: improvementPlan.issueId,
      issueTitle: improvementPlan.issueTitle,
      issueCategory: improvementPlan.issueCategory,
      issueSeverity: improvementPlan.issueSeverity,
      steps: improvementPlan.steps.map((step) => ({
        id: step.id,
        whatToChange: step.whatToChange,
        whyToChange: step.whyToChange,
        expectedBenefit: step.expectedBenefit,
      })),
    };
    const constraints = optionalJsonField(formData, "constraints", isStringArray, []);
    const currentEditorDocumentValue = formData.has("currentEditorDocument")
      ? parseJsonField(formData, "currentEditorDocument", isRecord)
      : undefined;

    if (sourceIssueIds.length !== 1 || new Set(sourceIssueIds).size !== sourceIssueIds.length ||
      sourceIssueIds.some((id) => !normalizedIssues.some((issue) => issue.id === id))) {
      return NextResponse.json({ error: "Select exactly one valid source issue for the proposal." }, { status: 400 });
    }
    const selectedIssue = normalizedIssues.find((issue) => issue.id === sourceIssueIds[0]);
    if (!selectedIssue || normalizedImprovementPlan.issueId !== selectedIssue.id ||
      normalizedImprovementPlan.issueTitle !== selectedIssue.title ||
      normalizedImprovementPlan.issueCategory !== selectedIssue.category ||
      normalizedImprovementPlan.issueSeverity !== selectedIssue.severity) {
      return NextResponse.json({ error: "The improvement plan must belong to a supplied source issue." }, { status: 400 });
    }
    if (constraints.length > 40 || constraints.some((constraint) => constraint.length > 500)) {
      return NextResponse.json({ error: "Constraints contain invalid or excessive text." }, { status: 400 });
    }

    let currentEditorDocument: RedesignRequest["currentEditorDocument"];
    if (currentEditorDocumentValue !== undefined) {
      try {
        currentEditorDocument = validateRedesignEditorDocument(currentEditorDocumentValue);
      } catch (error) {
        if (error instanceof RedesignResponseValidationError) {
          return NextResponse.json({ error: "The current editor document is invalid." }, { status: 400 });
        }
        throw error;
      }
      if (currentEditorDocument.sourceDesignInputId &&
        currentEditorDocument.sourceDesignInputId !== designInputId) {
        return NextResponse.json({ error: "The editor document belongs to another design input." }, { status: 400 });
      }
    }

    const image = await validateAuditImage(imageFile);
    const redesignRequest: RedesignProviderRequest = {
      projectId,
      designInputId,
      sourceIssueIds,
      issues: normalizedIssues,
      improvementPlan: normalizedImprovementPlan,
      constraints,
      ...(currentEditorDocument ? { currentEditorDocument } : {}),
      image,
      editorElementMatches: matchEditorElements(
        selectedIssue,
        normalizedImprovementPlan,
        currentEditorDocument,
      ),
    };
    const selection = getRedesignProvider();
    const providerVariations = selection.provider.proposeVariations
      ? await selection.provider.proposeVariations(redesignRequest)
      : [await selection.provider.propose(redesignRequest)];
    const normalizedVariations = providerVariations.map((proposal) => ({
      ...proposal,
      variationId: proposal.variationId ?? `legacy-${proposal.id}`,
      variationStyle: proposal.variationStyle ?? "balanced" as const,
      elementMatches: proposal.elementMatches ??
        redesignRequest.editorElementMatches.filter((match) =>
          proposal.affectedElementIds.includes(match.elementId) ||
          proposal.changes.some((change) => change.elementId === match.elementId)),
    }));
    let validatedVariations;
    try {
      validatedVariations = validateRedesignVariations(normalizedVariations, redesignRequest);
    } catch (error) {
      if (error instanceof RedesignResponseValidationError) {
        return NextResponse.json({ error: "The redesign provider returned no valid variations." }, { status: 502 });
      }
      throw error;
    }

    return NextResponse.json({
      proposal: validatedVariations[0],
      variations: validatedVariations,
      provider: {
        id: selection.provider.id,
        name: selection.provider.name,
        capabilities: selection.provider.capabilities,
        ...(selection.fallbackReason ? { fallbackReason: selection.fallbackReason } : {}),
      },
    });
  } catch (error) {
    if (error instanceof ImageValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof RedesignProviderResponseError) {
      return NextResponse.json({ error: "The redesign provider returned an invalid proposal." }, { status: 502 });
    }
    if (error instanceof RedesignProviderError) {
      const message = error.status === 504
        ? "The redesign provider timed out."
        : error.status === 503
          ? "The configured redesign provider is unavailable."
          : "The redesign provider could not complete the proposal.";
      return NextResponse.json({ error: message }, { status: error.status });
    }
    if (error instanceof RedesignResponseValidationError) {
      return NextResponse.json({ error: "The redesign request contains an invalid editor document." }, { status: 400 });
    }
    if (error instanceof RequestValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Redesign request failed.", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Unable to create a redesign proposal." }, { status: 500 });
  }
}

function normalizeIssue(issue: AuditIssue): AuditIssue {
  const evidence = issue.evidence;
  const location = evidence && isRecord(evidence.location) ? evidence.location : undefined;

  return {
    id: issue.id,
    auditId: issue.auditId,
    category: issue.category,
    severity: issue.severity,
    title: issue.title,
    summary: issue.summary,
    problem: issue.problem,
    whyItMatters: issue.whyItMatters,
    ...(evidence ? {
      evidence: {
        ...(boundedEvidenceText(evidence.affectedArea, 1000) ? { affectedArea: evidence.affectedArea } : {}),
        ...(boundedEvidenceText(evidence.observedCondition, 1000) ? { observedCondition: evidence.observedCondition } : {}),
        ...(boundedEvidenceText(evidence.affectedRegion, 1000) ? { affectedRegion: evidence.affectedRegion } : {}),
        ...(boundedEvidenceText(evidence.uiElement, 1000) ? { uiElement: evidence.uiElement } : {}),
        ...(boundedEvidenceText(evidence.description, 1000) ? { description: evidence.description } : {}),
        ...(location ? {
          location: {
            ...(boundedEvidenceText(location.label, 200) ? { label: location.label } : {}),
            ...(boundedEvidenceText(location.selector, 500) ? { selector: location.selector } : {}),
            ...(isRecord(location.coordinates) &&
              typeof location.coordinates.x === "number" && Number.isFinite(location.coordinates.x) &&
              typeof location.coordinates.y === "number" && Number.isFinite(location.coordinates.y) &&
              location.coordinates.x >= 0 && location.coordinates.x <= 20000 &&
              location.coordinates.y >= 0 && location.coordinates.y <= 20000
              ? { coordinates: { x: location.coordinates.x, y: location.coordinates.y } }
              : {}),
          },
        } : {}),
      },
    } : {}),
    createdAt: issue.createdAt,
  };
}

function boundedEvidenceText(value: unknown, maximumLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maximumLength;
}

async function parseMultipartFormData(request: Request): Promise<FormData> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
    throw new RequestValidationError("The request must be multipart form data.");
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null && Number.isFinite(Number(declaredLength)) &&
    Number(declaredLength) > maximumRequestBytes) {
    throw new ImageValidationError("The redesign request exceeds the upload limit.", 413);
  }
  if (!request.body) throw new RequestValidationError("The request body is missing.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximumRequestBytes) {
        await reader.cancel();
        throw new ImageValidationError("The redesign request exceeds the upload limit.", 413);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ImageValidationError) throw error;
    throw new RequestValidationError("The request body could not be read.");
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return await new Request(request.url, {
      method: "POST",
      headers: { "content-type": request.headers.get("content-type")! },
      body,
    }).formData();
  } catch {
    throw new RequestValidationError("The multipart request is malformed.");
  }
}

function requiredFormString(formData: FormData, key: string, maximumLength: number): string {
  const value = formData.get(key);
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maximumLength) {
    throw new RequestValidationError(`The ${key} field is invalid.`);
  }
  return value.trim();
}

function parseJsonField<T>(
  formData: FormData,
  key: string,
  validate: (value: unknown) => value is T,
): T {
  const value = formData.get(key);
  if (typeof value !== "string" || value.length > 1_000_000) {
    throw new RequestValidationError(`The ${key} field is missing or too large.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new RequestValidationError(`The ${key} field must contain valid JSON.`);
  }
  if (!validate(parsed)) throw new RequestValidationError(`The ${key} field has an invalid structure.`);
  return parsed;
}

function optionalJsonField<T>(
  formData: FormData,
  key: string,
  validate: (value: unknown) => value is T,
  fallback: T,
): T {
  if (!formData.has(key)) return fallback;
  return parseJsonField(formData, key, validate);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 100 &&
    value.every((item) => isBoundedString(item, 500));
}

function isIssueArray(value: unknown): value is AuditIssue[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 20 && value.every((issue) => {
    if (!isRecord(issue)) return false;
    return isBoundedString(issue.id, 160) &&
      isBoundedString(issue.auditId, 160) &&
      categoryValues.includes(issue.category as AuditCategory) &&
      severityValues.includes(issue.severity as IssueSeverity) &&
      isBoundedString(issue.title, 240) &&
      isBoundedString(issue.summary, maximumTextLength) &&
      isBoundedString(issue.problem, maximumTextLength) &&
      isBoundedString(issue.whyItMatters, maximumTextLength) &&
      isBoundedString(issue.createdAt, 64) &&
      (issue.evidence === undefined || isRecord(issue.evidence));
  });
}

function isImprovementPlan(value: unknown): value is ImprovementPlan {
  if (!isRecord(value) || !isBoundedString(value.issueId, 160) ||
    !isBoundedString(value.issueTitle, 240) ||
    !categoryValues.includes(value.issueCategory as AuditCategory) ||
    !severityValues.includes(value.issueSeverity as IssueSeverity) ||
    !Array.isArray(value.steps) || value.steps.length === 0 || value.steps.length > 20) {
    return false;
  }
  return value.steps.every((step) =>
    isRecord(step) &&
    isBoundedString(step.id, 160) &&
    isBoundedString(step.whatToChange, maximumTextLength) &&
    isBoundedString(step.whyToChange, maximumTextLength) &&
    isBoundedString(step.expectedBenefit, maximumTextLength),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedString(value: unknown, maximumLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maximumLength;
}

class RequestValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RequestValidationError";
  }
}
