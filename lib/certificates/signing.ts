import crypto from "node:crypto";
import { getSessionSecret } from "../auth/crypto.ts";
import type { CertificateRecord } from "../db/schema.ts";
import type { DualAxisScoreSummary } from "../domain/audit.ts";
import {
  computeRatingTier,
  type CertificateRatingTier,
  type CertificateResolvedIssueSummary,
  type PublicCertificateView,
} from "./types.ts";

export function getCertificateSigningSecret(): string {
  return (
    process.env.CERTIFICATE_SIGNING_SECRET?.trim() ||
    getSessionSecret()
  );
}

/**
 * Generates a collision-safe, cryptographically random certificate identifier.
 * Format: CERT-<16 uppercase hex chars from 64-bit CSPRNG entropy>
 */
export function generateCertificateId(): string {
  const randomHex = crypto.randomBytes(8).toString("hex").toUpperCase();
  return `CERT-${randomHex}`;
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stableSortValue(item));
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = stableSortValue(entry);
      }
    }
    return sorted;
  }
  return value;
}

export function canonicalStringify(value: unknown): string {
  return JSON.stringify(stableSortValue(value));
}

export function computeSnapshotSha256(snapshot: unknown): string {
  return crypto
    .createHash("sha256")
    .update(canonicalStringify(snapshot))
    .digest("hex");
}

export type SignableCertificateFields = Omit<
  CertificateRecord,
  "signature" | "issuerUserId" | "isDemo"
>;

export function buildSignableCertificatePayload(
  record: SignableCertificateFields,
): SignableCertificateFields {
  return {
    version: record.version,
    certificateId: record.certificateId,
    projectId: record.projectId,
    projectName: record.projectName,
    auditedUrl: record.auditedUrl,
    issuedAt: record.issuedAt,
    validatedAt: record.validatedAt,
    isValidated: record.isValidated,
    baselineScore: record.baselineScore,
    currentScore: record.currentScore,
    ...(record.uiScore !== undefined ? { uiScore: record.uiScore } : {}),
    ...(record.uxScore !== undefined ? { uxScore: record.uxScore } : {}),
    ...(record.baselineDualAxis ? { baselineDualAxis: record.baselineDualAxis } : {}),
    ...(record.currentDualAxis ? { currentDualAxis: record.currentDualAxis } : {}),
    resolvedCount: record.resolvedCount,
    totalIssuesCount: record.totalIssuesCount,
    resolvedIssues: record.resolvedIssues.map((issue) => ({
      id: issue.id,
      title: issue.title,
      ...(issue.category ? { category: issue.category } : {}),
    })),
    originalDesignHash: record.originalDesignHash,
    approvedSnapshotId: record.approvedSnapshotId,
    approvedRevision: record.approvedRevision,
  };
}

export function signCertificateRecord(
  record: SignableCertificateFields,
  secret: string = getCertificateSigningSecret(),
): string {
  const canonical = canonicalStringify(buildSignableCertificatePayload(record));
  return crypto
    .createHmac("sha256", secret)
    .update(canonical)
    .digest("hex");
}

