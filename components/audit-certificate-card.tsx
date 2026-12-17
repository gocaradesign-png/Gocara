"use client";

import { useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  uiSubcategoryLabels,
  uxSubcategoryLabels,
  type AuditIssue,
  type DualAxisScoreSummary,
  type UiSubcategory,
  type UxSubcategory,
} from "@/lib/domain/audit";
import type { ImprovementHistoryEntry } from "@/lib/domain/improvement";
import { generateAuditCertificateData, type AuditCertificateData } from "@/lib/export/audit-certificate";
import type { IssuedCertificateResponse } from "@/lib/certificates/types";
import { GocaraLogo } from "./brand/gocara-logo";
import { CertificateQr } from "./ui/certificate-qr";

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export interface CertificateResolvedIssueSummary {
  id: string;
  title: string;
  category?: string;
}

interface Props {
  projectId: string;
  projectName?: string;
  auditedUrl?: string;
  auditDate?: string;
  isValidated?: boolean;
  resolvedCount?: number;
  totalIssuesCount?: number;
  resolvedIssues?: CertificateResolvedIssueSummary[];
  baselineScore?: number | null;
  currentScore?: number | null;
  baselineDualAxis?: DualAxisScoreSummary;
  currentDualAxis?: DualAxisScoreSummary;
  auditIssues?: AuditIssue[];
  improvementHistory?: ImprovementHistoryEntry[];
  serverCertificate?: IssuedCertificateResponse | null;
  isIssuingCertificate?: boolean;
  certificateIssueError?: string | null;
}

