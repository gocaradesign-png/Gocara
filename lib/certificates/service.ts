import { getDatabase, type GocaraDatabase } from "../db/database.ts";
import type { CertificateRecord } from "../db/schema.ts";
import type { DualAxisScoreSummary } from "../domain/audit.ts";
import type { EditorDocument } from "../domain/editor.ts";
import { computeDualAxisScoresFromIssues } from "../audit/dual-axis-engine.ts";
import {
  validateApprovedDesign,
  type DesignArtifactSnapshot,
  type DesignValidationReport,
  type DualPaneFixItem,
} from "../workspace/dual-pane-helpers.ts";
import {
  computeSnapshotSha256,
  encodeSignedCertificateToken,
  generateCertificateId,
  getCertificateSigningSecret,
  signCertificateRecord,
  tokenPayloadToPublicView,
  toPublicCertificateView,
  verifyCertificateRecordSignature,
  verifySignedCertificateToken,
} from "./signing.ts";
import {
  buildCertificateVerificationPath,
  buildCertificateVerificationUrl,
  type IssuedCertificateResponse,
  type VerifyCertificateResponse,
} from "./types.ts";

export interface IssueCertificateRequestBody {
  projectId: string;
  projectName?: string;
  auditedUrl?: string;
  baselineScore?: number;
  baselineDualAxis?: DualAxisScoreSummary;
  originalDocument: EditorDocument;
  approvedDesign: DesignArtifactSnapshot;
  validationReport: DesignValidationReport;
  fixes: DualPaneFixItem[];
  isDemo?: boolean;
}

export class CertificateValidationError extends Error {
  readonly code: "UNVALIDATED" | "INVALID_REQUEST";
  readonly status: number;

  constructor(
    message: string,
    code: "UNVALIDATED" | "INVALID_REQUEST" = "INVALID_REQUEST",
    status: number = 400,
  ) {
    super(message);
    this.name = "CertificateValidationError";
    this.code = code;
    this.status = status;
  }
}

function clampScore(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isValidEditorDocument(doc: unknown): doc is EditorDocument {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return false;
  const candidate = doc as Partial<EditorDocument>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.width === "number" &&
    typeof candidate.height === "number" &&
    Array.isArray(candidate.elements)
  );
}

function isValidApprovedSnapshot(snapshot: unknown): snapshot is DesignArtifactSnapshot {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return false;
  const candidate = snapshot as Partial<DesignArtifactSnapshot>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.trim().length > 0 &&
    typeof candidate.revision === "number" &&
    Number.isFinite(candidate.revision) &&
    candidate.revision > 0 &&
    Array.isArray(candidate.appliedChangeIds) &&
    isValidEditorDocument(candidate.document)
  );
}

function isValidValidationReport(report: unknown): report is DesignValidationReport {
  if (!report || typeof report !== "object" || Array.isArray(report)) return false;
  const candidate = report as Partial<DesignValidationReport>;
  return (
    typeof candidate.approvedSnapshotId === "string" &&
    candidate.approvedSnapshotId.trim().length > 0 &&
    typeof candidate.approvedRevision === "number" &&
    Number.isFinite(candidate.approvedRevision) &&
    typeof candidate.validatedAt === "string" &&
    !Number.isNaN(Date.parse(candidate.validatedAt))
  );
}

function normalizeBaselineDualAxis(
  provided: DualAxisScoreSummary | undefined,
  fixes: DualPaneFixItem[],
  elementCount: number,
): DualAxisScoreSummary {
  const computed = computeDualAxisScoresFromIssues(
    fixes.map((fix) => ({
      axis: fix.axis,
      category: fix.category ?? "consistency",
      severity: fix.severity,
      principle: fix.principle,
    })),
    Math.max(1, elementCount),
  ).dualAxis;

  if (!provided || typeof provided !== "object") {
    return computed;
  }

  const uiScore = clampScore(provided.uiScore, computed.uiScore);
  const uxScore = clampScore(provided.uxScore, computed.uxScore);
  const overall = Math.round((uiScore + uxScore) / 2);

  return {
    overall,
    uiScore,
    uxScore,
    uiSubcategories: provided.uiSubcategories ?? computed.uiSubcategories,
    uxSubcategories: provided.uxSubcategories ?? computed.uxSubcategories,
  };
}

