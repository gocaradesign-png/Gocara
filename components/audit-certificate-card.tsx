"use client";

import { useMemo } from "react";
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
import { GocaraLogo } from "./brand/gocara-logo";

interface Props {
  projectId: string;
  projectName?: string;
  baselineScore?: number | null;
  currentScore?: number | null;
  baselineDualAxis?: DualAxisScoreSummary;
  currentDualAxis?: DualAxisScoreSummary;
  auditIssues?: AuditIssue[];
  improvementHistory?: ImprovementHistoryEntry[];
}

export function AuditCertificateCard({
  projectId,
  projectName,
  baselineScore,
  currentScore,
  baselineDualAxis,
  currentDualAxis,
  auditIssues,
  improvementHistory,
}: Props) {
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

  function handlePrint() {
    window.print();
  }

  return (
    <div className="audit-certificate-container" style={{ marginTop: "32px" }}>
      <div className="section-copy" style={{ marginBottom: "16px" }}>
        <p className="eyebrow">SHAREABLE CLIENT REPORT</p>
        <h2>Executive UX Audit Certificate</h2>
        <p>A client-ready executive summary documenting verified UX score improvements, resolved design frictions, and verification authenticity.</p>
      </div>

      <div
        className="audit-certificate-card printable-certificate"
        style={{
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "18px",
          padding: "32px",
          boxShadow: "0 16px 40px -12px rgba(17, 22, 34, 0.08)",
          position: "relative",
          overflow: "hidden",
          color: "#111622",
        }}
      >
        {/* Official Gocara Geometric Prism Watermark */}
        <div
          style={{
            position: "absolute",
            top: "-20px",
            right: "-20px",
            width: "140px",
            height: "140px",
            opacity: 0.06,
            pointerEvents: "none",
            transform: "rotate(15deg)",
          }}
          aria-hidden="true"
        >
          <GocaraLogo variant="icon-only" size={140} inverted idSuffix="cert-watermark" />
        </div>

        {/* Certificate Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e6e3da", paddingBottom: "20px", marginBottom: "24px", position: "relative", zIndex: 1 }}>
          <div>
            <div style={{ marginBottom: "6px" }}>
              <GocaraLogo variant="compact" size={28} casing="TitleCase" idSuffix="cert-header" />
            </div>
            <p style={{ margin: 0, fontSize: "13px", color: "#657082", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600 }}>
              Official UX Performance &amp; Compliance Audit
            </p>
          </div>

          <div style={{ textAlign: "right" }}>
            <span style={{ fontFamily: "var(--gc-font-mono)", fontSize: "13px", color: "#111622", background: "#f7f5ed", border: "1px solid #e6e3da", padding: "4px 10px", borderRadius: "6px" }}>
              {certificate.certificateId}
            </span>
            <div style={{ fontSize: "13px", color: "#657082", marginTop: "6px" }}>
              Issued {new Date(certificate.issuedAt).toLocaleDateString()}
            </div>
          </div>
        </div>

        {/* Score Comparison Section */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginBottom: "28px" }}>
          <div style={{ background: "#fcfbf7", border: "1px solid #e6e3da", borderRadius: "12px", padding: "18px", textAlign: "center" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "#657082", marginBottom: "6px" }}>
              Baseline UX Score
            </div>
            <div style={{ fontSize: "34px", fontWeight: 700, color: "#111622" }}>
              {certificate.baselineScore}<span style={{ fontSize: "16px", fontWeight: 500, color: "#657082" }}>/100</span>
            </div>
            <div style={{ fontSize: "13px", color: "#657082", marginTop: "6px" }}>Initial Design Intake</div>
          </div>

          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "12px", padding: "18px", textAlign: "center" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "#166534", marginBottom: "6px" }}>
              Post-Improvement Score
            </div>
            <div style={{ fontSize: "34px", fontWeight: 700, color: "#15803d" }}>
              {certificate.currentScore}<span style={{ fontSize: "16px", fontWeight: 500, color: "#166534" }}>/100</span>
            </div>
            <div style={{ fontSize: "13px", fontWeight: 600, color: "#166534", marginTop: "6px" }}>
              Tier: {certificate.ratingTier}
            </div>
          </div>

          <div style={{ background: "#f7f5ed", border: "1px solid #e6e3da", borderRadius: "12px", padding: "18px", textAlign: "center" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "#657082", marginBottom: "6px" }}>
              Net Score Gain
            </div>
            <div style={{ fontSize: "34px", fontWeight: 700, color: "#111622" }}>
              +{certificate.scoreDelta}<span style={{ fontSize: "16px", fontWeight: 500, color: "#657082" }}> pts</span>
            </div>
            <div style={{ fontSize: "13px", color: "#3c4453", marginTop: "6px" }}>
              +{certificate.improvementPercentage}% Overall Lift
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
        <div style={{ marginBottom: "28px" }}>
          <h4 style={{ fontSize: "14px", textTransform: "uppercase", letterSpacing: "0.05em", color: "#111622", marginBottom: "12px", fontWeight: 700 }}>
            Top Resolved Design &amp; Usability Frictions
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {certificate.topResolvedIssues.map((issue, idx) => (
              <div
                key={issue.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "14px 16px",
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  borderRadius: "10px",
                  fontSize: "14px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span style={{ background: "#111622", color: "#ffffff", width: "24px", height: "24px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: 700 }}>
                    {idx + 1}
                  </span>
                  <div>
                    <strong style={{ color: "#111622" }}>{issue.title}</strong>
                    <div style={{ fontSize: "13px", color: "#3c4453", marginTop: "2px" }}>
                      {issue.impactDescription}
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    background: "#f0fdf4",
                    color: "#166534",
                    border: "1px solid #bbf7d0",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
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
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              title="Gocara Verified"
            >
              <GocaraLogo variant="icon-only" size={44} inverted idSuffix="cert-footer" />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: "12px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    background: "#ccf381",
                    color: "#111622",
                    padding: "2px 8px",
                    borderRadius: "4px",
                  }}
                >
                  Gocara Verified
                </span>
                <strong style={{ fontSize: "14px", color: "#111622" }}>
                  {certificate.verificationStamp.statement}
                </strong>
              </div>
              <span style={{ fontSize: "13px", color: "#657082" }}>
                {certificate.verificationStamp.engineName} · Signature: <code>{certificate.verificationStamp.shaSignature}</code>
              </span>
            </div>
          </div>

          <button
            type="button"
            className="button button-primary no-print"
            onClick={handlePrint}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <span>🖨 Print / Save PDF Certificate</span>
          </button>
        </div>
      </div>
    </div>
  );
}
