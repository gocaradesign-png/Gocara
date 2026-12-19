"use client";

import React, { useMemo, useState } from "react";
import { compareSelectedPages } from "@/lib/design-system/consistency";
import {
  previewGlobalDesignSystemFix,
  type GlobalFixPreviewResult,
} from "@/lib/design-system/global-fixes";
import type {
  ConsistencyScoreCategory,
  DesignSystemConfidence,
  DesignSystemRecommendation,
  DesignSystemSnapshot,
} from "@/lib/domain/design-system";

export interface DesignSystemPanelProps {
  snapshot: DesignSystemSnapshot;
  isSyncingServer?: boolean;
  onApplyGlobalFix: (preview: GlobalFixPreviewResult) => void;
  onSelectPage?: (pageId: string) => void;
  onAddMoreScreens?: () => void;
  onClose?: () => void;
}

type DesignSystemTabId =
  | "overview"
  | "pages"
  | "tokens"
  | "colors"
  | "typography"
  | "spacing"
  | "components"
  | "consistency"
  | "issues"
  | "recommendations";

function confidenceBadgeStyle(confidence: DesignSystemConfidence): {
  bg: string;
  border: string;
  color: string;
  label: string;
} {
  if (confidence === "high") {
    return { bg: "#edf5ef", border: "#c5decb", color: "#166534", label: "High confidence" };
  }
  if (confidence === "medium") {
    return { bg: "#eff6ff", border: "#bfdbfe", color: "#1d4ed8", label: "Medium confidence" };
  }
  return { bg: "#fff7ed", border: "#fed7aa", color: "#b45309", label: "Low confidence" };
}

function severityStyle(severity: string): {
  bg: string;
  border: string;
  color: string;
  label: string;
} {
  const s = severity.toLowerCase();
  if (s === "critical" || s === "high") {
    return {
      bg: "#fef2f2",
      border: "#fecaca",
      color: "#b91c1c",
      label: s.charAt(0).toUpperCase() + s.slice(1),
    };
  }
  if (s === "medium") {
    return { bg: "#fff7ed", border: "#fed7aa", color: "#b45309", label: "Medium" };
  }
  return { bg: "#f8fafc", border: "#e2e8f0", color: "#475569", label: "Low" };
}

