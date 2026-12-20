"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GocaraLogo } from "@/components/brand/gocara-logo";

export function AcceptInviteClient({ token }: { token: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "submitting" | "accepted" | "error">("idle");
  const [message, setMessage] = useState<string>("");

  async function handleAccept() {
    setStatus("submitting");
    setMessage("");
    try {
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; projectId?: string };
      if (!res.ok || !data.ok || !data.projectId) {
        if (res.status === 401) {
          router.push(`/login?redirect=${encodeURIComponent(`/invite/${token}`)}`);
          return;
        }
        throw new Error(data.error ?? "Unable to accept project invitation.");
      }
      setStatus("accepted");
      setMessage("Invitation accepted! Redirecting to project workspace…");
      router.push(`/projects/${data.projectId}`);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Failed to accept invitation.");
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#fcfbf7",
        color: "#111622",
        padding: "56px 20px",
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
      }}
    >
      <div
        style={{
          maxWidth: "480px",
          width: "100%",
          background: "#ffffff",
          border: "1px solid #e6e3da",
          borderRadius: "16px",
          padding: "28px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <GocaraLogo size="sm" variant="full" />
        <h1 style={{ margin: "6px 0 0 0", fontSize: "21px", fontWeight: 700 }}>
          Accept Project Collaboration Invite
        </h1>
        <p style={{ margin: 0, fontSize: "14px", color: "#475569", lineHeight: 1.55 }}>
          Sign in with the email address that received this invitation to join the project team with your assigned role.
        </p>

        {message && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "8px",
              background: status === "error" ? "#fef2f2" : "#edf5ef",
              border: status === "error" ? "1px solid #fecaca" : "1px solid #c5decb",
              color: status === "error" ? "#991b1b" : "#166534",
              fontSize: "13px",
            }}
          >
            {message}
          </div>
        )}

        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            data-testid="accept-invite-btn"
            disabled={status === "submitting" || status === "accepted"}
            onClick={() => void handleAccept()}
            style={{
              padding: "10px 18px",
              borderRadius: "8px",
              background: "#111622",
              border: "none",
              color: "#ffffff",
              fontSize: "13.5px",
              fontWeight: 600,
              cursor: status === "submitting" ? "wait" : "pointer",
            }}
          >
            {status === "submitting" ? "Joining project…" : "Accept Invitation"}
          </button>
          <Link
            href="/projects"
            style={{
              fontSize: "13px",
              color: "#475569",
              textDecoration: "none",
            }}
          >
            Back to Projects
          </Link>
        </div>
      </div>
    </main>
  );
}
