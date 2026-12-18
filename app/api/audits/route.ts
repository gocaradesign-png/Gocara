import { NextResponse } from "next/server";
import { AiProviderUnavailableError, type AuditRequest } from "@/lib/ai/provider";
import { AuditResponseValidationError, validateAuditResponse } from "@/lib/ai/audit-response-validator";
import { ImageValidationError, validateAuditImage } from "@/lib/ai/image-validation";
import { getAiProvider } from "@/lib/ai/registry";
import { isWebsiteCaptureViewport, MAX_SCREENSHOT_BYTES, normalizeWebsiteUrl } from "@/lib/domain";
import { auditRateLimiter, getClientIp } from "@/lib/security/rate-limiter";
import { validateSafeUrlSyntax } from "@/lib/security/ssrf-firewall";
import { analyzePngBytes } from "@/lib/audit/png-pixel-analyzer";
import {
  buildEvidenceSnapshotFromPngAnalysis,
  type AuditEvidenceSnapshot,
} from "@/lib/audit/dual-axis-engine";
import { getSession } from "@/lib/auth/server";
import { BETA_DEMO_PROJECT_ID } from "@/lib/beta/early-access";
import { getDatabase } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/db/seed";

const MAX_AUDIT_REQUEST_BYTES = MAX_SCREENSHOT_BYTES + 512 * 1024;
const MAX_EVIDENCE_JSON_BYTES = 384 * 1024;

function parseBoundedEvidenceSnapshot(raw: FormDataEntryValue | null): AuditEvidenceSnapshot | undefined {
  if (typeof raw !== "string" || !raw.trim() || raw.length > MAX_EVIDENCE_JSON_BYTES) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const obj = parsed as Record<string, unknown>;
    if (
      (obj.source !== "figma" && obj.source !== "website" && obj.source !== "screenshot") ||
      typeof obj.width !== "number" ||
      !Number.isFinite(obj.width) ||
      typeof obj.height !== "number" ||
      !Number.isFinite(obj.height) ||
      typeof obj.backgroundColor !== "string" ||
      !Array.isArray(obj.elements)
    ) {
      return undefined;
    }
    return {
      source: obj.source,
      width: Math.max(1, Math.round(obj.width)),
      height: Math.max(1, Math.round(obj.height)),
      backgroundColor: obj.backgroundColor.slice(0, 32),
      elements: obj.elements.slice(0, 120) as AuditEvidenceSnapshot["elements"],
      colorDistribution: Array.isArray(obj.colorDistribution)
        ? (obj.colorDistribution.slice(0, 12) as AuditEvidenceSnapshot["colorDistribution"])
        : [],
      ...(typeof obj.ocrAvailable === "boolean" ? { ocrAvailable: obj.ocrAvailable } : {}),
    };
  } catch {
    return undefined;
  }
}

class InvalidAuditUploadError extends Error {
  constructor() {
    super("The uploaded audit request is invalid.");
    this.name = "InvalidAuditUploadError";
  }
}