export function DesignSystemPanel({
  snapshot,
  isSyncingServer = false,
  onApplyGlobalFix,
  onSelectPage,
  onAddMoreScreens,
  onClose,
}: DesignSystemPanelProps) {
  const [activeTab, setActiveTab] = useState<DesignSystemTabId>("overview");
  const [selectedComparePageIds, setSelectedComparePageIds] = useState<string[]>(() =>
    snapshot.pages.slice(0, 3).map((p) => p.pageId),
  );
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [selectedComponentId, setSelectedComponentId] = useState<string>(
    () => snapshot.components[0]?.id ?? "",
  );
  const [selectedCategory, setSelectedCategory] = useState<ConsistencyScoreCategory>("typography");
  const [previewedRecId, setPreviewedRecId] = useState<string | null>(null);

  const effectiveSelectedPageIds = useMemo(() => {
    const valid = new Set(snapshot.pages.map((p) => p.pageId));
    const filtered = selectedComparePageIds.filter((id) => valid.has(id));
    return filtered.length >= 2 ? filtered : snapshot.pages.slice(0, 3).map((p) => p.pageId);
  }, [selectedComparePageIds, snapshot.pages]);

  const comparisonDiff = useMemo(
    () => compareSelectedPages(snapshot, effectiveSelectedPageIds),
    [snapshot, effectiveSelectedPageIds],
  );

  const selectedComponent = useMemo(
    () =>
      snapshot.components.find((c) => c.id === selectedComponentId) ??
      snapshot.components[0] ??
      null,
    [snapshot.components, selectedComponentId],
  );

  const previewedRecommendation: DesignSystemRecommendation | null = useMemo(
    () => snapshot.recommendations.find((r) => r.id === previewedRecId) ?? null,
    [snapshot.recommendations, previewedRecId],
  );

  const globalFixPreview = useMemo(() => {
    if (!previewedRecommendation) return null;
    return previewGlobalDesignSystemFix(previewedRecommendation, snapshot.pages);
  }, [previewedRecommendation, snapshot.pages]);

  if (snapshot.status === "insufficient-screens" || snapshot.pagesAnalyzed < 2) {
    return (
      <section
        data-testid="design-system-insufficient-screens"
        style={{
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "14px",
          padding: "24px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          color: "#111622",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
          <div>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "#657082",
                fontFamily: "var(--gc-font-mono, monospace)",
              }}
            >
              Design System &amp; Multi-Page Intelligence
            </span>
            <h3 style={{ margin: "6px 0 4px 0", fontSize: "18px", fontWeight: 600, color: "#111622" }}>
              Add more screens to unlock Design System Intelligence.
            </h3>
            <p style={{ margin: 0, fontSize: "14px", color: "#475569", lineHeight: 1.5 }}>
              Only {snapshot.pagesAnalyzed} screen is currently loaded. Scan a multi-page website or upload multiple screenshots together to extract shared tokens, detect component drift, and compute cross-page consistency.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                background: "#fcfbf7",
                border: "1px solid #e6e3da",
                color: "#111622",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              ✕ Close
            </button>
          )}
        </div>
        {onAddMoreScreens && (
          <div>
            <button
              type="button"
              data-testid="ds-add-screens-btn"
              onClick={onAddMoreScreens}
              style={{
                padding: "9px 16px",
                borderRadius: "8px",
                background: "#111622",
                border: "none",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Scan Multi-Page Website or Upload Screenshots →
            </button>
          </div>
        )}
      </section>
    );
  }

  const highSeverityCount = snapshot.issues.filter(
    (i) => i.severity === "high" || i.severity === "critical",
  ).length;

  const tabs: Array<{ id: DesignSystemTabId; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "pages", label: `Pages (${snapshot.pagesAnalyzed})` },
    { id: "tokens", label: `Tokens (${snapshot.tokens.totalTokenCount})` },
    { id: "colors", label: `Colors (${snapshot.tokens.colors.length})` },
    { id: "typography", label: `Typography (${snapshot.tokens.typography.length})` },
    { id: "spacing", label: `Spacing & Radius` },
    { id: "components", label: `Components (${snapshot.components.length})` },
    { id: "consistency", label: "Consistency" },
    { id: "issues", label: `Issues (${snapshot.issues.length})` },
    { id: "recommendations", label: `Recommendations (${snapshot.recommendations.length})` },
  ];

  const categoryEntries = Object.values(snapshot.consistency.explanations);

  return (
    <section
      data-testid="design-system-panel"
      style={{
        background: "#fcfbf7",
        border: "1px solid #e6e3da",
        borderRadius: "16px",
        padding: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        color: "#111622",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "12px",
          paddingBottom: "14px",
          borderBottom: "1px solid #e6e3da",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "#166534",
                fontFamily: "var(--gc-font-mono, monospace)",
              }}
            >
              Product Design System Intelligence
            </span>
            <span
              style={{
                fontSize: "11px",
                padding: "2px 8px",
                borderRadius: "6px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                color: "#657082",
                fontFamily: "var(--gc-font-mono, monospace)",
              }}
            >
              {snapshot.designVersionHash}
            </span>
            {isSyncingServer && (
              <span style={{ fontSize: "11px", color: "#657082" }}>Syncing…</span>
            )}
          </div>
          <h3 style={{ margin: "4px 0 2px 0", fontSize: "19px", fontWeight: 600, color: "#111622" }}>
            {snapshot.projectName} · Cross-Page Consistency Inspector
          </h3>
          <p style={{ margin: 0, fontSize: "13px", color: "#657082" }}>
            Analyzes tokens, reusable components, and structural consistency across {snapshot.pagesAnalyzed} screens without altering your page UX/UI audit score.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            data-testid="design-system-consistency-score"
            style={{
              padding: "8px 14px",
              borderRadius: "10px",
              background: "#ffffff",
              border: "1px solid #e6e3da",
              textAlign: "right",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <div style={{ fontSize: "11px", color: "#657082", fontWeight: 600 }}>
              Design Consistency
            </div>
            <div
              style={{
                fontSize: "20px",
                fontWeight: 700,
                color:
                  snapshot.consistency.overall >= 85
                    ? "#166534"
                    : snapshot.consistency.overall >= 70
                      ? "#b45309"
                      : "#b91c1c",
              }}
            >
              {snapshot.consistency.overall}/100
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              data-testid="ds-close-btn"
              onClick={onClose}
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                color: "#111622",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              ✕ Close
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Design system inspector tabs"
        style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`ds-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: active ? "1px solid #111622" : "1px solid #e6e3da",
                background: active ? "#111622" : "#ffffff",
                color: active ? "#ffffff" : "#3c4453",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW */}
      {activeTab === "overview" && (
        <div data-testid="ds-overview-view" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
              gap: "10px",
            }}
          >
            {[
              { label: "Design Consistency", value: `${snapshot.consistency.overall}/100` },
              { label: "Pages analyzed", value: String(snapshot.pagesAnalyzed) },
              { label: "Components detected", value: String(snapshot.components.length) },
              { label: "Tokens detected", value: String(snapshot.tokens.totalTokenCount) },
              { label: "Consistency issues", value: String(snapshot.issues.length) },
              { label: "High severity", value: String(highSeverityCount) },
            ].map((kpi) => (
              <div
                key={kpi.label}
                style={{
                  padding: "12px 14px",
                  borderRadius: "10px",
                  background: "#ffffff",
                  border: "1px solid #e6e3da",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                <div style={{ fontSize: "11.5px", color: "#657082" }}>{kpi.label}</div>
                <div style={{ fontSize: "20px", fontWeight: 700, color: "#111622", marginTop: "3px" }}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Page Templates & Structural Summaries */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
              gap: "10px",
            }}
          >
            {[snapshot.navigationConsistency, snapshot.headerConsistency, snapshot.footerConsistency].map(
              (item) => (
                <div
                  key={item.kind}
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: "13px", textTransform: "capitalize" }}>
                      {item.kind} Consistency
                    </strong>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 600,
                        padding: "2px 7px",
                        borderRadius: "6px",
                        background: item.status === "consistent" ? "#edf5ef" : "#fff7ed",
                        color: item.status === "consistent" ? "#166534" : "#b45309",
                      }}
                    >
                      {item.status === "consistent"
                        ? "Consistent"
                        : item.status === "drift-detected"
                          ? "Drift"
                          : "Limited evidence"}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: "12.5px", color: "#475569", lineHeight: 1.45 }}>
                    {item.summary}
                  </p>
                </div>
              ),
            )}
          </div>

          {snapshot.pageTemplates.length > 0 && (
            <div
              style={{
                padding: "12px 14px",
                borderRadius: "10px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
              }}
            >
              <div style={{ fontSize: "12.5px", fontWeight: 600, marginBottom: "8px" }}>
                Recognized Page Templates
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {snapshot.pageTemplates.map((tmpl) => (
                  <div
                    key={tmpl.id}
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      background: "#fcfbf7",
                      border: "1px solid #e6e3da",
                      fontSize: "12px",
                    }}
                  >
                    <strong>{tmpl.templateName}</strong>
                    <div style={{ color: "#657082", marginTop: "2px" }}>
                      {tmpl.sections.join(" → ")} · Pages: {tmpl.pageTitles.join(", ")}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {snapshot.limitations.length > 0 && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "8px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                fontSize: "12px",
                color: "#475569",
              }}
            >
              {snapshot.limitations.map((lim, i) => (
                <div key={i}>• {lim}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: PAGES & MULTI-PAGE COMPARISON */}
      {activeTab === "pages" && (
        <div data-testid="ds-pages-view" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div
            style={{
              padding: "14px",
              borderRadius: "10px",
              background: "#ffffff",
              border: "1px solid #e6e3da",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div style={{ fontSize: "13px", fontWeight: 600 }}>
              Select pages to compare ({effectiveSelectedPageIds.length} selected)
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {snapshot.pages.map((page) => {
                const checked = effectiveSelectedPageIds.includes(page.pageId);
                return (
                  <label
                    key={page.pageId}
                    data-testid={`ds-compare-page-${page.pageId}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "7px 11px",
                      borderRadius: "8px",
                      background: checked ? "#f7f5ed" : "#fcfbf7",
                      border: checked ? "1px solid #111622" : "1px solid #e6e3da",
                      fontSize: "12.5px",
                      fontWeight: 500,
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setSelectedComparePageIds((prev) => {
                          const exists = prev.includes(page.pageId);
                          if (exists) {
                            if (prev.length <= 2) return prev;
                            return prev.filter((id) => id !== page.pageId);
                          }
                          return [...prev, page.pageId];
                        });
                      }}
                    />
                    <span>{page.title}</span>
                    <span style={{ color: "#657082", fontSize: "11.5px" }}>
                      {page.effectiveScore}/100
                    </span>
                    {onSelectPage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onSelectPage(page.pageId);
                        }}
                        style={{
                          marginLeft: "4px",
                          padding: "2px 6px",
                          borderRadius: "5px",
                          border: "1px solid #d5d1c5",
                          background: "#ffffff",
                          fontSize: "11px",
                          cursor: "pointer",
                        }}
                      >
                        Inspect
                      </button>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          <div
            data-testid="ds-page-comparison-diff"
            style={{
              padding: "14px",
              borderRadius: "10px",
              background: "#ffffff",
              border: "1px solid #e6e3da",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              fontSize: "12.5px",
            }}
          >
            <div style={{ fontWeight: 600, fontSize: "13.5px", color: "#111622" }}>
              Compare Selected: [{comparisonDiff.pageTitles.join("] [")}]
            </div>
            <div style={{ color: "#3c4453" }}>{comparisonDiff.summary}</div>
            <div>
              <strong>Shared tokens:</strong> {comparisonDiff.sharedTokensCount}
            </div>
            {comparisonDiff.colorDifferences.length > 0 && (
              <div>
                <strong>Color differences:</strong> {comparisonDiff.colorDifferences.join(" · ")}
              </div>
            )}
            {comparisonDiff.typographyDifferences.length > 0 && (
              <div>
                <strong>Typography differences:</strong> {comparisonDiff.typographyDifferences.join(" · ")}
              </div>
            )}
            {comparisonDiff.spacingDifferences.length > 0 && (
              <div>
                <strong>Spacing differences:</strong> {comparisonDiff.spacingDifferences.join(" · ")}
              </div>
            )}
            {comparisonDiff.componentDifferences.length > 0 && (
              <div>
                <strong>Component differences:</strong> {comparisonDiff.componentDifferences.join(" · ")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: TOKENS (Unified summary + click-to-inspect) */}
      {(activeTab === "tokens" || activeTab === "colors") && (
        <div data-testid="ds-colors-view" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div
            style={{
              padding: "14px",
              borderRadius: "10px",
              background: "#ffffff",
              border: "1px solid #e6e3da",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={{ fontSize: "13px", fontWeight: 600 }}>
              Color Tokens ({snapshot.tokens.colors.length})
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))",
                gap: "8px",
              }}
            >
              {snapshot.tokens.colors.map((tok) => {
                const isSelected = selectedTokenId === tok.id;
                return (
                  <button
                    key={tok.id}
                    type="button"
                    onClick={() => setSelectedTokenId(tok.id)}
                    style={{
                      textAlign: "left",
                      padding: "9px 11px",
                      borderRadius: "8px",
                      border: isSelected ? "1px solid #111622" : "1px solid #e6e3da",
                      background: isSelected ? "#f7f5ed" : "#fcfbf7",
                      display: "flex",
                      alignItems: "center",
                      gap: "9px",
                      cursor: "pointer",
                    }}
                  >
                    <span
                      style={{
                        width: "24px",
                        height: "24px",
                        borderRadius: "6px",
                        background: tok.hex,
                        border: "1px solid rgba(17,22,34,0.18)",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "12px", fontWeight: 700, fontFamily: "var(--gc-font-mono, monospace)" }}>
                        {tok.hex}
                      </div>
                      <div style={{ fontSize: "11px", color: "#657082" }}>
                        {tok.role} · {tok.usageCount}× · {tok.pageIds.length}p
                      </div>
                      {tok.classification !== "consistent" && (
                        <span
                          style={{
                            display: "inline-block",
                            marginTop: "2px",
                            fontSize: "10px",
                            fontWeight: 600,
                            color: tok.classification === "conflicting" ? "#b91c1c" : "#b45309",
                          }}
                        >
                          {tok.classification === "conflicting" ? "Conflicting role" : "Near-duplicate"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
            {selectedTokenId && (() => {
              const found = snapshot.tokens.colors.find((c) => c.id === selectedTokenId);
              if (!found) return null;
              return (
                <div
                  style={{
                    padding: "9px 12px",
                    borderRadius: "8px",
                    background: "#fcfbf7",
                    border: "1px solid #e6e3da",
                    fontSize: "12px",
                  }}
                >
                  <strong>{found.hex}</strong> appears on pages: {found.pageTitles.join(", ")} · Components: {found.componentKinds.join(", ")}
                  {found.nearDuplicates ? ` · Near duplicates: ${found.nearDuplicates.join(", ")}` : ""}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {(activeTab === "tokens" || activeTab === "typography") && (
        <div
          data-testid="ds-typography-view"
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ fontSize: "13px", fontWeight: 600 }}>
            Typography Scale ({snapshot.tokens.typography.length} observed entries)
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {snapshot.tokens.typography.map((t) => (
              <div
                key={t.id}
                style={{
                  padding: "8px 11px",
                  borderRadius: "8px",
                  background: "#fcfbf7",
                  border: t.driftDetected ? "1px solid #fed7aa" : "1px solid #e6e3da",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                  fontSize: "12.5px",
                }}
              >
                <span>
                  <strong>{t.role}</strong> · {t.fontSizePx}px / {t.fontWeight} (lh {t.lineHeight}) ·{" "}
                  <span style={{ color: "#657082" }}>{t.fontFamily}</span>
                </span>
                <span style={{ fontSize: "11.5px", color: t.driftDetected ? "#b45309" : "#3c4453" }}>
                  {t.usageCount}× · {t.pageTitles.join(", ")}
                  {t.driftDetected ? " · Drift" : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(activeTab === "tokens" || activeTab === "spacing") && (
        <div
          data-testid="ds-spacing-view"
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div>
            <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>
              Spacing Tokens ({snapshot.tokens.spacing.length})
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {snapshot.tokens.spacing.map((sp) => (
                <div
                  key={sp.id}
                  style={{
                    padding: "7px 11px",
                    borderRadius: "8px",
                    background: "#fcfbf7",
                    border: sp.isOutlier ? "1px solid #fed7aa" : "1px solid #e6e3da",
                    fontSize: "12px",
                  }}
                >
                  <strong>{sp.valuePx}px</strong> ({sp.usageCount}×) · {sp.pageTitles.join(", ")}
                  {sp.isOutlier && <span style={{ color: "#b45309" }}> · Outlier</span>}
                </div>
              ))}
              {snapshot.tokens.spacing.length === 0 && (
                <span style={{ fontSize: "12.5px", color: "#657082" }}>
                  No explicit padding/margin tokens extracted across pages.
                </span>
              )}
            </div>
          </div>

          <div>
            <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>
              Corner Radius Tokens ({snapshot.tokens.radii.length})
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {snapshot.tokens.radii.map((rad) => (
                <div
                  key={rad.id}
                  style={{
                    padding: "7px 11px",
                    borderRadius: "8px",
                    background: "#fcfbf7",
                    border: rad.inconsistentRoles.length > 0 ? "1px solid #fed7aa" : "1px solid #e6e3da",
                    fontSize: "12px",
                  }}
                >
                  <strong>{rad.valuePx}px</strong> · {rad.componentRoles.join(", ")} · {rad.usageCount}×
                </div>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "6px" }}>
              Shadows ({snapshot.tokens.shadows.length})
            </div>
            {snapshot.tokens.shadows.length > 0 ? (
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {snapshot.tokens.shadows.map((sh) => (
                  <div
                    key={sh.id}
                    style={{
                      padding: "7px 11px",
                      borderRadius: "8px",
                      background: "#fcfbf7",
                      border: "1px solid #e6e3da",
                      fontSize: "12px",
                    }}
                  >
                    <strong>{sh.elevationLabel}:</strong> <code>{sh.value}</code> ({sh.usageCount}×)
                  </div>
                ))}
              </div>
            ) : (
              <span style={{ fontSize: "12px", color: "#657082" }}>
                No CSS shadow tokens observed across analyzed pages.
              </span>
            )}
          </div>
        </div>
      )}

      {/* TAB: COMPONENTS */}
      {activeTab === "components" && (
        <div
          data-testid="ds-components-view"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(220px, 1fr) minmax(260px, 1.35fr)",
            gap: "12px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              padding: "10px",
              borderRadius: "10px",
              background: "#ffffff",
              border: "1px solid #e6e3da",
            }}
          >
            {snapshot.components.map((comp) => {
              const active = selectedComponent?.id === comp.id;
              return (
                <button
                  key={comp.id}
                  type="button"
                  data-testid={`ds-component-item-${comp.id}`}
                  onClick={() => setSelectedComponentId(comp.id)}
                  style={{
                    textAlign: "left",
                    padding: "9px 11px",
                    borderRadius: "8px",
                    border: active ? "1px solid #111622" : "1px solid #e6e3da",
                    background: active ? "#111622" : "#fcfbf7",
                    color: active ? "#ffffff" : "#111622",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "12.5px",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{comp.name}</div>
                    <div style={{ fontSize: "11px", color: active ? "#cbd5e1" : "#657082" }}>
                      Used {comp.occurrences} times · {comp.pageIds.length} pages · {comp.variants.length} variant{comp.variants.length === 1 ? "" : "s"}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: "10px",
                      fontWeight: 600,
                      padding: "2px 6px",
                      borderRadius: "5px",
                      background:
                        comp.driftClassification === "accidental-inconsistency"
                          ? "#fff7ed"
                          : "#edf5ef",
                      color:
                        comp.driftClassification === "accidental-inconsistency"
                          ? "#b45309"
                          : "#166534",
                    }}
                  >
                    {comp.driftClassification === "accidental-inconsistency"
                      ? "Inconsistent"
                      : comp.driftClassification === "intentional-variants"
                        ? "Intentional"
                        : "Consistent"}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedComponent && (
            <div
              data-testid="ds-component-detail"
              style={{
                padding: "14px",
                borderRadius: "10px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                fontSize: "12.5px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <strong style={{ fontSize: "15px" }}>{selectedComponent.name}</strong>
                <span style={{ fontSize: "11.5px", color: "#657082" }}>
                  Pages: {selectedComponent.pageTitles.join(", ")}
                </span>
              </div>

              {selectedComponent.differences.length > 0 && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "8px",
                    background: "#fff7ed",
                    border: "1px solid #fed7aa",
                    color: "#9a3412",
                  }}
                >
                  <strong>Detected differences:</strong> {selectedComponent.differences.join(" · ")}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {selectedComponent.variants.map((variant) => (
                  <div
                    key={variant.variantId}
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      background: "#fcfbf7",
                      border: "1px solid #e6e3da",
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>
                      {variant.label} ({variant.occurrenceCount}× on {variant.pageTitles.join(", ")})
                    </div>
                    <div style={{ fontSize: "11.5px", color: "#475569", marginTop: "2px" }}>
                      {variant.dimensions.widthPx}×{variant.dimensions.heightPx}px · bg{" "}
                      {variant.colors.backgroundColor ?? "transparent"} · text{" "}
                      {variant.colors.color ?? "inherit"}
                      {variant.borderRadiusPx !== undefined ? ` · radius ${variant.borderRadiusPx}px` : ""}
                      {variant.paddingPx !== undefined ? ` · padding ${variant.paddingPx}px` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: CONSISTENCY */}
      {activeTab === "consistency" && (
        <div data-testid="ds-consistency-view" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "8px",
            }}
          >
            {categoryEntries.map((entry) => {
              const selected = entry.category === selectedCategory;
              return (
                <button
                  key={entry.category}
                  type="button"
                  data-testid={`ds-consistency-cat-${entry.category}`}
                  onClick={() => setSelectedCategory(entry.category)}
                  style={{
                    textAlign: "left",
                    padding: "11px 13px",
                    borderRadius: "10px",
                    border: selected ? "2px solid #111622" : "1px solid #e6e3da",
                    background: "#ffffff",
                    cursor: "pointer",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  <div style={{ fontSize: "12px", color: "#657082" }}>{entry.label}</div>
                  <div style={{ fontSize: "20px", fontWeight: 700, color: "#111622", marginTop: "2px" }}>
                    {entry.score}
                  </div>
                </button>
              );
            })}
          </div>

          <div
            data-testid="ds-consistency-evidence-box"
            style={{
              padding: "14px",
              borderRadius: "10px",
              background: "#ffffff",
              border: "1px solid #e6e3da",
              fontSize: "13px",
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: "6px" }}>
              {snapshot.consistency.explanations[selectedCategory].label} —{" "}
              {snapshot.consistency.explanations[selectedCategory].score}/100
            </div>
            <ul style={{ margin: 0, paddingLeft: "18px", color: "#3c4453", lineHeight: 1.5 }}>
              {snapshot.consistency.explanations[selectedCategory].evidence.map((ev, i) => (
                <li key={i}>{ev}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* TAB: ISSUES (Follows Gocara issue card pattern) */}
      {activeTab === "issues" && (
        <div data-testid="ds-issues-view" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {snapshot.issues.length === 0 ? (
            <div
              style={{
                padding: "16px",
                borderRadius: "10px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                fontSize: "13.5px",
                color: "#166534",
              }}
            >
              No cross-page consistency issues detected across {snapshot.pagesAnalyzed} screens.
            </div>
          ) : (
            snapshot.issues.map((issue) => {
              const sev = severityStyle(issue.severity);
              const conf = confidenceBadgeStyle(issue.confidence);
              return (
                <article
                  key={issue.id}
                  data-testid={`ds-issue-card-${issue.id}`}
                  style={{
                    padding: "16px",
                    borderRadius: "12px",
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    fontSize: "13px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: "6px",
                          background: sev.bg,
                          border: `1px solid ${sev.border}`,
                          color: sev.color,
                          fontSize: "11px",
                          fontWeight: 700,
                        }}
                      >
                        {sev.label}
                      </span>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: "6px",
                          background: conf.bg,
                          border: `1px solid ${conf.border}`,
                          color: conf.color,
                          fontSize: "11px",
                          fontWeight: 600,
                        }}
                      >
                        {conf.label}
                      </span>
                      <strong style={{ fontSize: "14.5px", color: "#111622" }}>{issue.title}</strong>
                    </div>

                    {issue.recommendationId && (
                      <button
                        type="button"
                        data-testid={`ds-issue-preview-btn-${issue.id}`}
                        onClick={() => setPreviewedRecId(issue.recommendationId ?? null)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: "8px",
                          background: "#111622",
                          border: "none",
                          color: "#ffffff",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Preview Fix
                      </button>
                    )}
                  </div>

                  <div>
                    <strong>Problem:</strong> {issue.problem}
                  </div>
                  <div>
                    <strong>Why it matters:</strong> {issue.whyItMatters}
                  </div>
                  <div>
                    <strong>Affected pages:</strong> {issue.affectedPageTitles.join(", ")}
                  </div>
                  <div>
                    <strong>Evidence:</strong> {issue.evidence.join(" · ")}
                  </div>
                  <div>
                    <strong>How to Fix:</strong> {issue.recommendedFix}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB: RECOMMENDATIONS */}
      {activeTab === "recommendations" && (
        <div data-testid="ds-recommendations-view" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {snapshot.recommendations.length === 0 ? (
            <div
              style={{
                padding: "16px",
                borderRadius: "10px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                fontSize: "13.5px",
                color: "#475569",
              }}
            >
              No global standardization recommendations required for the current screens.
            </div>
          ) : (
            snapshot.recommendations.map((rec) => {
              const conf = confidenceBadgeStyle(rec.confidence);
              return (
                <div
                  key={rec.id}
                  data-testid={`ds-rec-card-${rec.id}`}
                  style={{
                    padding: "16px",
                    borderRadius: "12px",
                    background: "#ffffff",
                    border: "1px solid #e6e3da",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                    gap: "12px",
                    fontSize: "13px",
                  }}
                >
                  <div style={{ flex: "1 1 380px", display: "flex", flexDirection: "column", gap: "6px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "15px", color: "#111622" }}>{rec.title}</strong>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: "6px",
                          background: conf.bg,
                          border: `1px solid ${conf.border}`,
                          color: conf.color,
                          fontSize: "11px",
                          fontWeight: 600,
                        }}
                      >
                        {conf.label}
                      </span>
                    </div>
                    <p style={{ margin: 0, color: "#3c4453" }}>{rec.description}</p>
                    <div style={{ fontSize: "12px", color: "#475569" }}>
                      <strong>Affected pages:</strong> {rec.affectedPageTitles.join(", ")} ·{" "}
                      <strong>Expected impact:</strong> {rec.expectedConsistencyImpact}
                    </div>
                    <div style={{ fontSize: "12px", color: "#657082" }}>
                      Before: {rec.beforeSummary} → After: {rec.afterSummary}
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid={`ds-preview-change-btn-${rec.id}`}
                    onClick={() => setPreviewedRecId(rec.id)}
                    style={{
                      padding: "8px 14px",
                      borderRadius: "8px",
                      background: "#111622",
                      border: "none",
                      color: "#ffffff",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Preview Change
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* NON-DESTRUCTIVE GLOBAL FIX PREVIEW PANEL */}
      {globalFixPreview && (
        <div
          data-testid="design-system-fix-preview"
          style={{
            padding: "16px",
            borderRadius: "12px",
            background: "#ffffff",
            border: "2px solid #111622",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            fontSize: "13px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
            <div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "#b45309",
                  fontFamily: "var(--gc-font-mono, monospace)",
                }}
              >
                Non-Destructive Global Fix Preview
              </span>
              <h4 style={{ margin: "3px 0 0 0", fontSize: "15.5px", fontWeight: 600 }}>
                {globalFixPreview.recommendation.title}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setPreviewedRecId(null)}
              style={{
                padding: "5px 10px",
                borderRadius: "7px",
                background: "#fcfbf7",
                border: "1px solid #e6e3da",
                fontSize: "12px",
                cursor: "pointer",
              }}
            >
              Dismiss
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "10px",
            }}
          >
            <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#fcfbf7", border: "1px solid #e6e3da" }}>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#657082" }}>BEFORE</div>
              <div style={{ marginTop: "3px" }}>{globalFixPreview.recommendation.beforeSummary}</div>
            </div>
            <div style={{ padding: "10px 12px", borderRadius: "8px", background: "#edf5ef", border: "1px solid #c5decb" }}>
              <div style={{ fontSize: "11px", fontWeight: 700, color: "#166534" }}>AFTER (CANONICAL)</div>
              <div style={{ marginTop: "3px", color: "#111622" }}>{globalFixPreview.recommendation.afterSummary}</div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {globalFixPreview.affectedPages.map((pg) => (
              <div
                key={pg.pageId}
                style={{
                  padding: "8px 10px",
                  borderRadius: "8px",
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  fontSize: "12px",
                }}
              >
                <strong>{pg.pageTitle}:</strong>{" "}
                {pg.changes
                  .map(
                    (c) =>
                      `${c.elementLabel} (${c.property}: ${c.beforeValue} → ${c.afterValue})`,
                  )
                  .join("; ")}
              </div>
            ))}
          </div>

          {globalFixPreview.safety.blockedReasons.length > 0 && (
            <div
              style={{
                padding: "8px 10px",
                borderRadius: "8px",
                background: "#fff7ed",
                border: "1px solid #fed7aa",
                fontSize: "12px",
                color: "#9a3412",
              }}
            >
              Safety filter preserved {globalFixPreview.safety.skippedPatchesCount} change(s):{" "}
              {globalFixPreview.safety.blockedReasons.join(" · ")}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
            <span style={{ fontSize: "12px", color: "#657082" }}>
              Staging does not change UX scores. Review, Approve, and Validate is required afterward.
            </span>
            <button
              type="button"
              data-testid="ds-stage-global-fix-btn"
              disabled={!globalFixPreview.safety.safe}
              onClick={() => {
                onApplyGlobalFix(globalFixPreview);
                setPreviewedRecId(null);
              }}
              style={{
                padding: "8px 16px",
                borderRadius: "8px",
                background: globalFixPreview.safety.safe ? "#111622" : "#94a3b8",
                border: "none",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: 600,
                cursor: globalFixPreview.safety.safe ? "pointer" : "not-allowed",
              }}
            >
              Stage {globalFixPreview.safety.applicablePatchesCount} Change(s) to Review →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