export async function issueServerCertificate(
  body: unknown,
  options: {
    issuerUserId?: string;
    db?: GocaraDatabase;
    secret?: string;
    baseUrl?: string;
  } = {},
): Promise<IssuedCertificateResponse> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new CertificateValidationError("Invalid certificate issuance payload.", "INVALID_REQUEST", 400);
  }

  const input = body as Partial<IssueCertificateRequestBody>;
  if (typeof input.projectId !== "string" || !input.projectId.trim()) {
    throw new CertificateValidationError("Project ID is required to issue a certificate.", "INVALID_REQUEST", 400);
  }

  if (!isValidValidationReport(input.validationReport)) {
    throw new CertificateValidationError(
      "Certificates can only be issued after validation completes.",
      "UNVALIDATED",
      422,
    );
  }

  if (!isValidEditorDocument(input.originalDocument) || !isValidApprovedSnapshot(input.approvedDesign)) {
    throw new CertificateValidationError(
      "Validated original and approved design snapshots are required.",
      "UNVALIDATED",
      422,
    );
  }

  if (
    input.approvedDesign.id !== input.validationReport.approvedSnapshotId ||
    input.approvedDesign.revision !== input.validationReport.approvedRevision
  ) {
    throw new CertificateValidationError(
      "Validation report is stale and does not match the approved design snapshot.",
      "UNVALIDATED",
      422,
    );
  }

  const fixes = Array.isArray(input.fixes) ? input.fixes.slice(0, 120) : [];
  const computedFallbackDualAxis = computeDualAxisScoresFromIssues(
    fixes.map((fix) => ({
      axis: fix.axis,
      category: fix.category ?? "consistency",
      severity: fix.severity,
      principle: fix.principle,
    })),
    Math.max(1, input.originalDocument.elements.length),
  ).dualAxis;
  const providedBaselineDualAxis =
    input.baselineDualAxis && typeof input.baselineDualAxis === "object"
      ? normalizeBaselineDualAxis(
          input.baselineDualAxis,
          fixes,
          input.originalDocument.elements.length,
        )
      : undefined;
  const serverBaselineScore = clampScore(
    input.baselineScore,
    providedBaselineDualAxis?.overall ?? computedFallbackDualAxis.overall,
  );

  // Server-side deterministic verification: recompute resolved fixes & score against DOM elements
  const serverValidation = validateApprovedDesign(
    input.approvedDesign,
    serverBaselineScore,
    fixes,
    input.originalDocument,
    providedBaselineDualAxis,
  );

  const verifiedReport = serverValidation.report;
  const resolvedSet = new Set(verifiedReport.resolvedIssueIds);
  const resolvedIssues = serverValidation.verifiedFixes
    .filter((fix) => resolvedSet.has(fix.id))
    .slice(0, 3)
    .map((fix) => ({
      id: fix.id,
      title: fix.title,
      ...(fix.categoryLabel ? { category: fix.categoryLabel } : {}),
    }));

  const verifiedCurrentDualAxis =
    verifiedReport.validatedDualAxis ??
    providedBaselineDualAxis ??
    computedFallbackDualAxis;
  const verifiedBaselineDualAxis =
    providedBaselineDualAxis ?? computedFallbackDualAxis;
  const verifiedCurrentScore =
    verifiedReport.resolvedIssueIds.length === 0
      ? serverBaselineScore
      : clampScore(verifiedReport.validatedScore, serverBaselineScore);

  const projectId = input.projectId.trim();
  const projectName =
    typeof input.projectName === "string" && input.projectName.trim()
      ? input.projectName.trim().slice(0, 140)
      : "Gocara Design Workspace";
  const auditedUrl =
    typeof input.auditedUrl === "string" && input.auditedUrl.trim()
      ? input.auditedUrl.trim().slice(0, 320)
      : projectName;

  const originalDesignHash = computeSnapshotSha256({
    projectId,
    originalDocumentId: input.originalDocument.id,
    originalElements: input.originalDocument.elements.map((el) => ({
      id: el.id,
      type: el.type,
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      color: el.color,
      backgroundColor: el.backgroundColor,
      fontSize: el.fontSize,
    })),
    approvedSnapshotId: input.approvedDesign.id,
    approvedRevision: input.approvedDesign.revision,
    baselineScore: serverBaselineScore,
    validatedScore: verifiedCurrentScore,
    resolvedIssueIds: verifiedReport.resolvedIssueIds,
  });

  const db = options.db ?? getDatabase();
  await db.init();
  const secret = options.secret ?? getCertificateSigningSecret();

  // Idempotent lookup: return existing valid certificate for this exact validated snapshot
  const existing = await db.certificates.findBySnapshot(
    projectId,
    input.approvedDesign.id,
    input.approvedDesign.revision,
    originalDesignHash,
  );
  if (existing && verifyCertificateRecordSignature(existing, secret)) {
    const signedToken = encodeSignedCertificateToken(existing, secret);
    return {
      certificate: toPublicCertificateView(existing, "repository"),
      signedToken,
      verificationPath: buildCertificateVerificationPath(existing.certificateId, signedToken),
      verificationUrl: buildCertificateVerificationUrl({
        certificateId: existing.certificateId,
        signedToken,
        baseUrl: options.baseUrl,
      }),
    };
  }

  const nowIso = new Date().toISOString();
  const certificateId = generateCertificateId();

  const unsignedRecord: Omit<CertificateRecord, "signature"> = {
    version: 1,
    certificateId,
    projectId,
    projectName,
    auditedUrl,
    issuedAt: nowIso,
    validatedAt: input.validationReport.validatedAt,
    isValidated: true,
    baselineScore: serverBaselineScore,
    currentScore: verifiedCurrentScore,
    uiScore: verifiedCurrentDualAxis.uiScore,
    uxScore: verifiedCurrentDualAxis.uxScore,
    baselineDualAxis: verifiedBaselineDualAxis,
    currentDualAxis: verifiedCurrentDualAxis,
    resolvedCount: verifiedReport.resolvedIssueIds.length,
    totalIssuesCount: fixes.length,
    resolvedIssues,
    originalDesignHash,
    approvedSnapshotId: input.approvedDesign.id,
    approvedRevision: input.approvedDesign.revision,
    ...(options.issuerUserId ? { issuerUserId: options.issuerUserId } : {}),
    ...(typeof input.isDemo === "boolean" ? { isDemo: input.isDemo } : {}),
  };

  const signature = signCertificateRecord(unsignedRecord, secret);
  const fullRecord: CertificateRecord = {
    ...unsignedRecord,
    signature,
  };

  await db.certificates.create(fullRecord);
  const signedToken = encodeSignedCertificateToken(fullRecord, secret);

  return {
    certificate: toPublicCertificateView(fullRecord, "repository"),
    signedToken,
    verificationPath: buildCertificateVerificationPath(certificateId, signedToken),
    verificationUrl: buildCertificateVerificationUrl({
      certificateId,
      signedToken,
      baseUrl: options.baseUrl,
    }),
  };
}

