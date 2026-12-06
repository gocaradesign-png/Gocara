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
                {user?.name ?? "Welcome back"}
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
                ✦ AI-POWERED UX IMPROVEMENT WORKSPACE
              </div>
              <h1 className="gc-hero-headline">
                Less friction.<br />
                Better design.
              </h1>
            </div>

            <div className="gc-hero-right-col">
              <p className="gc-hero-supporting">
                Gocara finds UX problems, explains why they matter, helps you improve the design, and measures the result.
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
                <span className="gc-philosophy-eyebrow">✦ CORE PHILOSOPHY</span>
                <h2 className="gc-philosophy-headline">
                  An audit is a beginning.<br />
                  Not an outcome.
                </h2>
                <p className="gc-philosophy-body">
                  Most UX tools tell you what&apos;s broken and walk away. Gocara helps you understand, fix, and validate in one continuous loop.
                </p>
              </div>

              <div className="gc-philosophy-loop-box">
                <span>The Continuous Loop:</span>
                <strong>Audit → Explain → Improve → Edit → Validate</strong>
              </div>
            </div>
          </div>
        </section>

        {/* 3. INTAKE STRIP ("Start with what you have. Three ways in.") */}
        <section className="gc-intake-section">
          <div className="gc-container">
            <div className="gc-intake-strip">
              <div className="gc-intake-strip-title-col">
                <span>START WITH WHAT YOU HAVE</span>
                <strong>Three ways in.</strong>
              </div>

              <div className="gc-intake-strip-col">
                <span>01 · SCREENSHOT</span>
                <strong>Drop any image</strong>
                <p>Upload JPG, PNG or WEBP up to 8MB. Instant coordinate scanning and attention flow.</p>
              </div>

              <div className="gc-intake-strip-col">
                <span>02 · LIVE WEBSITE</span>
                <strong>Staging or production URL</strong>
                <p>Multi-viewport capture across Desktop, Tablet, and Mobile with SSRF defense.</p>
              </div>

              <div className="gc-intake-strip-col">
                <span>03 · FIGMA FRAME</span>
                <strong>Connect Figma frame</strong>
                <p>Bridge Plugin frame inspection, design token audits, and layer hierarchy extraction.</p>
              </div>
            </div>

            {/* Embedded Live Ingestion Hub */}
            <div style={{ maxWidth: "880px", margin: "40px auto 0" }}>
              <IngestionHub isAuthenticated={isAuthenticated} onRequireAuth={openSignUp} />
            </div>
          </div>
        </section>

        {/* 4. FULL-WIDTH DARK CONTRAST SECTION ("Know why. Know what's next.") */}
        <section className="gc-section-dark">
          <div className="gc-container">
            <div className="gc-dark-top-grid">
              <div>
                <span className="gc-eyebrow gc-eyebrow-dark">✦ AUDIT INTELLIGENCE</span>
                <h2 className="gc-dark-headline">
                  Know why.<br />
                  Know what&apos;s next.
                </h2>
              </div>
              <div>
                <p className="gc-dark-lead">
                  Every recommendation is backed by cognitive ergonomics and verifiable compliance. You see what is broken, why it degrades engagement, and how to fix it.
                </p>
              </div>
            </div>

            {/* 3-Column Feature Cards */}
            <div className="gc-dark-three-col">
              <div className="gc-dark-col-card">
                <strong>Issues, explained.</strong>
                <p>Plain-language cognitive rationale connects detected visual friction to drop-off rates and hesitation.</p>
              </div>
              <div className="gc-dark-col-card">
                <strong>Ideas, made useful.</strong>
                <p>Actionable, 1-click calibrated design token improvements ready for instant review or direct in-canvas editing.</p>
              </div>
              <div className="gc-dark-col-card">
                <strong>Changes, made yours.</strong>
                <p>Full creative control inside the live vector Editor with version snapshots and zero blind changes.</p>
              </div>
            </div>

            {/* Detailed Audit Score Gauges & Highlighted Friction Card */}
            <div className="gc-insight-grid">
              {/* Left Column: Overall UX Benchmark Gauges */}
              <div className="gc-insight-card-left">
                <div>
                  <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#94a3b8" }}>
                    OVERALL UX BENCHMARK
                  </span>
                  <div className="gc-score-display">
                    <span className="gc-score-number">78</span>
                    <span className="gc-score-max">/ 100</span>
                    <span className="gc-score-lift">+16 Potential Lift</span>
                  </div>
                </div>

                <div className="gc-gauge-list">
                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Visual Hierarchy</span>
                      <strong style={{ color: "#10b981" }}>82%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "82%", background: "#10b981" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Color &amp; Contrast</span>
                      <strong style={{ color: "#fbbf24" }}>62% (Warning)</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "62%", background: "#f59e0b" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Tap Targets &amp; Spacing</span>
                      <strong style={{ color: "#fbbf24" }}>71%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "71%", background: "#f59e0b" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Accessibility (WCAG 2.1)</span>
                      <strong style={{ color: "#10b981" }}>84%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "84%", background: "#10b981" }} />
                    </div>
                  </div>

                  <div className="gc-gauge-row">
                    <div className="gc-gauge-label">
                      <span>Cognitive Attention Flow</span>
                      <strong style={{ color: "#10b981" }}>88%</strong>
                    </div>
                    <div className="gc-gauge-bar">
                      <div className="gc-gauge-fill" style={{ width: "88%", background: "#10b981" }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Highlighted Friction Card */}
              <div className="gc-insight-card-right">
                <div>
                  <div className="gc-friction-badge">
                    <span>●</span> Critical Friction #1 · Accessibility
                  </div>

                  <div className="gc-friction-block">
                    <span className="gc-friction-block-title">Detected Problem</span>
                    <p className="gc-friction-text">
                      Primary CTA contrast ratio measures 2.8:1 against the canvas, violating the WCAG 4.5:1 minimum threshold.
                    </p>
                  </div>

                  <div className="gc-friction-block">
                    <span className="gc-friction-block-title">Why It Matters</span>
                    <p className="gc-friction-text">
                      Sub-optimal luminance drops visual discovery speed by 34% in eye-tracking simulations, directly causing first-time users to miss the primary action.
                    </p>
                  </div>

                  <div className="gc-friction-block">
                    <span className="gc-friction-block-title">How Gocara Fixes It</span>
                    <div className="gc-friction-fix-box">
                      <strong style={{ color: "#10b981", display: "block", fontSize: "13px", marginBottom: "4px" }}>
                        1-Click Calibrated Design Token:
                      </strong>
                      <span style={{ fontSize: "12px", color: "#6ee7b7", lineHeight: 1.5 }}>
                        Upgrade fill to #10b981 (8.4:1 contrast ratio) and expand touch envelope to 48px standard.
                      </span>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: "16px", marginTop: "16px" }}>
                  <span style={{ fontSize: "12px", color: "#94a3b8", fontFamily: "var(--gc-font-mono)" }}>
                    Coords: (x: 320, y: 440, w: 220, h: 48)
                  </span>
                  <span style={{ fontSize: "12px", color: "#34d399", fontWeight: 700 }}>
                    +8 pts score lift verified
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. ONE LOOP SECTION ("One loop. No dead ends.") */}
        <section id="how-it-works" className="gc-oneloop-section">
          <div className="gc-container">
            <div className="gc-oneloop-top-grid">
              <div>
                <span className="gc-eyebrow">THE GOCARA WORKFLOW</span>
                <h2 className="gc-oneloop-headline">
                  One loop.<br />
                  No dead ends.
                </h2>
              </div>
              <div>
                <p className="gc-oneloop-lead">
                  Traditional UX tools stop at the audit. Gocara guides you all the way through improvement, editing, and certified validation.
                </p>
              </div>
            </div>

            {/* 3 Column Loop Cards */}
            <div className="gc-oneloop-cards-grid">
              <div className="gc-oneloop-card">
                <h3>Find clarity</h3>
                <div className="gc-oneloop-step-item">
                  <strong>01 · Audit</strong>
                  <p>Evaluates 8 core UX pillars across contrast, touch targets, hierarchy, and layout.</p>
                </div>
                <div className="gc-oneloop-step-item">
                  <strong>02 · Explain</strong>
                  <p>Explains cognitive impact and why visitors struggle or hesitate on key interactions.</p>
                </div>
              </div>

              <div className="gc-oneloop-card">
                <h3>Make a move</h3>
                <div className="gc-oneloop-step-item">
                  <strong>03 · Improve</strong>
                  <p>Calibrated 1-click design token fixes with instant visual preview and contrast lift.</p>
                </div>
                <div className="gc-oneloop-step-item">
                  <strong>04 · Edit</strong>
                  <p>In-browser vector canvas giving designers full creative control over geometry and tokens.</p>
                </div>
              </div>

              <div className="gc-oneloop-card">
                <h3>Close the loop</h3>
                <div className="gc-oneloop-step-item">
                  <strong>05 · Validate</strong>
                  <p>Instant re-audit measures exact score lift from baseline (+24 net points certified).</p>
                </div>
                <div className="gc-oneloop-step-item">
                  <strong>06 · Export</strong>
                  <p>Clean React 19 TSX components with Tailwind classes, design tokens, and audit certificates.</p>
                </div>
              </div>
            </div>

            {/* Interactive 8-Step Workflow Demonstration */}
            <WorkflowDemo />
          </div>
        </section>

        {/* 6. ASYMMETRIC CONTRAST PAIR ("Your judgment. Not autopilot." vs "Don't just change it. Compare it.") */}
        <section className="gc-judgment-compare-section">
          <div className="gc-container">
            <div className="gc-judgment-compare-grid">
              {/* Left Card: Creative Control */}
              <div className="gc-judgment-card">
                <div>
                  <span className="gc-eyebrow">CREATIVE CONTROL</span>
                  <h3>
                    Your judgment.<br />
                    Not autopilot.
                  </h3>
                  <p>
                    Gocara presents transparent recommendations with evidence. You decide whether to accept, refine in the Editor, or reject.
                  </p>

                  <div style={{ background: "#f7f5ed", border: "1px solid var(--gc-warm-border)", borderRadius: "12px", padding: "18px" }}>
                    <span style={{ fontFamily: "var(--gc-font-mono)", fontSize: "11px", fontWeight: 700, color: "var(--gc-warm-muted)", display: "block", marginBottom: "6px" }}>
                      PROPOSED TOKEN MODIFICATION
                    </span>
                    <strong style={{ fontSize: "14px", color: "var(--gc-warm-ink)", display: "block", marginBottom: "4px" }}>
                      Upgrade CTA Fill to #10b981 (8.4:1 WCAG AAA)
                    </strong>
                    <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
                      <button
                        type="button"
                        onClick={() => setControlDecision("approved")}
                        style={{
                          background: controlDecision === "approved" ? "#166534" : "#111622",
                          color: "#ffffff",
                          border: "none",
                          padding: "6px 14px",
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {controlDecision === "approved" ? "✓ Approved" : "Approve Fix"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setControlDecision("edited")}
                        style={{
                          background: controlDecision === "edited" ? "rgba(0,0,0,0.12)" : "#ffffff",
                          color: "var(--gc-warm-ink)",
                          border: "1px solid var(--gc-warm-border)",
                          padding: "6px 14px",
                          borderRadius: "6px",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {controlDecision === "edited" ? "✎ Edited" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setControlDecision("rejected")}
                        style={{
                          background: "transparent",
                          color: controlDecision === "rejected" ? "#ef4444" : "var(--gc-warm-muted)",
                          border: "none",
                          padding: "6px 12px",
                          fontSize: "12px",
                          cursor: "pointer",
                        }}
                      >
                        {controlDecision === "rejected" ? "✕ Rejected" : "Reject"}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="gc-judgment-checks">
                  <div className="gc-judgment-check-item">
                    <span>✓</span> Zero surprise canvas writes or hallucinated overrides
                  </div>
                  <div className="gc-judgment-check-item">
                    <span>✓</span> Full undo/redo history and non-destructive versions
                  </div>
                  <div className="gc-judgment-check-item">
                    <span>✓</span> Version-aware snapshots for team alignment
                  </div>
                </div>
              </div>

              {/* Right Card: Provable Progress (Dark) */}
              <div className="gc-compare-card-dark">
                <div>
                  <span style={{ fontFamily: "var(--gc-font-mono)", fontSize: "11px", fontWeight: 800, color: "var(--gc-lime)", letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: "12px" }}>
                    PROVABLE PROGRESS
                  </span>
                  <h3>
                    Don&apos;t just change it.<br />
                    Compare it.
                  </h3>
                  <p>
                    Replace subjective design arguments with measurable score deltas and compliance certificates.
                  </p>

                  <div className="gc-compare-stat-rows">
                    <div className="gc-compare-stat-row">
                      <span>Baseline Design</span>
                      <strong style={{ color: "#f87171" }}>Score 62 / 100 (Fails WCAG 2.1 AA)</strong>
                    </div>
                    <div className="gc-compare-stat-row">
                      <span>Gocara Refined</span>
                      <strong style={{ color: "var(--gc-lime)" }}>Score 86 / 100 (+24 pts certified)</strong>
                    </div>
                    <div className="gc-compare-stat-row">
                      <span>Resolved Frictions</span>
                      <strong style={{ color: "#34d399" }}>3 issues fixed · Zero regressions</strong>
                    </div>
                    <div className="gc-compare-stat-row">
                      <span>Touch Envelope</span>
                      <strong style={{ color: "#ffffff" }}>Expanded from 28px to 48px hit standard</strong>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid rgba(255,255,255,0.08)", fontSize: "12px", color: "var(--gc-dark-muted)" }}>
                  Verified by Gocara Algorithmic Ergonomics Engine.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. PRODUCTION READY STATEMENT & SUITE */}
        <section id="features" className="gc-ready-section">
          <div className="gc-container">
            <div className="gc-ready-grid">
              <div>
                <span className="gc-eyebrow">PRODUCTION HANDOFF</span>
                <h2 className="gc-ready-headline">
                  Better design.<br />
                  Ready for what&apos;s next.
                </h2>
              </div>
              <div>
                <p className="gc-ready-lead">
                  Deterministic React 19 TSX components with Tailwind utilities, structured design tokens JSON, and audit certificates.
                </p>
              </div>
            </div>

            {/* Feature Visual Grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "20px", marginTop: "44px" }}>
              {FEATURES.map((f) => (
                <div key={f.title} style={{ background: "#ffffff", border: "1px solid var(--gc-warm-border)", borderRadius: "14px", padding: "18px", display: "flex", flexDirection: "column", gap: "12px" }}>
                  {f.visual}
                  <div>
                    <h3 style={{ fontSize: "15px", fontWeight: 700, color: "var(--gc-warm-ink)", margin: "0 0 4px" }}>{f.title}</h3>
                    <p style={{ fontSize: "13px", lineHeight: 1.5, color: "var(--gc-warm-muted)", margin: 0 }}>{f.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 8. EDITORIAL FAQ ("A few things, made clear.") */}
        <section id="resources" className="gc-faq-section">
          <div className="gc-container">
            <div className="gc-faq-grid">
              <div className="gc-faq-title-col">
                <span className="gc-eyebrow">FREQUENTLY ASKED QUESTIONS</span>
                <h2>
                  A few things,<br />
                  made clear.
                </h2>
                <p>
                  Everything you need to know about Gocara&apos;s product model, AI scoring principles, and integrations.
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

        {/* 9. FINAL FULL-WIDTH DARK CTA ("Turn insight into better UX.") */}
        <section id="pricing" className="gc-final-cta-section">
          <div className="gc-container">
            <span className="gc-eyebrow gc-eyebrow-dark">✦ GET STARTED TODAY</span>
            <h2>
              Turn insight<br />
              into better UX.
            </h2>
            <p>
              Find the friction. Fix what matters. Measure the difference.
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
                The AI-powered UX improvement workspace. Go from audit to code with verified score gains.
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
            <span>Enterprise SSRF Defense &amp; WCAG 2.1 AAA Compliant.</span>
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
