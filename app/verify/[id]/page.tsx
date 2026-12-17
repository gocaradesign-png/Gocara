import React, { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { GocaraLogo } from "@/components/brand/gocara-logo";
import { verifyPublicCertificate } from "@/lib/certificates/service";
import {
  uiSubcategoryLabels,
  uxSubcategoryLabels,
  type UiSubcategory,
  type UxSubcategory,
} from "@/lib/domain/audit";

export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Verify ${id}`,
    description: "Independent cryptographic verification of a Gocara UX & UI audit certificate.",
    robots: {
      index: false,
      follow: false,
    },
  };
}

function formatVerifiedDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

async function VerifyCertificateContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
  searchParamsPromise: Promise<{ t?: string }>;
}) {
  await connection();
  const { id } = await paramsPromise;
  const query = await searchParamsPromise;

  const verification = await verifyPublicCertificate({
    certificateId: id,
    token: query.t ?? null,
  });

  const cert = verification.certificate;

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#fcfbf7",
        color: "#111622",
        padding: "36px 20px 64px",
        fontFamily: "var(--font-sans, Inter, -apple-system, BlinkMacSystemFont, sans-serif)",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <div style={{ maxWidth: "780px", margin: "0 auto" }}>
        {/* Header Bar */}
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "24px",
          }}
        >
          <Link href="/" style={{ textDecoration: "none", display: "inline-flex" }}>
            <GocaraLogo variant="compact" size={28} casing="TitleCase" idSuffix="verify-nav" />
          </Link>
          <span
            style={{
              fontFamily: "var(--font-mono, monospace)",
              fontSize: "11px",
              fontWeight: 600,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "#657082",
            }}
          >
            Public Certificate Verifier
          </span>
        </header>

        {verification.status === "VERIFIED" && cert ? (
          <section
            data-testid="verify-certificate-verified"
            style={{
              background: "#ffffff",
              border: "1px solid #d5d1c5",
              borderRadius: "16px",
              padding: "32px",
              boxShadow: "0 4px 18px rgba(17, 22, 34, 0.05)",
            }}
          >
            {/* Verification Status Banner */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                flexWrap: "wrap",
                gap: "16px",
                paddingBottom: "20px",
                marginBottom: "24px",
                borderBottom: "1px solid #e6e3da",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "8px" }}>
                  <span
                    style={{
                      display: "inline-block",
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "11px",
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      background: "#ccf381",
                      border: "1px solid #b9ec61",
                      color: "#111622",
                      padding: "4px 10px",
                      borderRadius: "6px",
                    }}
                  >
                    GOCARA VERIFIED
                  </span>
                  <span
                    style={{
                      fontFamily: "var(--font-mono, monospace)",
                      fontSize: "12px",
                      color: "#3c4453",
                      background: "#f7f5ed",
                      border: "1px solid #e6e3da",
                      padding: "4px 10px",
                      borderRadius: "6px",
                    }}
                  >
                    {cert.certificateId}
                  </span>
                </div>
                <h1 style={{ fontSize: "24px", fontWeight: 600, margin: "0 0 6px 0", letterSpacing: "-0.02em" }}>
                  {cert.projectName}
                </h1>
                <p style={{ margin: 0, fontSize: "14px", color: "#3c4453", wordBreak: "break-word" }}>
                  Audited Target: <strong>{cert.auditedUrl}</strong>
                </p>
              </div>

              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "12px", color: "#657082" }}>Validation Date</div>
                <strong style={{ fontSize: "14px", color: "#111622" }}>
                  {formatVerifiedDate(cert.validatedAt)}
                </strong>
              </div>
            </div>

            {/* Proof Statement */}
            <div
              style={{
                background: "#edf5ef",
                border: "1px solid #c5decb",
                borderRadius: "10px",
                padding: "12px 16px",
                marginBottom: "24px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "13.5px",
                color: "#166534",
                fontWeight: 500,
              }}
            >
              <span>This certificate was issued by Gocara from a validated audit snapshot.</span>
              <span style={{ fontFamily: "var(--font-mono, monospace)", fontSize: "11.5px" }}>
                HMAC-SHA256 Verified
              </span>
            </div>

            {/* Initial -> Verified Score Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                gap: "14px",
                marginBottom: "24px",
              }}
            >
              <div
                style={{
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  borderRadius: "12px",
                  padding: "16px",
                }}
              >
                <div style={{ fontSize: "12px", color: "#657082", marginBottom: "6px" }}>INITIAL SCORE</div>
                <div style={{ fontSize: "34px", fontWeight: 600, color: "#111622", lineHeight: 1.05 }}>
                  {cert.baselineScore}
                  <span style={{ fontSize: "15px", fontWeight: 400, color: "#657082" }}>/100</span>
                </div>
              </div>

              <div
                style={{
                  background: "#edf5ef",
                  border: "1px solid #c5decb",
                  borderRadius: "12px",
                  padding: "16px",
                }}
              >
                <div style={{ fontSize: "12px", color: "#166534", fontWeight: 600, marginBottom: "6px" }}>
                  VERIFIED SCORE
                </div>
                <div style={{ fontSize: "34px", fontWeight: 600, color: "#166534", lineHeight: 1.05 }}>
                  {cert.currentScore}
                  <span style={{ fontSize: "15px", fontWeight: 400, color: "#166534" }}>/100</span>
                </div>
              </div>

              <div
                style={{
                  background: "#f7f5ed",
                  border: "1px solid #e6e3da",
                  borderRadius: "12px",
                  padding: "16px",
                }}
              >
                <div style={{ fontSize: "12px", color: "#657082", marginBottom: "6px" }}>SCORE LIFT</div>
                <div style={{ fontSize: "34px", fontWeight: 600, color: "#111622", lineHeight: 1.05 }}>
                  {cert.scoreDelta >= 0 ? `+${cert.scoreDelta}` : cert.scoreDelta}
                  <span style={{ fontSize: "15px", fontWeight: 400, color: "#657082" }}> pts</span>
                </div>
                <div style={{ fontSize: "12px", color: "#3c4453", marginTop: "4px" }}>
                  Tier: {cert.ratingTier}
                </div>
              </div>
            </div>

            {/* UI Visual Craft & UX Usability Axes */}
            {(cert.uiScore !== undefined || cert.uxScore !== undefined || cert.currentDualAxis) && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                  gap: "14px",
                  marginBottom: "24px",
                }}
              >
                <div
                  style={{
                    background: "#fcfbf7",
                    border: "1px solid #e6e3da",
                    borderRadius: "12px",
                    padding: "16px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "10px" }}>
                    <span style={{ fontFamily: "var(--font-mono, monospace)", fontSize: "11px", fontWeight: 700, color: "#3c4453" }}>
                      UI VISUAL CRAFT
                    </span>
                    <strong style={{ fontSize: "18px", color: "#111622" }}>
                      {cert.uiScore ?? cert.currentDualAxis?.uiScore ?? cert.currentScore}/100
                    </strong>
                  </div>
                  {cert.currentDualAxis && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12.5px", color: "#4f4e48" }}>
                      {(Object.keys(uiSubcategoryLabels) as UiSubcategory[]).map((key) => (
                        <div key={key} style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>{uiSubcategoryLabels[key]}</span>
                          <strong style={{ color: "#111622" }}>{cert.currentDualAxis!.uiSubcategories[key]}/100</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    background: "#fcfbf7",
                    border: "1px solid #e6e3da",
                    borderRadius: "12px",
                    padding: "16px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "10px" }}>
                    <span style={{ fontFamily: "var(--font-mono, monospace)", fontSize: "11px", fontWeight: 700, color: "#3c4453" }}>
                      UX USABILITY
                    </span>
                    <strong style={{ fontSize: "18px", color: "#111622" }}>
                      {cert.uxScore ?? cert.currentDualAxis?.uxScore ?? cert.currentScore}/100
                    </strong>
                  </div>
                  {cert.currentDualAxis && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12.5px", color: "#4f4e48" }}>
                      {(Object.keys(uxSubcategoryLabels) as UxSubcategory[]).map((key) => (
                        <div key={key} style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>{uxSubcategoryLabels[key]}</span>
                          <strong style={{ color: "#111622" }}>{cert.currentDualAxis!.uxSubcategories[key]}/100</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Issues Resolved */}
            <div
              style={{
                background: "#fcfbf7",
                border: "1px solid #e6e3da",
                borderRadius: "12px",
                padding: "16px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: cert.resolvedIssues.length > 0 ? "12px" : "0" }}>
                <span style={{ fontFamily: "var(--font-mono, monospace)", fontSize: "11px", fontWeight: 700, color: "#657082", textTransform: "uppercase" }}>
                  Issues Resolved
                </span>
                <strong style={{ fontSize: "14px", color: "#111622" }}>
                  {cert.totalIssuesCount === 0
                    ? "0 issues detected · baseline verified"
                    : `${cert.resolvedCount}/${cert.totalIssuesCount} verified issues resolved`}
                </strong>
              </div>
              {cert.resolvedIssues.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {cert.resolvedIssues.map((issue, idx) => (
                    <div
                      key={issue.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "10px",
                        background: "#ffffff",
                        border: "1px solid #e6e3da",
                        borderRadius: "8px",
                        padding: "8px 12px",
                        fontSize: "13px",
                      }}
                    >
                      <span>
                        <strong style={{ marginRight: "8px" }}>#{idx + 1}</strong>
                        {issue.title}
                      </span>
                      {issue.category && (
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: 600,
                            color: "#166534",
                            background: "#edf5ef",
                            border: "1px solid #c5decb",
                            padding: "2px 8px",
                            borderRadius: "4px",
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

            {/* Cryptographic Verification Footer */}
            <div
              style={{
                borderTop: "1px solid #e6e3da",
                paddingTop: "16px",
                display: "flex",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
                fontSize: "12px",
                color: "#657082",
              }}
            >
              <span>
                Cryptographic Status: <strong style={{ color: "#166534" }}>Valid (HMAC-SHA256)</strong>
                {cert.verificationMethod ? ` · Verified via ${cert.verificationMethod === "repository" ? "Registry" : "Signed Token"}` : ""}
              </span>
              <span style={{ fontFamily: "var(--font-mono, monospace)" }}>
                Snapshot Digest: {cert.originalDesignHash.slice(0, 16)}...
              </span>
            </div>
          </section>
        ) : (
          <section
            data-testid="verify-certificate-unverified"
            style={{
              background: "#ffffff",
              border: "1px solid #fecaca",
              borderRadius: "16px",
              padding: "32px",
              boxShadow: "0 4px 18px rgba(17, 22, 34, 0.05)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px", flexWrap: "wrap" }}>
              <span
                style={{
                  display: "inline-block",
                  fontFamily: "var(--font-mono, monospace)",
                  fontSize: "11px",
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#b91c1c",
                  padding: "4px 10px",
                  borderRadius: "6px",
                }}
              >
                CERTIFICATE NOT VERIFIED
              </span>
              <span
                style={{
                  fontFamily: "var(--font-mono, monospace)",
                  fontSize: "12px",
                  color: "#657082",
                }}
              >
                {id}
              </span>
            </div>

            <h1 style={{ fontSize: "22px", fontWeight: 600, margin: "0 0 10px 0", color: "#111622" }}>
              Unable to verify this certificate
            </h1>
            <p style={{ margin: "0 0 20px 0", fontSize: "14px", color: "#3c4453", lineHeight: 1.6 }}>
              {verification.reason}
            </p>

            <div
              style={{
                background: "#fcfbf7",
                border: "1px solid #e6e3da",
                borderRadius: "10px",
                padding: "14px 16px",
                fontSize: "13px",
                color: "#657082",
                marginBottom: "20px",
              }}
            >
              Status Code: <strong style={{ color: "#b91c1c" }}>{verification.status}</strong> — Authentic Gocara certificates can only be issued after full validation and are signed server-side with HMAC-SHA256.
            </div>

            <Link
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 18px",
                borderRadius: "8px",
                background: "#111622",
                color: "#ffffff",
                fontSize: "14px",
                fontWeight: 500,
                textDecoration: "none",
              }}
            >
              Return to Gocara →
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}

export default function VerifyCertificatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main style={{ minHeight: "100vh", background: "#fcfbf7", padding: "48px 20px", textAlign: "center", color: "#657082" }}>
          Verifying Gocara certificate...
        </main>
      }
    >
      <VerifyCertificateContent paramsPromise={params} searchParamsPromise={searchParams} />
    </Suspense>
  );
}
