"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthModal } from "@/components/auth/auth-modal";
import { GocaraLogo } from "@/components/brand/gocara-logo";
import { HeroShowcase } from "@/components/landing/hero-showcase";
import { WorkflowDemo } from "@/components/landing/workflow-demo";
import { IngestionHub } from "@/components/landing/ingestion-hub";
import { FEATURES } from "@/components/landing/product-feature-visuals";
import { useSession } from "@/lib/auth/client";
import {
  computeScrollProgress,
  SCROLL_AUTH_STORAGE_KEY,
  shouldTriggerScrollAuthPrompt,
} from "@/lib/auth/scroll-gate";
import { OFFICIAL_SUPPORT_EMAIL } from "@/lib/support/contact-helpers";
import "./landing.css";

const FAQS = [
  {
    q: "How is Gocara different from a traditional UX audit?",
    a: "Traditional UX audits hand you a static PDF report listing subjective complaints and leave you guessing what to change. Gocara gives you an interactive, continuous workspace: it pinpoints issues with coordinate evidence, explains cognitive friction in plain English, suggests 1-click token fixes, lets you edit live in-canvas, and validates the score lift.",
  },
  {
    q: "Who is Gocara designed for?",
    a: "Gocara is purpose-built for Product Designers, UX/UI Designers, Product Teams, Design Agencies, and Developers who need fast, objective, evidence-backed improvements without getting bogged down in subjective design debates.",
  },
  {
    q: "Will AI change my designs without my permission?",
    a: "Never. Gocara operates on a strict designer-first principle: AI assists, you decide. Every recommendation comes with transparent rationale and token diffs. You can approve a fix, fine-tune properties in the live Editor, or reject it entirely with non-destructive version snapshots.",
  },
  {
    q: "How does the UX Quality Score work?",
    a: "Gocara evaluates designs against 8 objective UX pillars: Color & Contrast (WCAG 2.1 AA/AAA compliance), Minimum Tap Targets (44px touch envelopes), Visual Hierarchy, Layout & Spacing, Alignment, Typography, Accessibility, and Cognitive Saliency Flow. Scores range from 0 to 100 with verified progression tracking.",
  },
  {
    q: "Can I audit live websites and Figma files?",
    a: "Yes. For websites, Gocara captures lossless full-page snapshots across Desktop (1440), Tablet (820), and Mobile (390) protected by enterprise SSRF defense. For Figma, our official Bridge Plugin inspects design tokens, frame hierarchy, and layout constraints directly from your design file.",
  },
  {
    q: "What code can I export from Gocara?",
    a: "You can export production-ready React 19 TSX components with Tailwind utility classes, structured design tokens (JSON), Figma canvas mutations, and executive PDF UX Audit Certificates.",
  },
] as const;