export function AuditCertificateCard({
  projectId,
  projectName,
  auditedUrl,
  auditDate,
  isValidated,
  resolvedCount,
  totalIssuesCount,
  resolvedIssues,
  baselineScore,
  currentScore,
  baselineDualAxis,
  currentDualAxis,
  auditIssues,
  improvementHistory,
  serverCertificate,
  isIssuingCertificate = false,
  certificateIssueError = null,
}: Props) {
  const isClient = useSyncExternalStore(subscribeNoop, getClientSnapshot, getServerSnapshot);

  const certificate: AuditCertificateData = useMemo(() => {
    return generateAuditCertificateData({
      projectId,
      projectName,
      baselineScore,
      currentScore,
      baselineDualAxis,
      currentDualAxis,
      auditIssues,
      improvementHistory,
    });
  }, [projectId, projectName, baselineScore, currentScore, baselineDualAxis, currentDualAxis, auditIssues, improvementHistory]);

  const issuedCert = serverCertificate?.certificate;
  const effectiveValidated = Boolean(isValidated ?? true) && Boolean(issuedCert?.isValidated);
  const displayCertificateId = issuedCert?.certificateId ?? "UNISSUED-DRAFT";
  const displayVerificationUrl = serverCertificate?.verificationUrl ?? null;
  const displayVerificationPath = serverCertificate?.verificationPath ?? null;
  const displayTarget =
    issuedCert?.auditedUrl || (auditedUrl && auditedUrl.trim()) || certificate.projectName;
  const effectiveBaselineScore = issuedCert?.baselineScore ?? certificate.baselineScore;
  const effectiveCurrentScore = issuedCert?.currentScore ?? certificate.currentScore;
  const effectiveScoreDelta =
    issuedCert ? issuedCert.scoreDelta : effectiveCurrentScore - effectiveBaselineScore;
  const effectiveRatingTier = issuedCert?.ratingTier ?? certificate.ratingTier;
  const effectiveDateIso = issuedCert?.validatedAt || auditDate || certificate.issuedAt;
  const formattedDate = useMemo(() => {
    const parsed = new Date(effectiveDateIso);
    if (Number.isNaN(parsed.getTime())) return effectiveDateIso;
    return parsed.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }, [effectiveDateIso]);

  const uiAxisScore =
    certificate.uiScore ?? certificate.currentDualAxis?.uiScore ?? certificate.baselineDualAxis?.uiScore;
  const uxAxisScore =
    certificate.uxScore ?? certificate.currentDualAxis?.uxScore ?? certificate.baselineDualAxis?.uxScore;

  const printResolvedIssues = useMemo<CertificateResolvedIssueSummary[]>(() => {
    if (resolvedIssues !== undefined) {
      return resolvedIssues.slice(0, 3);
    }
    if (improvementHistory && improvementHistory.length > 0) {
      return improvementHistory.slice(0, 3).map((entry) => ({
        id: entry.id,
        title: entry.title || entry.issueTitle || "Design improvement",
        category: entry.category,
      }));
    }
    return [];
  }, [resolvedIssues, improvementHistory]);

  const resolvedSummaryLabel = useMemo(() => {
    if (totalIssuesCount !== undefined) {
      if (totalIssuesCount === 0) {
        return "0 issues detected · baseline verified";
      }
      return `${resolvedCount ?? 0}/${totalIssuesCount} verified issues resolved`;
    }
    return `${printResolvedIssues.length} verified improvement${printResolvedIssues.length === 1 ? "" : "s"} applied`;
  }, [totalIssuesCount, resolvedCount, printResolvedIssues.length]);

  const scoreLiftLabel =
    effectiveScoreDelta >= 0 ? `+${effectiveScoreDelta} pts` : `${effectiveScoreDelta} pts`;

  function handlePrint() {
    window.print();
  }

  return (
    <div className="audit-certificate-container" style={{ marginTop: "32px" }}>
      <div className="section-copy" style={{ marginBottom: "16px" }}>
        <p className="eyebrow">Shareable client report</p>
        <h2>Executive UX Audit Certificate</h2>
        <p>Client-ready proof summary documenting verified score gains, resolved frictions, and snapshot authenticity.</p>
      </div>

      <div
        className="audit-certificate-card printable-certificate"
        style={{
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "16px",
          padding: "32px",
          boxShadow: "0 2px 8px rgba(17, 22, 34, 0.04)",
          position: "relative",
          overflow: "hidden",
          color: "#111622",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {/* Certificate Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e6e3da", paddingBottom: "20px", marginBottom: "24px", position: "relative", zIndex: 1 }}>
          <div>
            <div style={{ marginBottom: "6px" }}>
              <GocaraLogo variant="compact" size={28} casing="TitleCase" idSuffix="cert-header" />
            </div>
            <p style={{ margin: 0, fontSize: "13px", color: "#657082", fontWeight: 500 }}>
              UX Performance &amp; Accessibility Proof
            </p>
          </div>

          <div style={{ textAlign: "right" }}>
            <span
              data-testid="certificate-id-badge"
              style={{ fontFamily: "var(--gc-font-mono)", fontSize: "12px", color: "#111622", background: "#f7f5ed", border: "1px solid #e6e3da", padding: "4px 10px", borderRadius: "6px" }}
            >
              {displayCertificateId}
            </span>
            <div style={{ fontSize: "12px", color: "#657082", marginTop: "6px" }}>
              {effectiveValidated ? `Validated ${formattedDate}` : "Validation pending"}
            </div>
          </div>
        </div>

        {/* Score Comparison Section */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginBottom: "24px" }}>
          <div style={{ background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "12px", padding: "16px", textAlign: "center" }}>
            <div style={{ fontSize: "12px", fontWeight: 500, color: "#657082", marginBottom: "6px" }}>
              Baseline UX Score
            </div>
            <div style={{ fontSize: "32px", fontWeight: 500, color: "#111622", lineHeight: 1.1 }}>
              {effectiveBaselineScore}<span style={{ fontSize: "16px", fontWeight: 400, color: "#657082" }}>/100</span>
            </div>
            <div style={{ fontSize: "12px", color: "#657082", marginTop: "6px" }}>Initial design intake</div>
          </div>

          <div style={{ background: effectiveValidated ? "#edf5ef" : "#f7f5ed", border: effectiveValidated ? "1px solid #c5decb" : "1px solid #e6e3da", borderRadius: "12px", padding: "16px", textAlign: "center" }}>
            <div style={{ fontSize: "12px", fontWeight: 500, color: effectiveValidated ? "#166534" : "#657082", marginBottom: "6px" }}>
              Post-Improvement Score
            </div>
            <div style={{ fontSize: "32px", fontWeight: 500, color: effectiveValidated ? "#166534" : "#111622", lineHeight: 1.1 }}>
              {effectiveCurrentScore}<span style={{ fontSize: "16px", fontWeight: 400, color: effectiveValidated ? "#166534" : "#657082" }}>/100</span>
            </div>
            <div style={{ fontSize: "12px", fontWeight: 500, color: effectiveValidated ? "#166534" : "#657082", marginTop: "6px" }}>
              Tier: {effectiveRatingTier}
            </div>
          </div>

          <div style={{ background: "#f7f5ed", border: "1px solid #e6e3da", borderRadius: "12px", padding: "16px", textAlign: "center" }}>
            <div style={{ fontSize: "12px", fontWeight: 500, color: "#657082", marginBottom: "6px" }}>
              Net Score Gain
            </div>
            <div style={{ fontSize: "32px", fontWeight: 500, color: "#111622", lineHeight: 1.1 }}>
              {effectiveScoreDelta >= 0 ? `+${effectiveScoreDelta}` : effectiveScoreDelta}<span style={{ fontSize: "16px", fontWeight: 400, color: "#657082" }}> pts</span>
            </div>
            <div style={{ fontSize: "12px", color: "#3c4453", marginTop: "6px" }}>
              {effectiveBaselineScore > 0 ? `+${Math.round((effectiveScoreDelta / effectiveBaselineScore) * 100)}% overall lift` : "Verified delta"}
            </div>
          </div>
        </div>

        {/* Dual-Axis UI & UX Breakdown */}
        {(certificate.currentDualAxis || certificate.uiScore !== undefined || certificate.uxScore !== undefined) && (
          <div
            data-testid="certificate-dual-axis-section"
            style={{
              background: "#fcfbf7",
              border: "1px solid #e6e3da",
              borderRadius: "12px",
              padding: "16px 18px",
              marginBottom: "24px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", marginBottom: "10px", fontSize: "13px", fontWeight: 700, color: "#111622" }}>
              <span>Overall Score: {certificate.currentScore}/100</span>
              <span>UI Visual Craft: {certificate.uiScore ?? certificate.currentDualAxis?.uiScore ?? certificate.currentScore}/100</span>
              <span>UX Usability: {certificate.uxScore ?? certificate.currentDualAxis?.uxScore ?? certificate.currentScore}/100</span>
            </div>
            {certificate.currentDualAxis && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", fontSize: "12px", color: "#4f4e48" }}>
                <div>
                  {(Object.keys(uiSubcategoryLabels) as UiSubcategory[]).map((key) => (
                    <div key={key} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
                      <span>{uiSubcategoryLabels[key]}</span>
                      <strong style={{ color: "#111622" }}>{certificate.currentDualAxis!.uiSubcategories[key]}/100</strong>
                    </div>
                  ))}
                </div>
                <div>
                  {(Object.keys(uxSubcategoryLabels) as UxSubcategory[]).map((key) => (
                    <div key={key} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}>
                      <span>{uxSubcategoryLabels[key]}</span>
                      <strong style={{ color: "#111622" }}>{certificate.currentDualAxis!.uxSubcategories[key]}/100</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Top 3 Resolved Issues */}
        <div style={{ marginBottom: "24px" }}>
          <h4 style={{ fontSize: "14px", color: "#111622", marginBottom: "12px", fontWeight: 500 }}>
            Top resolved design and usability frictions
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {certificate.topResolvedIssues.map((issue, idx) => (
              <div
                key={issue.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 16px",
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  borderRadius: "8px",
                  fontSize: "14px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span style={{ background: "#111622", color: "#ffffff", width: "24px", height: "24px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: 600 }}>
                    {idx + 1}
                  </span>
                  <div>
                    <strong style={{ color: "#111622", fontWeight: 500 }}>{issue.title}</strong>
                    <div style={{ fontSize: "13px", color: "#3c4453", marginTop: "2px" }}>
                      {issue.impactDescription}
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    background: "#edf5ef",
                    color: "#166534",
                    border: "1px solid #c5decb",
                    padding: "4px 8px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 500,
                    textTransform: "capitalize",
                  }}
                >
                  {issue.category}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Verification Stamp Footer */}
        <div
          style={{
            borderTop: "1px solid #e6e3da",
            paddingTop: "20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
            {effectiveValidated && displayVerificationUrl ? (
              <CertificateQr
                url={displayVerificationUrl}
                sizePx={72}
                label={`Verify certificate ${displayCertificateId}`}
              />
            ) : (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                title="Gocara Certificate"
              >
                <GocaraLogo variant="icon-only" size={44} inverted idSuffix="cert-footer" />
              </div>
            )}
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: "12px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    background: effectiveValidated ? "#ccf381" : "#fff7ed",
                    border: effectiveValidated ? "1px solid #b9ec61" : "1px solid #fed7aa",
                    color: effectiveValidated ? "#111622" : "#9a3412",
                    padding: "2px 8px",
                    borderRadius: "4px",
                  }}
                >
                  {effectiveValidated
                    ? "Gocara Verified"
                    : isIssuingCertificate
                    ? "Issuing Certificate..."
                    : "Unvalidated Draft"}
                </span>
                <strong style={{ fontSize: "14px", color: "#111622" }}>
                  {effectiveValidated
                    ? "Server-signed via HMAC-SHA256"
                    : certificateIssueError
                    ? certificateIssueError
                    : isIssuingCertificate
                    ? "Signing validated snapshot on server..."
                    : "Validate snapshot to generate verifiable proof & QR"}
                </strong>
              </div>
              <div style={{ fontSize: "12.5px", color: "#657082", display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                {issuedCert ? (
                  <>
                    <span>
                      Snapshot Digest: <code>{issuedCert.originalDesignHash.slice(0, 14)}...</code>
                    </span>
                    {displayVerificationPath && (
                      <a
                        href={displayVerificationPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="verify-certificate-link"
                        style={{ color: "#166534", fontWeight: 600, textDecoration: "underline" }}
                      >
                        Public Verifier ↗
                      </a>
                    )}
                  </>
                ) : (
                  <span>Public verification QR requires a completed validation run.</span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="button button-primary no-print"
            onClick={handlePrint}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <span>Print / Download Certificate</span>
          </button>
        </div>
      </div>

      {isClient &&
        createPortal(
          <article
            className="gocara-print-certificate-root"
            data-testid="gocara-print-certificate"
            aria-hidden="true"
            style={{
              fontFamily: "var(--font-sans, Inter, system-ui, -apple-system, sans-serif)",
              color: "#111622",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #d5d1c5",
                borderRadius: "10px",
                padding: "10mm 11mm",
                height: "100%",
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "6mm",
                overflow: "hidden",
              }}
            >
              {/* TOP HEADER */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "12px",
                  borderBottom: "1px solid #e6e3da",
                  paddingBottom: "5mm",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ marginBottom: "5px" }}>
                    <GocaraLogo variant="compact" size={26} casing="TitleCase" idSuffix="print-cert-header" />
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "9.5px",
                      fontWeight: 600,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: "#657082",
                      marginBottom: "6px",
                    }}
                  >
                    Verified UI + UX Audit Certificate
                  </div>
                  <div
                    style={{
                      fontSize: "13px",
                      fontWeight: 600,
                      color: "#111622",
                      wordBreak: "break-word",
                      lineHeight: 1.35,
                    }}
                  >
                    {displayTarget}
                  </div>
                </div>

                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "10px",
                      fontWeight: 700,
                      letterSpacing: "0.05em",
                      textTransform: "uppercase",
                      padding: "4px 9px",
                      borderRadius: "5px",
                      background: effectiveValidated ? "#ccf381" : "#f7f5ed",
                      border: effectiveValidated ? "1px solid #b9ec61" : "1px solid #d5d1c5",
                      color: "#111622",
                    }}
                  >
                    {effectiveValidated ? "GOCARA VERIFIED" : "UNVALIDATED DRAFT"}
                  </span>
                  <div style={{ fontSize: "11px", color: "#657082", marginTop: "6px" }}>
                    Audit Date: {formattedDate}
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "10px",
                      color: "#3c4453",
                      marginTop: "2px",
                    }}
                  >
                    {displayCertificateId}
                  </div>
                </div>
              </div>

              {/* MAIN SCORE HERO */}
              <div
                style={{
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  borderRadius: "10px",
                  padding: "7mm 8mm",
                  display: "grid",
                  gridTemplateColumns: "1fr auto 1fr auto",
                  alignItems: "center",
                  gap: "14px",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "44px",
                      fontWeight: 600,
                      lineHeight: 1,
                      color: "#111622",
                      letterSpacing: "-0.02em",
                    }}
                  >
                    {effectiveBaselineScore}
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "10px",
                      fontWeight: 600,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: "#657082",
                      marginTop: "5px",
                    }}
                  >
                    INITIAL
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  style={{ fontSize: "26px", color: "#657082", fontWeight: 400, padding: "0 4px" }}
                >
                  →
                </div>

                <div>
                  <div
                    style={{
                      fontSize: "44px",
                      fontWeight: 600,
                      lineHeight: 1,
                      color: effectiveValidated ? "#166534" : "#111622",
                      letterSpacing: "-0.02em",
                    }}
                  >
                    {effectiveCurrentScore}
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "10px",
                      fontWeight: 600,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: effectiveValidated ? "#166534" : "#657082",
                      marginTop: "5px",
                    }}
                  >
                    {effectiveValidated ? "VERIFIED" : "CURRENT"}
                  </div>
                </div>

                <div
                  style={{
                    background: effectiveScoreDelta > 0 ? "#edf5ef" : "#f7f5ed",
                    border: effectiveScoreDelta > 0 ? "1px solid #c5decb" : "1px solid #e6e3da",
                    borderRadius: "8px",
                    padding: "8px 14px",
                    textAlign: "right",
                  }}
                >
                  <div
                    style={{
                      fontSize: "20px",
                      fontWeight: 700,
                      color: effectiveScoreDelta > 0 ? "#166534" : "#111622",
                      lineHeight: 1.1,
                    }}
                  >
                    {scoreLiftLabel}
                  </div>
                  <div style={{ fontSize: "10.5px", color: "#3c4453", marginTop: "3px" }}>
                    {effectiveRatingTier}
                  </div>
                </div>
              </div>

              {/* DUAL-AXIS SCORECARD */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                }}
              >
                <div
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    borderRadius: "8px",
                    padding: "4.5mm 5mm",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      borderBottom: "1px solid #f0ede3",
                      paddingBottom: "6px",
                      marginBottom: "6px",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: "10px",
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        color: "#3c4453",
                      }}
                    >
                      UI VISUAL CRAFT
                    </span>
                    <strong style={{ fontSize: "16px", fontWeight: 700, color: "#111622" }}>
                      {uiAxisScore !== undefined ? `${uiAxisScore} / 100` : "—"}
                    </strong>
                  </div>
                  {certificate.currentDualAxis && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "10.5px", color: "#4f4e48" }}>
                      {(Object.keys(uiSubcategoryLabels) as UiSubcategory[]).map((key) => (
                        <div key={`print-ui-${key}`} style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>{uiSubcategoryLabels[key]}</span>
                          <strong style={{ color: "#111622" }}>{certificate.currentDualAxis!.uiSubcategories[key]}/100</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    borderRadius: "8px",
                    padding: "4.5mm 5mm",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      borderBottom: "1px solid #f0ede3",
                      paddingBottom: "6px",
                      marginBottom: "6px",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: "10px",
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        color: "#3c4453",
                      }}
                    >
                      UX USABILITY
                    </span>
                    <strong style={{ fontSize: "16px", fontWeight: 700, color: "#111622" }}>
                      {uxAxisScore !== undefined ? `${uxAxisScore} / 100` : "—"}
                    </strong>
                  </div>
                  {certificate.currentDualAxis && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "3px", fontSize: "10.5px", color: "#4f4e48" }}>
                      {(Object.keys(uxSubcategoryLabels) as UxSubcategory[]).map((key) => (
                        <div key={`print-ux-${key}`} style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>{uxSubcategoryLabels[key]}</span>
                          <strong style={{ color: "#111622" }}>{certificate.currentDualAxis!.uxSubcategories[key]}/100</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* RESOLUTION SUMMARY */}
              <div
                style={{
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  borderRadius: "8px",
                  padding: "4.5mm 5.5mm",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: printResolvedIssues.length > 0 ? "8px" : "0",
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "10px",
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "#657082",
                    }}
                  >
                    Resolution Summary
                  </span>
                  <strong style={{ fontSize: "12.5px", fontWeight: 700, color: "#111622" }}>
                    {resolvedSummaryLabel}
                  </strong>
                </div>

                {printResolvedIssues.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                    {printResolvedIssues.map((issue, idx) => (
                      <div
                        key={issue.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          padding: "5px 8px",
                          background: "#ffffff",
                          border: "1px solid #e6e3da",
                          borderRadius: "6px",
                          fontSize: "11.5px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <span
                            style={{
                              background: "#111622",
                              color: "#ffffff",
                              width: "18px",
                              height: "18px",
                              borderRadius: "50%",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "10px",
                              fontWeight: 700,
                              flexShrink: 0,
                            }}
                          >
                            {idx + 1}
                          </span>
                          <span
                            style={{
                              color: "#111622",
                              fontWeight: 500,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {issue.title}
                          </span>
                        </div>
                        {issue.category && (
                          <span
                            style={{
                              background: "#edf5ef",
                              color: "#166534",
                              border: "1px solid #c5decb",
                              padding: "1px 6px",
                              borderRadius: "4px",
                              fontSize: "10px",
                              fontWeight: 600,
                              whiteSpace: "nowrap",
                              flexShrink: 0,
                            }}
                          >
                            {issue.category}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* VERIFICATION SECTION WITH QR */}
              <div
                style={{
                  background: "#f7f5ed",
                  border: "1px solid #e6e3da",
                  borderRadius: "8px",
                  padding: "4mm 5mm",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                  <GocaraLogo variant="icon-only" size={28} inverted idSuffix="print-cert-stamp" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "nowrap" }}>
                      <span
                        style={{
                          fontSize: "9.5px",
                          fontWeight: 700,
                          textTransform: "uppercase",
                          letterSpacing: "0.05em",
                          background: effectiveValidated ? "#ccf381" : "#ffffff",
                          border: effectiveValidated ? "1px solid #b9ec61" : "1px solid #d5d1c5",
                          color: "#111622",
                          padding: "2px 7px",
                          borderRadius: "4px",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                        }}
                      >
                        {effectiveValidated ? "GOCARA VERIFIED" : "DRAFT SNAPSHOT"}
                      </span>
                      <strong style={{ fontSize: "11px", color: "#111622", whiteSpace: "nowrap" }}>
                        {effectiveValidated
                          ? "HMAC-SHA256 Server-Signed Audit Proof"
                          : "Validation pending before final verification"}
                      </strong>
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: "9.5px",
                        color: "#3c4453",
                        marginTop: "3px",
                      }}
                    >
                      ID: {displayCertificateId} · {formattedDate}
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: "9px",
                        color: "#657082",
                        marginTop: "2px",
                      }}
                    >
                      Verify: gocara-pi.vercel.app/verify/{displayCertificateId}
                    </div>
                  </div>
                </div>
                {effectiveValidated && displayVerificationUrl ? (
                  <CertificateQr
                    url={displayVerificationUrl}
                    sizePx={58}
                    label={`QR verification link for ${displayCertificateId}`}
                  />
                ) : (
                  <div
                    style={{
                      textAlign: "right",
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "9.5px",
                      color: "#657082",
                      flexShrink: 0,
                    }}
                  >
                    <div>UNISSUED</div>
                    <div>{formattedDate}</div>
                  </div>
                )}
              </div>

              {/* FOOTER */}
              <div
                style={{
                  borderTop: "1px solid #e6e3da",
                  paddingTop: "3.5mm",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: "10.5px",
                  color: "#657082",
                }}
              >
                <span>Verified by Gocara · HMAC-SHA256 Cryptographic Proof</span>
                <span style={{ fontFamily: "var(--font-mono, monospace)" }}>
                  Ref: {displayCertificateId}
                </span>
              </div>
            </div>
          </article>,
          document.body,
        )}
    </div>
  );
}