async function readBoundedRequestBody(request: Request): Promise<ArrayBuffer> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null && Number.isFinite(Number(declaredLength)) &&
    Number(declaredLength) > MAX_AUDIT_REQUEST_BYTES) {
    throw new ImageValidationError("The uploaded request exceeds the 8 MB screenshot limit.", 413);
  }

  if (!request.body) throw new InvalidAuditUploadError();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_AUDIT_REQUEST_BYTES) {
        await reader.cancel();
        throw new ImageValidationError("The uploaded request exceeds the 8 MB screenshot limit.", 413);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ImageValidationError) throw error;
    throw new InvalidAuditUploadError();
  } finally {
    reader.releaseLock();
  }

  const body = new ArrayBuffer(size);
  const bytes = new Uint8Array(body);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function parseAuditFormData(request: Request): Promise<FormData> {
  const contentType = request.headers.get("content-type");
  if (!contentType?.toLowerCase().startsWith("multipart/form-data;")) {
    throw new InvalidAuditUploadError();
  }

  const body = await readBoundedRequestBody(request);
  try {
    return await new Request(request.url, {
      method: "POST",
      headers: { "content-type": contentType },
      body,
    }).formData();
  } catch {
    throw new InvalidAuditUploadError();
  }
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = auditRateLimiter.consume(clientIp);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many audit requests. Please try again later." },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
            "X-RateLimit-Limit": String(rateLimit.limit),
            "X-RateLimit-Remaining": "0",
          },
        },
      );
    }

    const formData = await parseAuditFormData(request);
    const projectIdValue = formData.get("projectId");
    const uploadedImage = formData.get("image");
    const sourceValue = formData.get("source");

    if (typeof projectIdValue !== "string" || !projectIdValue.trim() || projectIdValue.length > 200) {
      return NextResponse.json({ error: "A valid project is required to run an audit." }, { status: 400 });
    }
    if (!(uploadedImage instanceof File)) {
      return NextResponse.json({ error: "A screenshot image is required to run an audit." }, { status: 400 });
    }
    if (sourceValue !== null && sourceValue !== "uploaded-screenshot" && sourceValue !== "website-capture" && sourceValue !== "figma-capture") {
      return NextResponse.json({ error: "The screenshot source is invalid." }, { status: 400 });
    }

    let websiteCaptureMetadata: { url: string; capturedAt: string; viewport: "desktop" | "tablet" | "mobile" } | undefined;
    let figmaCaptureMetadata: { fileKey: string; nodeId?: string; importedAt: string } | undefined;
    if (sourceValue === "website-capture") {
      const websiteUrlValue = formData.get("websiteUrl");
      const capturedAtValue = formData.get("capturedAt");
      const viewportValue = formData.get("viewport");
      const viewport = viewportValue === null ? "desktop" : isWebsiteCaptureViewport(viewportValue) ? viewportValue : null;
      const normalizedUrl = typeof websiteUrlValue === "string" && websiteUrlValue.length <= 2048
        ? normalizeWebsiteUrl(websiteUrlValue)
        : null;
      if (!normalizedUrl || typeof capturedAtValue !== "string" ||
        capturedAtValue.length > 40 || !Number.isFinite(Date.parse(capturedAtValue)) || !viewport) {
        return NextResponse.json({ error: "The website capture metadata is invalid." }, { status: 400 });
      }

      const ssrfCheck = validateSafeUrlSyntax(normalizedUrl);
      if (!ssrfCheck.ok) {
        return NextResponse.json({ error: `The website URL is not permitted: ${ssrfCheck.reason}` }, { status: 400 });
      }

      websiteCaptureMetadata = { url: normalizedUrl, capturedAt: capturedAtValue, viewport };
    }
    if (sourceValue === "figma-capture") {
      const fileKeyValue = formData.get("fileKey");
      const nodeIdValue = formData.get("nodeId");
      const importedAtValue = formData.get("importedAt");
      if (typeof fileKeyValue !== "string" || fileKeyValue.length === 0 || fileKeyValue.length > 128 ||
        typeof importedAtValue !== "string" || importedAtValue.length > 40 || !Number.isFinite(Date.parse(importedAtValue))) {
        return NextResponse.json({ error: "The Figma capture metadata is invalid." }, { status: 400 });
      }
      figmaCaptureMetadata = {
        fileKey: fileKeyValue,
        ...(nodeIdValue && typeof nodeIdValue === "string" && nodeIdValue.length > 0 ? { nodeId: nodeIdValue } : {}),
        importedAt: importedAtValue,
      };
    }

    const projectId = projectIdValue.trim();
    const image = await validateAuditImage(uploadedImage);
    const clientEvidence = parseBoundedEvidenceSnapshot(formData.get("evidenceSnapshot"));
    const pngAnalysis = analyzePngBytes(image.bytes, {
      projectId,
      sourceLabel: image.fileName,
    });

    // Prefer rich client Figma/DOM evidence enriched with measured PNG pixel color stats when available
    let evidenceSnapshot: AuditEvidenceSnapshot;
    if (clientEvidence) {
      evidenceSnapshot = {
        ...clientEvidence,
        colorDistribution:
          clientEvidence.colorDistribution.length > 0
            ? clientEvidence.colorDistribution
            : pngAnalysis.colorDistribution.map((c) => ({
                hex: c.hex,
                coveragePercent: c.coveragePercent,
                saturation: c.saturation,
                luminance: c.luminance,
              })),
      };
    } else {
      evidenceSnapshot = buildEvidenceSnapshotFromPngAnalysis(pngAnalysis);
    }

    const now = new Date().toISOString();
    const auditRequest: AuditRequest = {
      projectId,
      image,
      evidenceSnapshot,
      inputs: [{
        id: `transient-screenshot-${Date.now()}`,
        projectId,
        kind: "screenshot",
        status: "ready",
        createdAt: now,
        source: sourceValue === "website-capture" ? "website-capture" : sourceValue === "figma-capture" ? "figma-capture" : "uploaded-screenshot",
        ...(websiteCaptureMetadata ? {
          website: { url: websiteCaptureMetadata.url },
          capture: { capturedAt: websiteCaptureMetadata.capturedAt, viewport: websiteCaptureMetadata.viewport },
        } : {}),
        ...(figmaCaptureMetadata ? {
          figma: {
            fileKey: figmaCaptureMetadata.fileKey,
            ...(figmaCaptureMetadata.nodeId ? { nodeId: figmaCaptureMetadata.nodeId } : {}),
            connectionState: "connected",
          },
          capture: { capturedAt: figmaCaptureMetadata.importedAt },
        } : {}),
        file: { name: image.fileName, mimeType: image.mimeType, sizeBytes: image.sizeBytes },
      }],
    };

    const selection = getAiProvider();
    const result = await selection.provider.audit(auditRequest);
    const validatedResult = validateAuditResponse(result, {
      projectId,
      inputIds: auditRequest.inputs.map((input) => input.id),
    });

    // Persist real non-demo audits and design inputs so Admin overview and per-user activity
    // reflect actual executed audits across server instances.
    try {
      const session = await getSession().catch(() => null);
      const userId = session && !session.user.isGuest ? session.user.id : undefined;
      if (projectId !== BETA_DEMO_PROJECT_ID && userId !== DEMO_USER_ID) {
        const db = getDatabase();
        await db.init();
        const inputSource =
          sourceValue === "website-capture"
            ? "website-capture"
            : sourceValue === "figma-capture"
            ? "figma-capture"
            : "uploaded-screenshot";
        const persistedInputId = `inp-${projectId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        await db.designInputs.create({
          id: persistedInputId,
          projectId,
          kind:
            inputSource === "website-capture"
              ? "website"
              : inputSource === "figma-capture"
              ? "figma"
              : "screenshot",
          status: "ready",
          createdAt: now,
          source: inputSource,
          file: {
            name: image.fileName,
            mimeType: image.mimeType,
            sizeBytes: image.sizeBytes,
          },
          ...(websiteCaptureMetadata ? { website: { url: websiteCaptureMetadata.url } } : {}),
          ...(figmaCaptureMetadata
            ? {
                figma: {
                  fileKey: figmaCaptureMetadata.fileKey,
                  ...(figmaCaptureMetadata.nodeId ? { nodeId: figmaCaptureMetadata.nodeId } : {}),
                  connectionState: "connected" as const,
                },
              }
            : {}),
        });
        await db.audits.create({
          id: validatedResult.audit.id,
          projectId,
          inputIds: [persistedInputId],
          inputSource,
          ...(userId ? { userId } : {}),
          status: validatedResult.audit.status,
          score: validatedResult.score,
          issueIds: validatedResult.issues.map((issue) => issue.id),
          recommendationIds: validatedResult.recommendations.map((rec) => rec.id),
          provider: selection.provider.id,
          createdAt: now,
          completedAt: new Date().toISOString(),
        });
        if (validatedResult.issues.length > 0) {
          await db.audits.saveIssues(
            validatedResult.issues.map((issue) => ({
              id: issue.id,
              auditId: validatedResult.audit.id,
              category: issue.category,
              severity: issue.severity,
              title: issue.title,
              summary: issue.summary,
              problem: issue.problem,
              whyItMatters: issue.whyItMatters,
              ...(issue.evidence ? { evidence: issue.evidence } : {}),
              createdAt: issue.createdAt || now,
            })),
          );
        }
      }
    } catch {
      // Non-fatal persistence guard so audit response never fails on storage contention
    }

    return NextResponse.json({
      ...validatedResult,
      provider: {
        id: selection.provider.id,
        capabilities: selection.provider.capabilities,
        state: selection.state,
        ...(selection.fallbackReason === undefined ? {} : { fallbackReason: selection.fallbackReason }),
      },
    });
  } catch (error) {
    if (error instanceof ImageValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof InvalidAuditUploadError) {
      return NextResponse.json({ error: "The upload must be a valid multipart request with a screenshot." }, { status: 400 });
    }
    if (error instanceof AuditResponseValidationError) {
      return NextResponse.json({ error: "The audit provider returned an invalid response." }, { status: 502 });
    }
    if (error instanceof AiProviderUnavailableError) {
      return NextResponse.json({ error: "The configured AI provider is unavailable. Select mock mode to continue." }, { status: 503 });
    }

    console.error("Audit request failed.", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Unable to run the audit. Please try again." }, { status: 500 });
  }
}
