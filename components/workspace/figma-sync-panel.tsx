"use client";

import React from "react";
import type { FigmaSyncStatusSnapshot } from "@/lib/domain/figma";
import type { FigmaConnectionStatusPayload } from "@/lib/figma/figma-oauth";

export interface FigmaSyncPanelProps {
  connection: FigmaConnectionStatusPayload;
  syncSnapshot: FigmaSyncStatusSnapshot;
  isSyncing: boolean;
  syncError: string | null;
  onConnectFigma: () => void;
  onDisconnectFigma: () => void;
  onSyncToFigma: (forceRetry?: boolean) => void;
  onOpenBridgeModal: () => void;
  onReimportFromFigma?: () => void;
  onGoToValidate: () => void;
}

const STATUS_BADGE: Record<
  FigmaSyncStatusSnapshot["status"],
  { bg: string; color: string; border: string; label: string }
> = {
  "not-connected": {
    bg: "#fff7ed",
    color: "#9a3412",
    border: "#fed7aa",
    label: "Not Connected",
  },
  "authorization-required": {
    bg: "#fef2f2",
    color: "#b91c1c",
    border: "#fecaca",
    label: "Authorization Required",
  },
  ready: {
    bg: "#fcfbf7",
    color: "#111622",
    border: "#d5d1c5",
    label: "Ready to Sync",
  },
  syncing: {
    bg: "#eef2ff",
    color: "#3730a3",
    border: "#c7d2fe",
    label: "Syncing…",
  },
  synced: {
    bg: "#f0fdf4",
    color: "#166534",
    border: "#bbf7d0",
    label: "Synced to Figma",
  },
  stale: {
    bg: "#fffbeb",
    color: "#92400e",
    border: "#fde68a",
    label: "Figma is out of date",
  },
  failed: {
    bg: "#fef2f2",
    color: "#b91c1c",
    border: "#fecaca",
    label: "Sync Failed — Retry",
  },
};