export default function LandingPage() {
  const { user, isLoading } = useSession();
  const isAuthenticated = Boolean(user && !user.isGuest);

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signup");
  const [controlDecision, setControlDecision] = useState<"pending" | "approved" | "edited" | "rejected">("pending");

  function openSignIn() {
    setAuthMode("signin");
    setIsAuthOpen(true);
  }

  function openSignUp() {
    setAuthMode("signup");
    setIsAuthOpen(true);
  }

  // Once-per-session 55% scroll-triggered auth gate for unauthenticated visitors
  useEffect(() => {
    if (isLoading || isAuthenticated) return;

    function handleScroll() {
      const prompted = window.sessionStorage.getItem(SCROLL_AUTH_STORAGE_KEY) === "1";
      const scrollProgress = computeScrollProgress({
        scrollY: window.scrollY,
        viewportHeight: window.innerHeight,
        documentHeight: document.documentElement.scrollHeight,
      });

      if (
        shouldTriggerScrollAuthPrompt({
          scrollProgress,
          isAuthenticated,
          isAuthLoading: isLoading,
          isModalAlreadyOpen: isAuthOpen,
          alreadyPromptedInSession: prompted,
        })
      ) {
        window.sessionStorage.setItem(SCROLL_AUTH_STORAGE_KEY, "1");
        openSignUp();
      }
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isAuthenticated, isLoading, isAuthOpen]);

  const primaryCta = isAuthenticated ? (
    <Link className="gc-btn-lime" href="/home">
      Open Workspace <span aria-hidden="true">→</span>
    </Link>
  ) : (
    <button className="gc-btn-lime" type="button" onClick={openSignUp}>
      Start Free <span aria-hidden="true">→</span>
    </button>
  );

  return (
    <div className="gc-page">
      {/* 1. NAVBAR */}
      <header className="gc-navbar">
        <div className="gc-container gc-nav-inner">
          <Link href="/" className="gc-nav-brand" aria-label="Gocara home">
            <GocaraLogo variant="compact" size={28} idSuffix="landing-nav" />
          </Link>

          <nav className="gc-nav-links" aria-label="Primary navigation">
            <a href="#features">Features</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#resources">Resources</a>
            <a href="#pricing">Pricing</a>
          </nav>

          <div className="gc-nav-actions">
            {!isLoading && isAuthenticated ? (
              <span className="gc-user-greeting" style={{ fontSize: "14px", color: "var(--gc-warm-body)", fontWeight: 500, marginRight: "4px" }}>
                {user?.name ?? "Account"}
              </span>
            ) : (
              <button className="gc-btn-ghost" type="button" onClick={openSignIn}>
                Sign In
              </button>
            )}
            {isAuthenticated ? (
              <Link className="gc-btn-primary" href="/home">
                Go to Workspace <span aria-hidden="true">→</span>
              </Link>
            ) : (
              <button className="gc-btn-primary" type="button" onClick={openSignUp}>
                Start Free <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* 2. HERO — EDITORIAL ASYMMETRIC SECTION */}
        <section className="gc-container gc-hero-section">
          {/* Top Asymmetric Grid: Headline Left + Supporting Copy/CTAs Right */}
          <div className="gc-hero-top-grid">
            <div>
              <div className="gc-eyebrow-badge">
                <span className="gc-badge-dot" />
                UI &amp; UX audit studio
              </div>
              <h1 className="gc-hero-headline">
                Less friction,<br />
                better design
              </h1>
            </div>

            <div className="gc-hero-right-col">
              <p className="gc-hero-supporting">
                Gocara finds UI and UX problems, explains why they matter, helps you refine the design, and measures the result.
              </p>
              <div className="gc-hero-actions">
                {primaryCta}
                <a className="gc-btn-secondary" href="#how-it-works">
                  See Gocara in action <span aria-hidden="true">↓</span>
                </a>
              </div>
            </div>
          </div>

          {/* Visuals Asymmetric Grid: HeroShowcase Workspace (Left) + Lime Philosophy Card (Right) */}
          <div className="gc-hero-visuals-grid">
            <HeroShowcase />

            <div className="gc-hero-philosophy-card">
              <div>
                <span className="gc-philosophy-eyebrow">Core philosophy</span>
                <h2 className="gc-philosophy-headline">
                  An audit is a beginning,<br />
                  not an outcome
                </h2>
                <p className="gc-philosophy-body">
                  Most audit tools flag issues and stop. Gocara helps you inspect, fix, and verify improvements in one continuous loop.
                </p>
              </div>

              <div className="gc-philosophy-loop-box">
                <span>Loop</span>
                <strong>Audit → Explain → Fix → Validate</strong>
              </div>
            </div>
          </div>
        </section>

        {/* 3. INTAKE STRIP */}
        <section className="gc-intake-section">
          <div className="gc-container">
            <div className="gc-intake-strip">
              <div className="gc-intake-strip-title-col">
                <span>Start with what you have</span>
                <strong>Three ways in</strong>
              </div>

              <div className="gc-intake-strip-col">
                <span>01 · Screenshot</span>
                <strong>Drop any image</strong>
                <p>Upload PNG, JPG, or WEBP captures up to 8 MB for spatial mapping and reconstruction.</p>
              </div>

              <div className="gc-intake-strip-col">
                <span>02 · Live website</span>
                <strong>Staging or production URL</strong>
                <p>Full-page capture across Desktop, Tablet, and Mobile with multi-page route discovery.</p>
              </div>

              <div className="gc-intake-strip-col">
                <span>03 · Figma frame</span>
                <strong>Connect Figma frame</strong>
                <p>Direct frame inspection, editable redesign, and mutation sync through the Gocara Bridge plugin.</p>
              </div>
            </div>

            {/* Embedded Live Ingestion Hub */}
            <div style={{ maxWidth: "880px", margin: "40px auto 0" }}>
              <IngestionHub isAuthenticated={isAuthenticated} onRequireAuth={openSignUp} />
            </div>
          </div>
        </section>

        {/* 4. CONTRAST SECTION */}
        <section className="gc-section-dark">
          <div className="gc-container">
            <div className="gc-dark-top-grid">
              <div>
                <span className="gc-eyebrow gc-eyebrow-dark">Audit intelligence</span>
                <h2 className="gc-dark-headline">
                  Know why,<br />
                  know what&apos;s next
                </h2>
              </div>
              <div>
                <p className="gc-dark-lead">
                  Every finding pairs measured visual evidence with clear rationale so you see what is failing contrast or hierarchy, why it hurts usability, and what changes next.
                </p>
              </div>
            </div>

            {/* 3-Column Feature Insights */}
            <div className="gc-dark-three-col">
              <div className="gc-dark-col-card">
                <strong>Issues, explained</strong>
                <p>Plain-language rationale links detected contrast, hierarchy, and spacing flaws to concrete user hesitation.</p>
              </div>
              <div className="gc-dark-col-card">
                <strong>Calibrated token fixes</strong>
                <p>Before → After updates to fills, spacing, and type scale ready for individual review or batch staging.</p>
              </div>
              <div className="gc-dark-col-card">
                <strong>Full manual control</strong>
                <p>Edit properties directly inside the live workspace, compare Before / After, and validate every snapshot.</p>
              </div>
            </div>

            {/* Detailed Audit Score Gauges & Highlighted Friction Card */}
            <div className="gc-insight-grid">
              {/* Left Column: Overall UX Benchmark Gauges */}
              <div className="gc-insight-card-left">
                <div>
                  <span style={{ fontSize: "12px", fontWeight: 500, color: "#9aa4b2" }}>
                    Sample dual-axis breakdown
                  </span>
                  <div className="gc-score-display">
                    <span className="gc-score-number">78</span>
                    <span className="gc-score-max">/ 100</span>
                    <span className="gc-score-lift">+16 potential lift</span>
                  </div>
                </div>

                <div className="gc-gauge-list">
                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Visual Hierarchy</span>
                      <strong style={{ color: "#86efac" }}>82%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "82%", background: "#86efac" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Color &amp; Contrast</span>
                      <strong style={{ color: "#fcd34d" }}>62%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "62%", background: "#f59e0b" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Tap Targets &amp; Spacing</span>
                      <strong style={{ color: "#fcd34d" }}>71%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "71%", background: "#f59e0b" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Accessibility (WCAG 2.1)</span>
                      <strong style={{ color: "#86efac" }}>84%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "84%", background: "#86efac" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Cognitive Attention Flow</span>
                      <strong style={{ color: "#86efac" }}>88%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "88%", background: "#86efac" }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Highlighted Friction Card */}
              <div className="gc-insight-card-right">
                <div>
                  <div className="gc-friction-badge">
                    <span>Issue #1 · Accessibility</span>
                  </div>

                  <div className="gc-friction-block">
                    <span className="gc-friction-block-title">Detected problem</span>
                    <p className="gc-friction-text">
                      Primary CTA contrast ratio measures 2.8:1 against the canvas, below the WCAG 4.5:1 minimum threshold.
                    </p>
                  </div>

                  <div className="gc-friction-block">
                    <span className="gc-friction-block-title">Why it matters</span>
                    <p className="gc-friction-text">
                      Low luminance separation weakens visual prominence and causes first-time visitors to scan past the primary action.
                    </p>
                  </div>

                  <div className="gc-friction-block">
                    <span className="gc-friction-block-title">Recommended fix</span>
                    <div className="gc-friction-fix-box">
                      <strong style={{ color: "#ccf381", display: "block", fontSize: "13px", fontWeight: 500, marginBottom: "4px" }}>
                        Calibrated token update
                      </strong>
                      <span style={{ fontSize: "13px", color: "#d4dae3", lineHeight: 1.5, fontFamily: "var(--gc-font-mono)" }}>
                        Fill #334155 → #111622 (16.4:1 contrast) · height 34px → 48px
                      </span>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: "16px", marginTop: "16px", fontVariantNumeric: "tabular-nums" }}>
                  <span style={{ fontSize: "12px", color: "#9aa4b2", fontFamily: "var(--gc-font-mono)" }}>
                    x: 320, y: 440, 220×48
                  </span>
                  <span style={{ fontSize: "12px", color: "#86efac", fontWeight: 500 }}>
                    +8 pts potential lift
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. ONE LOOP SECTION */}
        <section id="how-it-works" className="gc-oneloop-section">
          <div className="gc-container">
            <div className="gc-oneloop-top-grid">
              <div>
                <span className="gc-eyebrow">Workflow</span>
                <h2 className="gc-oneloop-headline">
                  One loop,<br />
                  no dead ends
                </h2>
              </div>
              <div>
                <p className="gc-oneloop-lead">
                  Most UX tools stop at the audit list. Gocara guides you through remediation, manual editing, validation, and export in one place.
                </p>
              </div>
            </div>

            {/* 3 Column Loop Cards */}
            <div className="gc-oneloop-cards-grid">
              <div className="gc-oneloop-card">
                <h3>Find clarity</h3>
                <div className="gc-oneloop-step-item">
                  <strong>01 · Audit</strong>
                  <p>Evaluates visual craft and usability pillars across contrast, tap targets, hierarchy, and spacing.</p>
                </div>
                <div className="gc-oneloop-step-item">
                  <strong>02 · Explain</strong>
                  <p>Explains why detected visual flaws cause hesitation on key interactions.</p>
                </div>
              </div>

              <div className="gc-oneloop-card">
                <h3>Make a move</h3>
                <div className="gc-oneloop-step-item">
                  <strong>03 · Improve</strong>
                  <p>Calibrated token updates with live Before / After comparison and measured diffs.</p>
                </div>
                <div className="gc-oneloop-step-item">
                  <strong>04 · Edit</strong>
                  <p>Direct property editor giving designers manual control over copy, colors, and sizing.</p>
                </div>
              </div>

              <div className="gc-oneloop-card">
                <h3>Close the loop</h3>
                <div className="gc-oneloop-step-item">
                  <strong>05 · Validate</strong>
                  <p>Re-audit the approved snapshot to verify resolved frictions and measure score recovery.</p>
                </div>
                <div className="gc-oneloop-step-item">
                  <strong>06 · Export</strong>
                  <p>Clean HTML, React, Next.js, Flutter, or Android code, Figma sync, and print certificates.</p>
                </div>
              </div>
            </div>

            {/* Interactive 8-Step Workflow Demonstration */}
            <WorkflowDemo />
          </div>
        </section>

        {/* 6. ASYMMETRIC CONTRAST PAIR */}
        <section className="gc-judgment-compare-section">
          <div className="gc-container">
            <div className="gc-judgment-compare-grid">
              {/* Left Card: Creative Control */}
              <div className="gc-judgment-card">
                <div>
                  <span className="gc-eyebrow">Creative control</span>
                  <h3>
                    Your judgment,<br />
                    not autopilot
                  </h3>
                  <p>
                    Gocara presents transparent recommendations with measured evidence. You decide whether to apply, edit manually, or skip.
                  </p>

                  <div style={{ background: "#f7f5ed", border: "1px solid var(--gc-warm-border)", borderRadius: "12px", padding: "16px" }}>
                    <span style={{ fontFamily: "var(--gc-font-mono)", fontSize: "12px", fontWeight: 500, color: "var(--gc-warm-muted)", display: "block", marginBottom: "4px" }}>
                      Proposed token update
                    </span>
                    <strong style={{ fontSize: "14px", fontWeight: 500, color: "var(--gc-warm-ink)", display: "block", marginBottom: "12px" }}>
                      Upgrade CTA fill to #111622 (16.4:1 contrast)
                    </strong>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => setControlDecision("approved")}
                        style={{
                          background: controlDecision === "approved" ? "#166534" : "#111622",
                          color: "#ffffff",
                          border: "none",
                          padding: "6px 14px",
                          minHeight: "32px",
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: 500,
                          cursor: "pointer",
                        }}
                      >
                        {controlDecision === "approved" ? "Approved" : "Approve fix"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setControlDecision("edited")}
                        style={{
                          background: controlDecision === "edited" ? "#e6e3da" : "#ffffff",
                          color: "var(--gc-warm-ink)",
                          border: "1px solid var(--gc-warm-border)",
                          padding: "6px 14px",
                          minHeight: "32px",
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: 500,
                          cursor: "pointer",
                        }}
                      >
                        {controlDecision === "edited" ? "Edited" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setControlDecision("rejected")}
                        style={{
                          background: "transparent",
                          color: controlDecision === "rejected" ? "#b91c1c" : "var(--gc-warm-muted)",
                          border: "none",
                          padding: "6px 12px",
                          minHeight: "32px",
                          fontSize: "12px",
                          fontWeight: 500,
                          cursor: "pointer",
                        }}
                      >
                        {controlDecision === "rejected" ? "Rejected" : "Reject"}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="gc-judgment-checks">
                  <div className="gc-judgment-check-item">
                    <span>✓</span> Explicit approval before export or Figma sync
                  </div>
                  <div className="gc-judgment-check-item">
                    <span>✓</span> Non-destructive draft and approved snapshot revisions
                  </div>
                  <div className="gc-judgment-check-item">
                    <span>✓</span> Live Before / After comparison before finalizing
                  </div>
                </div>
              </div>

              {/* Right Card: Provable Progress (Carbon) */}
              <div className="gc-compare-card-dark">
                <div>
                  <span style={{ fontFamily: "var(--gc-font-sans)", fontSize: "12px", fontWeight: 500, color: "var(--gc-lime)", display: "block", marginBottom: "12px" }}>
                    Measurable progress
                  </span>
                  <h3>
                    Don&apos;t just change it,<br />
                    compare it
                  </h3>
                  <p>
                    Replace subjective design debates with side-by-side Before / After previews and validated audit deltas.
                  </p>

                  <div className="gc-compare-stat-rows">
                    <div className="gc-compare-stat-row">
                      <span>Baseline design</span>
                      <strong style={{ color: "#fca5a5" }}>Score 62 / 100</strong>
                    </div>
                    <div className="gc-compare-stat-row">
                      <span>Approved snapshot</span>
                      <strong style={{ color: "var(--gc-lime)" }}>Score 86 / 100 (+24 pts)</strong>
                    </div>
                    <div className="gc-compare-stat-row">
                      <span>Resolved frictions</span>
                      <strong style={{ color: "#86efac" }}>3 issues verified resolved</strong>
                    </div>
                    <div className="gc-compare-stat-row">
                      <span>Touch target</span>
                      <strong style={{ color: "#ffffff" }}>28px → 48px minimum height</strong>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid rgba(255,255,255,0.1)", fontSize: "12px", color: "var(--gc-dark-muted)" }}>
                  Verified against the approved snapshot before export
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. PRODUCTION HANDOFF */}
        <section id="features" className="gc-ready-section">
          <div className="gc-container">
            <div className="gc-ready-grid">
              <div>
                <span className="gc-eyebrow">Production handoff</span>
                <h2 className="gc-ready-headline">
                  Better design,<br />
                  ready for what&apos;s next
                </h2>
              </div>
              <div>
                <p className="gc-ready-lead">
                  Export HTML, React, Next.js, Flutter, or Android code strictly from your validated snapshot alongside an executive audit certificate.
                </p>
              </div>
            </div>

            {/* 4 Key Capability Previews */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: "20px", marginTop: "40px" }}>
              {[FEATURES[0], FEATURES[3], FEATURES[7], FEATURES[9]].map((f) => (
                <div key={f.title} style={{ background: "#ffffff", border: "1px solid var(--gc-warm-border)", borderRadius: "12px", padding: "20px", display: "flex", flexDirection: "column", gap: "12px" }}>
                  {f.visual}
                  <div>
                    <h3 style={{ fontSize: "15px", fontWeight: 500, color: "var(--gc-warm-ink)", margin: "0 0 4px" }}>{f.title}</h3>
                    <p style={{ fontSize: "14px", lineHeight: 1.5, color: "var(--gc-warm-muted)", margin: 0 }}>{f.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 8. EDITORIAL FAQ */}
        <section id="resources" className="gc-faq-section">
          <div className="gc-container">
            <div className="gc-faq-grid">
              <div className="gc-faq-title-col">
                <span className="gc-eyebrow">Frequently asked questions</span>
                <h2>
                  A few things,<br />
                  made clear
                </h2>
                <p>
                  Everything you need to know about Gocara&apos;s workflow, scoring model, and integrations.
                </p>
              </div>

              <div className="gc-faq-list">
                {FAQS.map((faq) => (
                  <details key={faq.q} className="gc-faq-item">
                    <summary className="gc-faq-summary">
                      {faq.q}
                      <span aria-hidden="true">+</span>
                    </summary>
                    <p className="gc-faq-body">{faq.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 9. FINAL CONTRAST CTA */}
        <section id="pricing" className="gc-final-cta-section">
          <div className="gc-container">
            <span className="gc-eyebrow gc-eyebrow-dark">Get started</span>
            <h2>
              Turn insight<br />
              into better UX
            </h2>
            <p>
              Find the friction, fix what matters, and measure the difference
            </p>
            {primaryCta}
          </div>
        </section>
      </main>

      {/* 10. MINIMAL FOOTER */}
      <footer className="gc-footer">
        <div className="gc-container">
          <div className="gc-footer-grid">
            <div className="gc-footer-brand-col">
              <GocaraLogo variant="compact" size={26} inverted idSuffix="landing-footer" />
              <p>
                Evidence-led UI and UX audit studio. Go from audit to validated code.
              </p>
            </div>

            <div className="gc-footer-col">
              <strong>Product</strong>
              <a href="#features">Features</a>
              <a href="#how-it-works">How It Works</a>
              <a href="#pricing">Pricing</a>
            </div>

            <div className="gc-footer-col">
              <strong>Resources</strong>
              <Link href="/guide">Documentation</Link>
              <a href="#resources">FAQ</a>
            </div>

            <div className="gc-footer-col">
              <strong>Company</strong>
              <Link href="/about">About</Link>
              <Link href="/contact">Contact</Link>
            </div>

            <div className="gc-footer-col">
              <strong>Legal</strong>
              <a href={`mailto:${OFFICIAL_SUPPORT_EMAIL}?subject=Privacy%20Policy%20Inquiry`}>Privacy</a>
              <a href={`mailto:${OFFICIAL_SUPPORT_EMAIL}?subject=Terms%20of%20Service%20Inquiry`}>Terms</a>
            </div>
          </div>

          <div className="gc-footer-bottom">
            <span>© 2026 Gocara. All rights reserved.</span>
            <span>SSRF-protected captures · Evidence-based WCAG checks</span>
          </div>
        </div>
      </footer>

      {/* Auth Modal integration */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        initialMode={authMode}
        redirectTo="/home"
      />
    </div>
  );
}
