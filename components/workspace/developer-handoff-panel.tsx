"use client";

import React, { useMemo, useState } from "react";
import type {
  CodeGenerationStatus,
  ComponentHandoff,
  DeveloperHandoff,
} from "@/lib/domain/code-generation";

export interface DeveloperHandoffPanelProps {
  handoff: DeveloperHandoff | null;
  codeStatus: CodeGenerationStatus;
  generatedCodeVersion?: string | null;
}

type HandoffTab = "overview" | "tokens" | "components" | "responsive" | "accessibility";

function getStatusPresentation(status: CodeGenerationStatus): {
  label: string;
  bg: string;
  border: string;
  color: string;
} {
  switch (status) {
    case "generated":
      return {
        label: "Generated",
        bg: "#edf5ef",
        border: "#c5decb",
        color: "#166534",
      };
    case "ready":
      return {
        label: "Ready",
        bg: "#eff6ff",
        border: "#bfdbfe",
        color: "#1d4ed8",
      };
    case "generating":
      return {
        label: "Generating…",
        bg: "#fef9c3",
        border: "#fde047",
        color: "#854d0e",
      };
    case "outdated":
      return {
        label: "Outdated · Regenerate",
        bg: "#fff7ed",
        border: "#fed7aa",
        color: "#b45309",
      };
    case "failed":
      return {
        label: "Failed",
        bg: "#fef2f2",
        border: "#fecaca",
        color: "#b91c1c",
      };
    case "unavailable":
    default:
      return {
        label: "Unavailable",
        bg: "#f3f4f6",
        border: "#e5e7eb",
        color: "#4b5563",
      };
  }
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderComponentNode(
  node: ComponentHandoff,
  depth: number,
  selectedId: string,
  onSelect: (id: string) => void,
): React.ReactNode {
  const isSelected = node.id === selectedId;
  return (
    <div key={node.id} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
      <button
        type="button"
        data-testid={`handoff-component-node-${node.id}`}
        onClick={() => onSelect(node.id)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          width: "100%",
          textAlign: "left",
          padding: "7px 10px",
          paddingLeft: `${10 + depth * 14}px`,
          borderRadius: "8px",
          border: isSelected ? "1px solid #111622" : "1px solid #e6e3da",
          background: isSelected ? "#111622" : "#fcfbf7",
          color: isSelected ? "#ffffff" : "#111622",
          cursor: "pointer",
          fontSize: "12.5px",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
          <span
            style={{
              fontSize: "10px",
              fontWeight: 700,
              padding: "2px 6px",
              borderRadius: "5px",
              background: isSelected ? "rgba(255,255,255,0.16)" : "#ece8dc",
              color: isSelected ? "#ffffff" : "#3c4453",
              fontFamily: "var(--gc-font-mono, monospace)",
              flexShrink: 0,
            }}
          >
            {node.kind}
          </span>
          <span
            style={{
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {node.name}
          </span>
        </span>
        <span
          style={{
            fontSize: "11px",
            color: isSelected ? "#cbd5e1" : "#657082",
            fontFamily: "var(--gc-font-mono, monospace)",
            flexShrink: 0,
          }}
        >
          {node.dimensions.widthPx}×{node.dimensions.heightPx}
        </span>
      </button>
      {node.children.length > 0 &&
        node.children.map((child) =>
          renderComponentNode(child, depth + 1, selectedId, onSelect),
        )}
    </div>
  );
}

export function DeveloperHandoffPanel({
  handoff,
  codeStatus,
  generatedCodeVersion,
}: DeveloperHandoffPanelProps) {
  const [activeTab, setActiveTab] = useState<HandoffTab>("overview");
  const [selectedComponentId, setSelectedComponentId] = useState<string>("");
  const [copiedTokenFormat, setCopiedTokenFormat] = useState<"css" | "json" | null>(null);

  const selectedComponent = useMemo(() => {
    if (!handoff || handoff.components.length === 0) return null;
    return (
      handoff.components.find((comp) => comp.id === selectedComponentId) ??
      handoff.components[0]!
    );
  }, [handoff, selectedComponentId]);

  if (!handoff) {
    return null;
  }

  const statusMeta = getStatusPresentation(codeStatus);
  const colorEntries = [
    { role: "Canvas Background", hex: handoff.tokens.colors.canvasBackground },
    { role: "Surface", hex: handoff.tokens.colors.surface },
    { role: "Primary", hex: handoff.tokens.colors.primary },
    { role: "Secondary", hex: handoff.tokens.colors.secondary },
    { role: "Accent", hex: handoff.tokens.colors.accent },
    { role: "Text", hex: handoff.tokens.colors.text },
    { role: "Muted Text", hex: handoff.tokens.colors.mutedText },
    { role: "Border", hex: handoff.tokens.colors.border },
    { role: "Hover Surface", hex: handoff.tokens.colors.interactiveStates.hoverBackground },
    { role: "Focus Outline", hex: handoff.tokens.colors.interactiveStates.focusOutline },
  ].filter((item): item is { role: string; hex: string } => Boolean(item.hex));

  async function handleCopyTokens(format: "css" | "json") {
    if (!handoff) return;
    const text = format === "css" ? handoff.tokensCss : handoff.tokensJson;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTokenFormat(format);
      setTimeout(() => setCopiedTokenFormat(null), 2000);
    } catch {
      setCopiedTokenFormat(null);
    }
  }

  const responsiveBadgeLabel =
    handoff.responsive.evidenceStatus === "available"
      ? "Responsive evidence: Available"
      : handoff.responsive.evidenceStatus === "partial"
        ? "Responsive evidence: Partial"
        : "Responsive evidence: Not available";

  const tabs: Array<{ id: HandoffTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "tokens", label: "Design Tokens" },
    { id: "components", label: `Components (${handoff.components.length})` },
    { id: "responsive", label: "Responsive" },
    { id: "accessibility", label: "Accessibility" },
  ];

  return (
    <div
      data-testid="developer-handoff-panel"
      style={{
        borderRadius: "12px",
        background: "#fcfbf7",
        border: "1px solid #e6e3da",
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
      }}
    >
      {/* Header & Canonical Metadata */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div>
          <div
            style={{
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "#657082",
              fontFamily: "var(--gc-font-mono, monospace)",
            }}
          >
            Developer Handoff Specification
          </div>
          <h4 style={{ margin: "3px 0 0 0", fontSize: "15.5px", fontWeight: 600, color: "#111622" }}>
            Canonical Approved Design · Rev #{handoff.approvedRevision}
          </h4>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span
            data-testid="code-generation-status-badge"
            style={{
              fontSize: "11.5px",
              fontWeight: 600,
              padding: "4px 10px",
              borderRadius: "999px",
              background: statusMeta.bg,
              border: `1px solid ${statusMeta.border}`,
              color: statusMeta.color,
            }}
          >
            {statusMeta.label}
          </span>
          {generatedCodeVersion && (
            <span
              style={{
                fontSize: "11px",
                padding: "4px 8px",
                borderRadius: "6px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                color: "#475569",
                fontFamily: "var(--gc-font-mono, monospace)",
              }}
            >
              {generatedCodeVersion}
            </span>
          )}
        </div>
      </div>

      {/* Key Handoff Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
          gap: "8px",
        }}
      >
        <div
          style={{
            padding: "9px 11px",
            borderRadius: "8px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
          }}
        >
          <div style={{ fontSize: "11px", color: "#657082" }}>Validation</div>
          <div style={{ fontSize: "13px", fontWeight: 600, color: "#166534", marginTop: "2px" }}>
            {handoff.validationStatus === "passed" ? "Passed" : handoff.validationStatus}
          </div>
        </div>
        <div
          style={{
            padding: "9px 11px",
            borderRadius: "8px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
          }}
        >
          <div style={{ fontSize: "11px", color: "#657082" }}>Audit Score</div>
          <div
            style={{
              fontSize: "13px",
              fontWeight: 600,
              color: "#111622",
              marginTop: "2px",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {handoff.auditScore}/100
          </div>
        </div>
        <div
          style={{
            padding: "9px 11px",
            borderRadius: "8px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
          }}
        >
          <div style={{ fontSize: "11px", color: "#657082" }}>Source &amp; Hash</div>
          <div
            style={{
              fontSize: "12px",
              fontWeight: 600,
              color: "#111622",
              marginTop: "2px",
              fontFamily: "var(--gc-font-mono, monospace)",
            }}
          >
            {handoff.source} · {handoff.approvedDesignHash.slice(0, 8)}
          </div>
        </div>
        <div
          style={{
            padding: "9px 11px",
            borderRadius: "8px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
          }}
        >
          <div style={{ fontSize: "11px", color: "#657082" }}>Validated At</div>
          <div style={{ fontSize: "12.5px", fontWeight: 600, color: "#111622", marginTop: "2px" }}>
            {formatShortDate(handoff.validatedAt)}
          </div>
        </div>
      </div>

      {/* Handoff Section Tabs */}
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }} role="tablist" aria-label="Developer handoff sections">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`handoff-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: isActive ? "1px solid #111622" : "1px solid #e6e3da",
                background: isActive ? "#111622" : "#ffffff",
                color: isActive ? "#ffffff" : "#3c4453",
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

      {/* Tab Content */}
      {activeTab === "overview" && (
        <div
          data-testid="handoff-overview-content"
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
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            {colorEntries.slice(0, 6).map((item) => (
              <div
                key={item.role}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "4px 9px",
                  borderRadius: "7px",
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  fontSize: "12px",
                }}
              >
                <span
                  style={{
                    width: "12px",
                    height: "12px",
                    borderRadius: "3px",
                    background: item.hex,
                    border: "1px solid rgba(17,22,34,0.18)",
                  }}
                />
                <span style={{ color: "#3c4453", fontWeight: 500 }}>{item.role}</span>
                <code style={{ color: "#111622", fontFamily: "var(--gc-font-mono, monospace)" }}>
                  {item.hex}
                </code>
              </div>
            ))}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "10px",
              fontSize: "12.5px",
              color: "#3c4453",
            }}
          >
            <div>
              <strong style={{ color: "#111622" }}>Container:</strong>{" "}
              {handoff.tokens.layout.containerWidthPx}×{handoff.tokens.layout.containerHeightPx}px
            </div>
            <div>
              <strong style={{ color: "#111622" }}>Typography:</strong>{" "}
              {handoff.tokens.typography.fontFamily} ({handoff.tokens.typography.scale.length} levels)
            </div>
            <div>
              <strong style={{ color: "#111622" }}>Exact Spacing (px):</strong>{" "}
              {handoff.tokens.spacing.valuesPx.join(", ") || "None extracted"}
            </div>
            <div>
              <strong style={{ color: "#111622" }}>Radii (px):</strong>{" "}
              {handoff.tokens.radius.valuesPx.join(", ") || "0"}
            </div>
          </div>

          {handoff.limitations.length > 0 && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: "8px",
                background: "#fcfbf7",
                border: "1px solid #e6e3da",
                fontSize: "12px",
                color: "#475569",
                lineHeight: 1.45,
              }}
            >
              {handoff.limitations.map((item, idx) => (
                <div key={idx}>• {item}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "tokens" && (
        <div
          data-testid="handoff-tokens-content"
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ fontSize: "13px", fontWeight: 600, color: "#111622" }}>
              Exact Measured Design Tokens (no silent rounding)
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                data-testid="handoff-copy-css-tokens-btn"
                onClick={() => void handleCopyTokens("css")}
                style={{
                  padding: "5px 11px",
                  borderRadius: "7px",
                  border: "1px solid #d5d1c5",
                  background: copiedTokenFormat === "css" ? "#166534" : "#fcfbf7",
                  color: copiedTokenFormat === "css" ? "#ffffff" : "#111622",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {copiedTokenFormat === "css" ? "✓ Copied CSS" : "Copy CSS Variables"}
              </button>
              <button
                type="button"
                data-testid="handoff-copy-json-tokens-btn"
                onClick={() => void handleCopyTokens("json")}
                style={{
                  padding: "5px 11px",
                  borderRadius: "7px",
                  border: "1px solid #d5d1c5",
                  background: copiedTokenFormat === "json" ? "#166534" : "#fcfbf7",
                  color: copiedTokenFormat === "json" ? "#ffffff" : "#111622",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {copiedTokenFormat === "json" ? "✓ Copied JSON" : "Copy JSON"}
              </button>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(165px, 1fr))",
              gap: "8px",
            }}
          >
            {colorEntries.map((item) => (
              <div
                key={item.role}
                style={{
                  padding: "8px 10px",
                  borderRadius: "8px",
                  border: "1px solid #e6e3da",
                  background: "#fcfbf7",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <span
                  style={{
                    width: "22px",
                    height: "22px",
                    borderRadius: "6px",
                    background: item.hex,
                    border: "1px solid rgba(17,22,34,0.18)",
                    flexShrink: 0,
                  }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "11px", color: "#657082" }}>{item.role}</div>
                  <div
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      color: "#111622",
                      fontFamily: "var(--gc-font-mono, monospace)",
                    }}
                  >
                    {item.hex}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div>
            <div style={{ fontSize: "12px", fontWeight: 600, color: "#111622", marginBottom: "6px" }}>
              Typography Scale · {handoff.tokens.typography.fontFamily}
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {handoff.tokens.typography.scale.map((entry) => (
                <div
                  key={`${entry.role}-${entry.fontSizePx}`}
                  style={{
                    padding: "6px 10px",
                    borderRadius: "7px",
                    background: "#fcfbf7",
                    border: "1px solid #e6e3da",
                    fontSize: "12px",
                    color: "#111622",
                  }}
                >
                  <strong>{entry.role}:</strong> {entry.fontSizePx}px / {entry.fontWeight} (lh {entry.lineHeight})
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
              gap: "8px",
              fontSize: "12px",
              color: "#3c4453",
            }}
          >
            <div>
              <strong>Paddings:</strong> {handoff.tokens.spacing.paddingValuesPx.map((v) => `${v}px`).join(", ") || "—"}
            </div>
            <div>
              <strong>Gaps:</strong> {handoff.tokens.spacing.gapValuesPx.map((v) => `${v}px`).join(", ") || "—"}
            </div>
            <div>
              <strong>Radii:</strong> {handoff.tokens.radius.valuesPx.map((v) => `${v}px`).join(", ") || "0px"}
            </div>
            <div>
              <strong>Borders / Shadows:</strong> {handoff.tokens.borders.length} borders · {handoff.tokens.shadows.length} shadows
            </div>
          </div>
        </div>
      )}

      {activeTab === "components" && (
        <div
          data-testid="handoff-components-content"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(220px, 1fr) minmax(240px, 1.25fr)",
            gap: "12px",
          }}
        >
          <div
            style={{
              padding: "10px",
              borderRadius: "10px",
              background: "#ffffff",
              border: "1px solid #e6e3da",
              maxHeight: "300px",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            {handoff.componentTree.map((node) =>
              renderComponentNode(
                node,
                0,
                selectedComponent?.id ?? "",
                setSelectedComponentId,
              ),
            )}
          </div>

          {selectedComponent && (
            <div
              data-testid="handoff-component-inspector"
              style={{
                padding: "14px",
                borderRadius: "10px",
                background: "#ffffff",
                border: "1px solid #e6e3da",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                fontSize: "12.5px",
                color: "#3c4453",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <strong style={{ fontSize: "14px", color: "#111622" }}>
                  {selectedComponent.name} ({selectedComponent.kind})
                </strong>
                <code style={{ fontSize: "11px", color: "#657082" }}>
                  #{selectedComponent.elementId}
                </code>
              </div>

              {selectedComponent.figmaNodeId && (
                <div>
                  <strong>Figma Node:</strong> <code>{selectedComponent.figmaNodeId}</code>
                </div>
              )}

              <div>
                <strong>Dimensions:</strong> {selectedComponent.dimensions.widthPx}×
                {selectedComponent.dimensions.heightPx}px
                {selectedComponent.dimensions.paddingPx !== undefined
                  ? ` · padding ${selectedComponent.dimensions.paddingPx}px`
                  : ""}
                {selectedComponent.dimensions.alignment
                  ? ` · align ${selectedComponent.dimensions.alignment}`
                  : ""}
              </div>

              {selectedComponent.typography && (
                <div>
                  <strong>Typography:</strong> {selectedComponent.typography.fontFamily} ·{" "}
                  {selectedComponent.typography.fontSizePx}px / {selectedComponent.typography.fontWeight}
                </div>
              )}

              <div>
                <strong>Colors:</strong> text {selectedComponent.colors.color ?? "inherit"} · bg{" "}
                {selectedComponent.colors.backgroundColor ?? "transparent"}
                {selectedComponent.colors.borderColor
                  ? ` · border ${selectedComponent.colors.borderColor}`
                  : ""}
              </div>

              <div>
                <strong>Border / Radius:</strong>{" "}
                {selectedComponent.border
                  ? `${selectedComponent.border.widthPx}px ${selectedComponent.border.style} ${selectedComponent.border.color}`
                  : "none"}
                {selectedComponent.radiusPx !== undefined ? ` · radius ${selectedComponent.radiusPx}px` : ""}
              </div>

              <div>
                <strong>States:</strong> {selectedComponent.states.join(", ")}
              </div>

              {selectedComponent.assetMetadata && (
                <div
                  style={{
                    padding: "7px 10px",
                    borderRadius: "7px",
                    background: "#edf5ef",
                    border: "1px solid #c5decb",
                    color: "#166534",
                    fontSize: "12px",
                  }}
                >
                  Preserved {selectedComponent.assetMetadata.role}: &ldquo;{selectedComponent.assetMetadata.label}&rdquo;
                  {selectedComponent.assetMetadata.needsManualSupply
                    ? " (supply verified binary/SVG in assets/)"
                    : ""}
                </div>
              )}

              {selectedComponent.accessibilityNotes.length > 0 && (
                <div>
                  <strong>Accessibility Notes:</strong>{" "}
                  {selectedComponent.accessibilityNotes.join(" · ")}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === "responsive" && (
        <div
          data-testid="handoff-responsive-content"
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            fontSize: "12.5px",
            color: "#3c4453",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <span
              data-testid="handoff-responsive-status"
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
                background:
                  handoff.responsive.evidenceStatus === "available" ? "#edf5ef" : "#fff7ed",
                border:
                  handoff.responsive.evidenceStatus === "available"
                    ? "1px solid #c5decb"
                    : "1px solid #fed7aa",
                color:
                  handoff.responsive.evidenceStatus === "available" ? "#166534" : "#b45309",
              }}
            >
              {responsiveBadgeLabel}
            </span>
          </div>
          <p style={{ margin: 0, color: "#111622" }}>{handoff.responsive.summary}</p>
          <div><strong>Desktop:</strong> {handoff.responsive.desktopBehavior}</div>
          <div><strong>Tablet:</strong> {handoff.responsive.tabletBehavior}</div>
          <div><strong>Mobile:</strong> {handoff.responsive.mobileBehavior}</div>
          {handoff.responsive.behaviors.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: "18px", display: "flex", flexDirection: "column", gap: "4px" }}>
              {handoff.responsive.behaviors.map((rule, idx) => (
                <li key={idx}>
                  {rule.rule}{" "}
                  <span style={{ fontSize: "11px", color: "#657082" }}>
                    ({rule.source})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {activeTab === "accessibility" && (
        <div
          data-testid="handoff-accessibility-content"
          style={{
            padding: "14px",
            borderRadius: "10px",
            background: "#ffffff",
            border: "1px solid #e6e3da",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            fontSize: "12.5px",
            color: "#3c4453",
          }}
        >
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
                background: handoff.accessibility.contrastStatus === "pass" ? "#edf5ef" : "#fff7ed",
                border: handoff.accessibility.contrastStatus === "pass" ? "1px solid #c5decb" : "1px solid #fed7aa",
                color: handoff.accessibility.contrastStatus === "pass" ? "#166534" : "#b45309",
              }}
            >
              Contrast: {handoff.accessibility.contrastStatus.toUpperCase()}
            </span>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
                background: handoff.accessibility.readableTypographyPass ? "#edf5ef" : "#fff7ed",
                border: handoff.accessibility.readableTypographyPass ? "1px solid #c5decb" : "1px solid #fed7aa",
                color: handoff.accessibility.readableTypographyPass ? "#166534" : "#b45309",
              }}
            >
              Typography Readability: {handoff.accessibility.readableTypographyPass ? "Pass" : "Review"}
            </span>
          </div>

          <p style={{ margin: 0, color: "#111622" }}>{handoff.accessibility.contrastSummary}</p>

          {handoff.accessibility.targetSizeChecks.length > 0 && (
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {handoff.accessibility.targetSizeChecks.map((check) => (
                <span
                  key={check.elementId}
                  style={{
                    padding: "4px 8px",
                    borderRadius: "6px",
                    background: check.passesMinimum ? "#edf5ef" : "#fef2f2",
                    border: check.passesMinimum ? "1px solid #c5decb" : "1px solid #fecaca",
                    color: check.passesMinimum ? "#166534" : "#b91c1c",
                    fontSize: "11.5px",
                    fontWeight: 600,
                  }}
                >
                  {check.label}: {check.heightPx}px {check.passesMinimum ? "✓ ≥44px" : "<44px"}
                </span>
              ))}
            </div>
          )}

          {handoff.accessibility.semanticRecommendations.length > 0 && (
            <div>
              <strong style={{ color: "#111622" }}>Semantic &amp; Keyboard Notes:</strong>
              <ul style={{ margin: "4px 0 0 0", paddingLeft: "18px" }}>
                {handoff.accessibility.semanticRecommendations.map((item, idx) => (
                  <li key={`sem-${idx}`}>{item}</li>
                ))}
                {handoff.accessibility.keyboardAndFocusNotes.map((item, idx) => (
                  <li key={`kbd-${idx}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {handoff.accessibility.imageAltRequirements.length > 0 && (
            <div>
              <strong style={{ color: "#111622" }}>Image Alt Requirements:</strong>
              <ul style={{ margin: "4px 0 0 0", paddingLeft: "18px" }}>
                {handoff.accessibility.imageAltRequirements.map((item) => (
                  <li key={item.elementId}>
                    <strong>{item.label}:</strong> {item.requirement}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