export function FigmaSyncPanel({
  connection,
  syncSnapshot,
  isSyncing,
  syncError,
  onConnectFigma,
  onDisconnectFigma,
  onSyncToFigma,
  onOpenBridgeModal,
  onReimportFromFigma,
  onGoToValidate,
}: FigmaSyncPanelProps) {
  const effectiveStatus = isSyncing ? "syncing" : syncSnapshot.status;
  const badge =
    !syncSnapshot.eligible &&
    syncSnapshot.status === "ready"
      ? {
          bg: "#fff7ed",
          color: "#9a3412",
          border: "#fed7aa",
          label: "Validate & Approve Required",
        }
      : STATUS_BADGE[effectiveStatus];

  const hasSyncedBefore = Boolean(syncSnapshot.lastSyncedLabel);
  const needsAuth =
    !connection.connected ||
    effectiveStatus === "not-connected" ||
    effectiveStatus === "authorization-required";

  return (
    <div
      data-testid="figma-sync-panel"
      style={{
        borderRadius: "14px",
        background: "#fcfbf7",
        border: "1px solid #d5d1c5",
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <div>
          <span
            style={{
              fontSize: "11px",
              fontWeight: 700,
              color: "#111622",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              fontFamily: "var(--gc-font-mono, monospace)",
            }}
          >
            Step 05 · Controlled Figma Sync
          </span>
          <div style={{ fontSize: "12.5px", color: "#657082", marginTop: "2px" }}>
            Only validated <code style={{ fontFamily: "var(--gc-font-mono, monospace)" }}>approvedDesign</code> versions may synchronize back to Figma.
          </div>
        </div>
        <span
          data-testid="figma-sync-status-badge"
          style={{
            fontSize: "11px",
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: "999px",
            background: badge.bg,
            color: badge.color,
            border: `1px solid ${badge.border}`,
          }}
        >
          {badge.label}
        </span>
      </div>

      {/* OAuth Connection Status Row */}
      <div
        data-testid="figma-sync-connection-row"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "10px",
          flexWrap: "wrap",
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "10px",
          padding: "10px 12px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 600, color: "#111622" }}>
            <span
              aria-hidden="true"
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: connection.connected ? "#166534" : "#b45309",
                display: "inline-block",
              }}
            />
            <span>
              {connection.connected
                ? connection.accountLabel || "Connected Figma Account"
                : effectiveStatus === "authorization-required"
                  ? "Figma authorization required"
                  : "Figma not connected"}
            </span>
          </div>
          {connection.connected && syncSnapshot.fileKey && (
            <span style={{ fontSize: "11.5px", color: "#657082", fontFamily: "var(--gc-font-mono, monospace)" }}>
              Target: {syncSnapshot.fileKey}
              {syncSnapshot.nodeId ? ` · Node ${syncSnapshot.nodeId}` : ""}
            </span>
          )}
          {!connection.connected && connection.errorMessage && (
            <span style={{ fontSize: "11.5px", color: "#b91c1c" }}>{connection.errorMessage}</span>
          )}
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          {connection.connected ? (
            <button
              type="button"
              data-testid="figma-panel-disconnect-btn"
              onClick={onDisconnectFigma}
              style={{
                padding: "5px 10px",
                borderRadius: "7px",
                border: "1px solid #d5d1c5",
                background: "#ffffff",
                color: "#3c4453",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              data-testid="figma-panel-connect-btn"
              onClick={onConnectFigma}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: "none",
                background: "#111622",
                color: "#ffffff",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {effectiveStatus === "authorization-required" ? "Reconnect Figma" : "Connect Figma"}
            </button>
          )}
        </div>
      </div>

      {/* Stale / Gate / Error Callout */}
      {(syncSnapshot.reason || syncError) && (
        <div
          data-testid="figma-sync-reason"
          style={{
            padding: "9px 12px",
            borderRadius: "8px",
            fontSize: "12px",
            lineHeight: 1.45,
            background:
              syncError || effectiveStatus === "failed" || effectiveStatus === "authorization-required"
                ? "#fef2f2"
                : effectiveStatus === "stale"
                  ? "#fffbeb"
                  : "#ffffff",
            border:
              syncError || effectiveStatus === "failed" || effectiveStatus === "authorization-required"
                ? "1px solid #fecaca"
                : effectiveStatus === "stale"
                  ? "1px solid #fde68a"
                  : "1px solid #e6e3da",
            color:
              syncError || effectiveStatus === "failed" || effectiveStatus === "authorization-required"
                ? "#b91c1c"
                : effectiveStatus === "stale"
                  ? "#92400e"
                  : "#3c4453",
          }}
        >
          {syncError ?? syncSnapshot.reason}
          {hasSyncedBefore && effectiveStatus === "stale" && syncSnapshot.currentApprovedRevision !== undefined && (
            <div style={{ marginTop: "4px", fontWeight: 600 }}>
              Last synced: {syncSnapshot.lastSyncedLabel} · Current approved: Revision{" "}
              {syncSnapshot.currentApprovedRevision} · Status: Needs Sync
            </div>
          )}
        </div>
      )}

      {/* Primary Action Buttons */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {!syncSnapshot.eligible && !needsAuth && (
            <button
              type="button"
              onClick={onGoToValidate}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                border: "1px solid #d5d1c5",
                background: "#ffffff",
                color: "#111622",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Go to 04 Validate →
            </button>
          )}
          {onReimportFromFigma && (
            <button
              type="button"
              data-testid="figma-reimport-btn"
              onClick={onReimportFromFigma}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                border: "1px solid #d5d1c5",
                background: "#ffffff",
                color: "#3c4453",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Re-import from Figma
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          {syncSnapshot.latestRecord?.status === "synced" && (
            <button
              type="button"
              data-testid="open-figma-bridge-modal-btn"
              onClick={onOpenBridgeModal}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                border: "1px solid #bbf7d0",
                background: "#f0fdf4",
                color: "#166534",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              View Sync Code ({syncSnapshot.latestRecord.syncCode})
            </button>
          )}
          <button
            type="button"
            data-testid="execute-figma-sync-btn"
            disabled={!syncSnapshot.eligible || isSyncing}
            onClick={() => onSyncToFigma(effectiveStatus === "failed")}
            style={{
              padding: "8px 16px",
              borderRadius: "8px",
              border: "none",
              background: "#111622",
              color: "#ffffff",
              fontSize: "12.5px",
              fontWeight: 600,
              opacity: !syncSnapshot.eligible || isSyncing ? 0.5 : 1,
              cursor: isSyncing ? "wait" : !syncSnapshot.eligible ? "not-allowed" : "pointer",
            }}
          >
            {isSyncing
              ? "Syncing Approved Design…"
              : effectiveStatus === "failed"
                ? "Retry Sync"
                : effectiveStatus === "stale"
                  ? "Sync Updated Design to Figma"
                  : effectiveStatus === "synced"
                    ? "Synced to Figma ✓"
                    : "Sync to Figma"}
          </button>
        </div>
      </div>

      {/* Sync History */}
      <div
        data-testid="figma-sync-history"
        style={{
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "10px",
          padding: "10px 12px",
        }}
      >
        <div style={{ fontSize: "12px", fontWeight: 700, color: "#111622", marginBottom: "6px" }}>
          Sync History ({syncSnapshot.history.length})
        </div>
        {syncSnapshot.history.length === 0 ? (
          <div style={{ fontSize: "11.5px", color: "#657082" }}>
            No Figma sync runs recorded for this project yet.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {syncSnapshot.history.slice(0, 6).map((item) => (
              <div
                key={item.id}
                data-testid={`figma-sync-history-item-${item.versionNumber}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                  padding: "6px 8px",
                  borderRadius: "7px",
                  background: item.status === "synced" ? "#fcfbf7" : "#fef2f2",
                  border: item.status === "synced" ? "1px solid #e6e3da" : "1px solid #fecaca",
                  fontSize: "11.5px",
                }}
              >
                <div>
                  <strong style={{ color: "#111622" }}>{item.versionLabel}</strong>
                  <span style={{ color: "#657082" }}>
                    {" "}
                    → Figma ({item.fileKey}
                    {item.nodeId ? ` #${item.nodeId}` : ""})
                  </span>
                  {item.errorMessage && (
                    <div style={{ color: "#b91c1c", fontSize: "11px", marginTop: "2px" }}>
                      {item.errorMessage}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ color: "#657082", fontSize: "11px" }}>
                    {new Date(item.syncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span
                    style={{
                      fontSize: "10.5px",
                      fontWeight: 700,
                      padding: "2px 7px",
                      borderRadius: "999px",
                      background: item.status === "synced" ? "#f0fdf4" : "#fef2f2",
                      color: item.status === "synced" ? "#166534" : "#b91c1c",
                      border: item.status === "synced" ? "1px solid #bbf7d0" : "1px solid #fecaca",
                      textTransform: "capitalize",
                    }}
                  >
                    {item.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
