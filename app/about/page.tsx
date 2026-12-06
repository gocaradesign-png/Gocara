import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { FaqAccordion } from "@/components/faq-accordion";

export default function AboutPage() {
  return (
    <AppShell currentPage="About">
      <main className="workspace-content" style={{ maxWidth: "1060px", margin: "0 auto", padding: "36px 28px" }}>
        {/* Mission Statement */}
        <header className="page-header" style={{ marginBottom: "36px" }}>
          <div>
            <p className="eyebrow">ABOUT GOCARA</p>
            <h1 style={{ fontSize: "34px", letterSpacing: "-0.03em", fontWeight: 700, color: "#111622" }}>
              Bridging Vector Canvas &amp; Production Reality
            </h1>
            <p className="page-description" style={{ fontSize: "16px", color: "#3c4453", maxWidth: "740px", lineHeight: "1.6" }}>
              Gocara was engineered to resolve the historic disconnect between static UI mockups, cognitive user experience auditing, and clean, accessible production code.
            </p>
          </div>
          <Link href="/guide" className="button button-secondary">
            View Interactive Guide →
          </Link>
        </header>

        {/* 3 Core Principles Grid */}
        <section style={{ marginBottom: "48px" }}>
          <h2 style={{ fontSize: "24px", fontWeight: 700, color: "#111622", marginBottom: "18px", letterSpacing: "-0.02em" }}>
            Our Foundational Principles
          </h2>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "20px" }}>
            <div className="luxury-card" style={{ padding: "24px" }}>
              <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "#f7f5ed", border: "1px solid #e6e3da", color: "#111622", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "20px", fontWeight: 700, marginBottom: "14px" }}>
                🤝
              </div>
              <h3 style={{ fontSize: "18px", fontWeight: 600, color: "#111622", margin: "0 0 8px" }}>
                Truthful Two-Way Sync
              </h3>
              <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.6", margin: 0 }}>
                Zero hallucinated writes or phantom canvas updates. All Figma changes flow through our official Bridge Plugin with atomic undo history and explicit designer approval.
              </p>
            </div>

            <div className="luxury-card" style={{ padding: "24px" }}>
              <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "#f7f5ed", border: "1px solid #e6e3da", color: "#111622", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "20px", fontWeight: 700, marginBottom: "14px" }}>
                🛡️
              </div>
              <h3 style={{ fontSize: "18px", fontWeight: 600, color: "#111622", margin: "0 0 8px" }}>
                Enterprise SSRF Defense
              </h3>
              <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.6", margin: 0 }}>
                Every website capture and remote URL passes strict multi-layer security filtering. Private IP subnets, loopbacks, and cloud metadata endpoints are strictly blocked by design.
              </p>
            </div>

            <div className="luxury-card" style={{ padding: "24px" }}>
              <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "#f7f5ed", border: "1px solid #e6e3da", color: "#111622", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "20px", fontWeight: 700, marginBottom: "14px" }}>
                ⚡
              </div>
              <h3 style={{ fontSize: "18px", fontWeight: 600, color: "#111622", margin: "0 0 8px" }}>
                Production-Ready Handoff
              </h3>
              <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.6", margin: 0 }}>
                No messy throwaway code. Deterministic HTML5, modular CSS3, and modern React 19 TSX components generated directly from the validated vector document tree.
              </p>
            </div>
          </div>
        </section>

        {/* Interactive FAQ Section */}
        <section style={{ marginBottom: "48px" }}>
          <div style={{ marginBottom: "20px" }}>
            <p className="eyebrow">COMMON INQUIRIES</p>
            <h2 style={{ fontSize: "26px", fontWeight: 700, color: "#111622", margin: "0 0 6px", letterSpacing: "-0.02em" }}>
              Frequently Asked Questions
            </h2>
            <p style={{ fontSize: "15px", color: "#3c4453", margin: 0 }}>
              Everything you need to know about Gocara&apos;s architecture, security model, and integrations.
            </p>
          </div>

          <FaqAccordion />
        </section>

        {/* Bottom Support Callout */}
        <section
          className="luxury-card"
          style={{
            background: "#ffffff",
            border: "1px solid #e6e3da",
            color: "#111622",
            padding: "32px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "20px",
          }}
        >
          <div>
            <h3 style={{ fontSize: "20px", fontWeight: 700, margin: "0 0 8px", color: "#111622" }}>
              Have specific questions or need enterprise support?
            </h3>
            <p style={{ fontSize: "15px", color: "#3c4453", margin: 0 }}>
              Connect directly with our engineering team at{" "}
              <code style={{ color: "#111622", background: "#f7f5ed", border: "1px solid #e6e3da", padding: "3px 8px", borderRadius: "6px" }}>
                srinudhigadhari@gmail.com
              </code>
              .
            </p>
          </div>
          <Link href="/contact" className="button button-primary">
            Contact Support →
          </Link>
        </section>
      </main>
    </AppShell>
  );
}
