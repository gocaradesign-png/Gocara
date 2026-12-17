import QRCode from "qrcode";
import type { DualAxisScoreSummary } from "../domain/audit.ts";

export type CertificateVerificationStatus =
  | "VERIFIED"
  | "NOT_FOUND"
  | "INVALID_SIGNATURE"
  | "UNVALIDATED";

export type CertificateRatingTier =
  | "Optimal"
  | "High Fidelity"
  | "Good"
  | "Needs Attention";

export interface CertificateResolvedIssueSummary {
  id: string;
  title: string;
  category?: string;
}

export interface PublicCertificateView {
  certificateId: string;
  projectName: string;
  auditedUrl: string;
  issuedAt: string;
  validatedAt: string;
  isValidated: boolean;
  baselineScore: number;
  currentScore: number;
  scoreDelta: number;
  uiScore?: number;
  uxScore?: number;
  baselineDualAxis?: DualAxisScoreSummary;
  currentDualAxis?: DualAxisScoreSummary;
  resolvedCount: number;
  totalIssuesCount: number;
  resolvedIssues: CertificateResolvedIssueSummary[];
  ratingTier: CertificateRatingTier;
  originalDesignHash: string;
  version: number;
  verificationMethod?: "repository" | "signed-token";
}

export interface IssuedCertificateResponse {
  certificate: PublicCertificateView;
  signedToken: string;
  verificationPath: string;
  verificationUrl: string;
}

export interface VerifyCertificateResponse {
  status: CertificateVerificationStatus;
  verified: boolean;
  reason: string;
  certificate?: PublicCertificateView;
}

export const DEFAULT_PUBLIC_APP_URL = "https://gocara-pi.vercel.app";

export function resolvePublicAppOrigin(overrideOrigin?: string): string {
  const candidate =
    overrideOrigin?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    DEFAULT_PUBLIC_APP_URL;
  return candidate.replace(/\/+$/, "");
}

export function buildCertificateVerificationPath(
  certificateId: string,
  signedToken?: string,
): string {
  const basePath = `/verify/${encodeURIComponent(certificateId)}`;
  if (!signedToken) return basePath;
  return `${basePath}?t=${encodeURIComponent(signedToken)}`;
}

export function buildCertificateVerificationUrl(options: {
  certificateId: string;
  signedToken?: string;
  baseUrl?: string;
}): string {
  const origin = resolvePublicAppOrigin(options.baseUrl);
  return `${origin}${buildCertificateVerificationPath(options.certificateId, options.signedToken)}`;
}

export function computeRatingTier(score: number): CertificateRatingTier {
  if (score >= 85) return "Optimal";
  if (score >= 70) return "High Fidelity";
  if (score >= 50) return "Good";
  return "Needs Attention";
}

export interface QrMatrixSvgData {
  size: number;
  path: string;
  url: string;
}

/**
 * Generates an ISO-18004 QR SVG path offline without external network calls.
 */
export function buildQrSvgData(url: string): QrMatrixSvgData {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const commands: string[] = [];

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (data[row * size + col]) {
        commands.push(`M${col},${row}h1v1h-1z`);
      }
    }
  }

  return {
    size,
    path: commands.join(""),
    url,
  };
}