export async function verifyPublicCertificate(options: {
  certificateId: string;
  token?: string | null;
  db?: GocaraDatabase;
  secret?: string;
}): Promise<VerifyCertificateResponse> {
  const certificateId = (options.certificateId || "").trim();
  if (!/^CERT-[A-Z0-9_-]{6,48}$/i.test(certificateId)) {
    return {
      status: "NOT_FOUND",
      verified: false,
      reason: "Certificate identifier format is invalid or could not be found.",
    };
  }

  const db = options.db ?? getDatabase();
  await db.init();
  const secret = options.secret ?? getCertificateSigningSecret();

  const stored = await db.certificates.findById(certificateId);
  if (stored) {
    if (!verifyCertificateRecordSignature(stored, secret)) {
      return {
        status: "INVALID_SIGNATURE",
        verified: false,
        reason: "Cryptographic HMAC-SHA256 signature verification failed.",
      };
    }

    if (options.token && options.token.trim()) {
      const tokenCheck = verifySignedCertificateToken(
        options.token.trim(),
        certificateId,
        secret,
      );
      if (!tokenCheck.valid) {
        return {
          status: "INVALID_SIGNATURE",
          verified: false,
          reason: "Signed verification token is invalid or tampered.",
        };
      }
      if (!tokenCheck.payload.ok) {
        return {
          status: "UNVALIDATED",
          verified: false,
          reason: "This certificate belongs to an unvalidated design snapshot.",
        };
      }
    }

    if (!stored.isValidated) {
      return {
        status: "UNVALIDATED",
        verified: false,
        reason: "This certificate belongs to an unvalidated design snapshot.",
      };
    }

    return {
      status: "VERIFIED",
      verified: true,
      reason: "This certificate was issued by Gocara from a validated audit snapshot.",
      certificate: toPublicCertificateView(stored, "repository"),
    };
  }

  // Cross-instance serverless fallback: verify signed public token when ephemeral storage has no record
  if (options.token && options.token.trim()) {
    const tokenResult = verifySignedCertificateToken(options.token.trim(), certificateId, secret);
    if (!tokenResult.valid) {
      return {
        status: "INVALID_SIGNATURE",
        verified: false,
        reason: "Cryptographic signature verification failed or token does not match certificate ID.",
      };
    }

    if (!tokenResult.payload.ok) {
      return {
        status: "UNVALIDATED",
        verified: false,
        reason: "This snapshot has not been validated.",
      };
    }

    return {
      status: "VERIFIED",
      verified: true,
      reason: "This certificate was issued by Gocara from a validated audit snapshot.",
      certificate: tokenPayloadToPublicView(tokenResult.payload),
    };
  }

  return {
    status: "NOT_FOUND",
    verified: false,
    reason: "No verified Gocara certificate matching this identifier was found.",
  };
}
