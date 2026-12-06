"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { GocaraLogo } from "@/components/brand/gocara-logo";

function LoginForm() {
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "signup" ? "signup" : "signin";
  const rawRedirect = searchParams.get("redirect");
  const redirect =
    rawRedirect && rawRedirect.startsWith("/") && !rawRedirect.startsWith("//")
      ? rawRedirect
      : "/home";

  return (
    <AuthCard
      initialMode={mode}
      redirectTo={redirect}
    />
  );
}

export default function LoginPage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#fcfbf7",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "24px",
        boxSizing: "border-box",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Ambient Warm Tint */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "-100px",
          left: "50%",
          transform: "translateX(-50%)",
          width: "600px",
          height: "320px",
          background: "rgba(204, 243, 129, 0.18)",
          filter: "blur(100px)",
          borderRadius: "50%",
          pointerEvents: "none",
        }}
      />

      {/* Top Header */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          maxWidth: "1100px",
          width: "100%",
          margin: "0 auto",
          zIndex: 10,
        }}
      >
        <Link
          href="/"
          aria-label="Gocara home"
          style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
        >
          <GocaraLogo variant="compact" size={30} inverted idSuffix="login-header" />
        </Link>

        <Link
          href="/"
          style={{
            fontSize: "14px",
            fontWeight: 600,
            color: "#3c4453",
            textDecoration: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            transition: "color 0.15s ease",
          }}
        >
          <span>← Back to Home</span>
        </Link>
      </header>

      {/* Main Centered Auth Card */}
      <main
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          margin: "40px auto",
          width: "100%",
          zIndex: 10,
        }}
      >
        <Suspense fallback={<div style={{ color: "#657082", fontSize: "14px" }}>Loading authentication...</div>}>
          <LoginForm />
        </Suspense>
      </main>

      {/* Footer */}
      <footer
        style={{
          textAlign: "center",
          fontSize: "14px",
          color: "#657082",
          zIndex: 10,
        }}
      >
        <p style={{ margin: 0 }}>
          Gocara UI Audit &amp; Code Engine · Authenticated Workspace Access ·{" "}
          <Link href="/about" style={{ color: "#111622", fontWeight: 600, textDecoration: "underline" }}>
            Security Model
          </Link>
        </p>
      </footer>
    </div>
  );
}
