import { createHash } from "node:crypto";
import { auditCategoryLabels, type Audit } from "../domain/audit.ts";
import type { Improvement } from "../domain/improvement.ts";
import type { AiProvider, AuditRequest, AuditResponse, ImprovementRequest } from "./provider.ts";
import { analyzePngBytes } from "../audit/png-pixel-analyzer.ts";
import {
  buildEvidenceSnapshotFromPngAnalysis,
  runDeterministicDualAxisAudit,
  type AuditEvidenceSnapshot,
} from "../audit/dual-axis-engine.ts";

function buildDeterministicAuditId(request: AuditRequest, snapshot: AuditEvidenceSnapshot): string {
  const hash = createHash("sha256")
    .update(`${request.projectId}:${request.image.fileName}:${request.image.sizeBytes}:${snapshot.width}x${snapshot.height}:${snapshot.elements.length}`)
    .digest("hex")
    .slice(0, 12);
  return `audit-${hash}`;
}

/**
 * Evidence-driven deterministic audit provider (Layer A).
 * Evaluates real Figma node trees, website DOM elements, or decoded PNG pixels & regions
 * with zero static 71/100 scores, zero hardcoded issue templates, and zero fabricated text.
 */
export class DeterministicMockAuditProvider implements AiProvider {
  readonly id = "deterministic-evidence";
  readonly capabilities = { kind: "mock", supportsVision: false } as const;

  async audit(request: AuditRequest): Promise<AuditResponse> {
    const screenshot = request.inputs.find((input) => input.kind === "screenshot");
    if (!screenshot?.file) {
      throw new Error("A screenshot input is required to run an audit.");
    }

    const snapshot: AuditEvidenceSnapshot =
      request.evidenceSnapshot ??
      buildEvidenceSnapshotFromPngAnalysis(
        analyzePngBytes(request.image.bytes, {
          projectId: request.projectId,
          sourceLabel: request.image.fileName,
        }),
      );

    const auditId = buildDeterministicAuditId(request, snapshot);
    const createdAt = new Date().toISOString();
    const result = runDeterministicDualAxisAudit(snapshot, auditId, createdAt);

    const audit: Audit = {
      id: auditId,
      projectId: request.projectId,
      inputIds: request.inputs.map((input) => input.id),
      status: "complete",
      score: result.score,
      issueIds: result.issues.map((issue) => issue.id),
      recommendationIds: result.recommendations.map((rec) => rec.id),
      provider: this.id,
      createdAt,
      completedAt: createdAt,
    };

    return {
      audit,
      score: result.score,
      issues: result.issues,
      recommendations: result.recommendations,
    };
  }

  async improve(request: ImprovementRequest): Promise<Improvement> {
    void request;
    throw new Error("AI improvement requires explicit applied fixes.");
  }
}

export { auditCategoryLabels };