export function verifyCertificateRecordSignature(
  record: CertificateRecord,
  secret: string = getCertificateSigningSecret(),
): boolean {
  if (!record.signature || !/^[0-9a-f]{64}$/i.test(record.signature)) {
    return false;
  }
  const expectedHex = signCertificateRecord(record, secret);
  const actualBuf = Buffer.from(record.signature, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Compact public token payload carrying ONLY intentionally public certificate fields
 * (no internal projectId, issuerUserId, session, or OAuth metadata).
 */
export interface PublicCertificateTokenPayload {
  v: number;
  cid: string;
  pn: string;
  url: string;
  iat: string;
  vat: string;
  ok: boolean;
  bs: number;
  cs: number;
  ui?: number;
  ux?: number;
  cda?: DualAxisScoreSummary;
  rc: number;
  tc: number;
  ri: CertificateResolvedIssueSummary[];
  dh: string;
  tier: CertificateRatingTier;
}

export function buildPublicTokenPayload(
  record: Pick<
    CertificateRecord,
    | "version"
    | "certificateId"
    | "projectName"
    | "auditedUrl"
    | "issuedAt"
    | "validatedAt"
    | "isValidated"
    | "baselineScore"
    | "currentScore"
    | "uiScore"
    | "uxScore"
    | "currentDualAxis"
    | "resolvedCount"
    | "totalIssuesCount"
    | "resolvedIssues"
    | "originalDesignHash"
  >,
): PublicCertificateTokenPayload {
  return {
    v: record.version,
    cid: record.certificateId,
    pn: record.projectName,
    url: record.auditedUrl,
    iat: record.issuedAt,
    vat: record.validatedAt,
    ok: record.isValidated,
    bs: record.baselineScore,
    cs: record.currentScore,
    ...(record.uiScore !== undefined ? { ui: record.uiScore } : {}),
    ...(record.uxScore !== undefined ? { ux: record.uxScore } : {}),
    ...(record.currentDualAxis ? { cda: record.currentDualAxis } : {}),
    rc: record.resolvedCount,
    tc: record.totalIssuesCount,
    ri: record.resolvedIssues.slice(0, 3).map((item) => ({
      id: item.id,
      title: item.title,
      ...(item.category ? { category: item.category } : {}),
    })),
    dh: record.originalDesignHash,
    tier: computeRatingTier(record.currentScore),
  };
}

export function encodeSignedCertificateToken(
  record: CertificateRecord,
  secret: string = getCertificateSigningSecret(),
): string {
  const payload = buildPublicTokenPayload(record);
  const encodedPayload = Buffer.from(canonicalStringify(payload), "utf8").toString("base64url");
  const hmacBytes = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest();
  const encodedSig = hmacBytes.toString("base64url");
  return `${encodedPayload}.${encodedSig}`;
}

export type VerifyTokenResult =
  | { valid: true; payload: PublicCertificateTokenPayload }
  | { valid: false; reason: "malformed" | "invalid_signature" | "id_mismatch" };

export function verifySignedCertificateToken(
  token: string,
  expectedCertificateId: string,
  secret: string = getCertificateSigningSecret(),
): VerifyTokenResult {
  if (!token || typeof token !== "string") {
    return { valid: false, reason: "malformed" };
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: "malformed" };
  }

  const [encodedPayload, encodedSig] = parts;
  let actualSigBuf: Buffer;
  try {
    actualSigBuf = Buffer.from(encodedSig, "base64url");
  } catch {
    return { valid: false, reason: "malformed" };
  }

  const expectedSigBuf = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest();

  if (actualSigBuf.length !== expectedSigBuf.length || !crypto.timingSafeEqual(actualSigBuf, expectedSigBuf)) {
    return { valid: false, reason: "invalid_signature" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "malformed" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { valid: false, reason: "malformed" };
  }

  const obj = parsed as Partial<PublicCertificateTokenPayload>;
  if (
    typeof obj.cid !== "string" ||
    typeof obj.pn !== "string" ||
    typeof obj.url !== "string" ||
    typeof obj.iat !== "string" ||
    typeof obj.vat !== "string" ||
    typeof obj.ok !== "boolean" ||
    typeof obj.bs !== "number" ||
    typeof obj.cs !== "number" ||
    typeof obj.rc !== "number" ||
    typeof obj.tc !== "number" ||
    typeof obj.dh !== "string" ||
    typeof obj.v !== "number"
  ) {
    return { valid: false, reason: "malformed" };
  }

  if (obj.cid !== expectedCertificateId) {
    return { valid: false, reason: "id_mismatch" };
  }

  return {
    valid: true,
    payload: {
      v: obj.v,
      cid: obj.cid,
      pn: obj.pn,
      url: obj.url,
      iat: obj.iat,
      vat: obj.vat,
      ok: obj.ok,
      bs: obj.bs,
      cs: obj.cs,
      ...(typeof obj.ui === "number" ? { ui: obj.ui } : {}),
      ...(typeof obj.ux === "number" ? { ux: obj.ux } : {}),
      ...(obj.cda ? { cda: obj.cda } : {}),
      rc: obj.rc,
      tc: obj.tc,
      ri: Array.isArray(obj.ri) ? obj.ri : [],
      dh: obj.dh,
      tier: obj.tier ?? computeRatingTier(obj.cs),
    },
  };
}

export function toPublicCertificateView(
  record: CertificateRecord,
  verificationMethod?: "repository" | "signed-token",
): PublicCertificateView {
  return {
    certificateId: record.certificateId,
    projectName: record.projectName,
    auditedUrl: record.auditedUrl,
    issuedAt: record.issuedAt,
    validatedAt: record.validatedAt,
    isValidated: record.isValidated,
    baselineScore: record.baselineScore,
    currentScore: record.currentScore,
    scoreDelta: record.currentScore - record.baselineScore,
    ...(record.uiScore !== undefined ? { uiScore: record.uiScore } : {}),
    ...(record.uxScore !== undefined ? { uxScore: record.uxScore } : {}),
    ...(record.baselineDualAxis ? { baselineDualAxis: record.baselineDualAxis } : {}),
    ...(record.currentDualAxis ? { currentDualAxis: record.currentDualAxis } : {}),
    resolvedCount: record.resolvedCount,
    totalIssuesCount: record.totalIssuesCount,
    resolvedIssues: record.resolvedIssues,
    ratingTier: computeRatingTier(record.currentScore),
    originalDesignHash: record.originalDesignHash,
    version: record.version,
    ...(verificationMethod ? { verificationMethod } : {}),
  };
}

export function tokenPayloadToPublicView(
  payload: PublicCertificateTokenPayload,
): PublicCertificateView {
  return {
    certificateId: payload.cid,
    projectName: payload.pn,
    auditedUrl: payload.url,
    issuedAt: payload.iat,
    validatedAt: payload.vat,
    isValidated: payload.ok,
    baselineScore: payload.bs,
    currentScore: payload.cs,
    scoreDelta: payload.cs - payload.bs,
    ...(payload.ui !== undefined ? { uiScore: payload.ui } : {}),
    ...(payload.ux !== undefined ? { uxScore: payload.ux } : {}),
    ...(payload.cda ? { currentDualAxis: payload.cda } : {}),
    resolvedCount: payload.rc,
    totalIssuesCount: payload.tc,
    resolvedIssues: payload.ri,
    ratingTier: payload.tier,
    originalDesignHash: payload.dh,
    version: payload.v,
    verificationMethod: "signed-token",
  };
}
