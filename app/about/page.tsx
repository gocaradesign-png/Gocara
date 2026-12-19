import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { FaqAccordion } from "@/components/faq-accordion";
import { CodeIcon, ShieldIcon, SyncIcon } from "@/components/ui/icons";
import { OFFICIAL_SUPPORT_EMAIL } from "@/lib/support/contact-helpers";

export default function AboutPage() {
  return (
    <AppShell currentPage="About">
      <main className="workspace-content" style={{ maxWidth: "1060px", margin: "0 auto", padding: "32px 24px" }}>
        {/* Mission Statement */}
        <header className="page-header" style={{ marginBottom: "32px" }}>
          <div>
            <p className="eyebrow">About Gocara</p>
            <h1 style={{ fontSize: "32px", letterSpacing: "-0.025em", fontWeight: 500, color: "#111622" }}>
              Design audits connected to production code
            </h1>
            <p className="page-description" style={{ fontSize: "15px", color: "#3c4453", maxWidth: "740px", lineHeight: "1.6" }}>
              Gocara connects static UI mockups, website captures, and Figma frames to evidence-based audits and clean exported code.
            </p>
          </div>
          <Link href="/guide" className="button button-secondary">
            View Interactive Guide →
          </Link>
        </header>

        {/* 3 Core Principles Grid */}
        <section style={{ marginBottom: "48px" }}>
          <h2 style={{ fontSize: "22px", fontWeight: 500, color: "#111622", marginBottom: "16px", letterSpacing: "-0.02em" }}>
            Foundational principles
          </h2>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "20px" }}>
            <div className="luxury-card" style={{ padding: "24px" }}>
              <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#f7f5ed", border: "1px solid #e6e3da", color: "#111622", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "12px" }}>
                <SyncIcon size={18} />
              </div>
              <h3 style={{ fontSize: "16px", fontWeight: 500, color: "#111622", margin: "0 0 8px" }}>
                Explicit two-way sync
              </h3>
              <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.6", margin: 0 }}>
                Figma updates flow through the Gocara Bridge plugin only after you approve the mutation manifest, with full undo support.
              </p>
            </div>

            <div className="luxury-card" style={{ padding: "24px" }}>
              <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#f7f5ed", border: "1px solid #e6e3da", color: "#111622", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "12px" }}>
                <ShieldIcon size={18} />
              </div>
              <h3 style={{ fontSize: "16px", fontWeight: 500, color: "#111622", margin: "0 0 8px" }}>
                SSRF-protected captures
              </h3>
              <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.6", margin: 0 }}>
                Website captures enforce multi-layer URL validation so private IP subnets, loopbacks, and metadata endpoints remain blocked.
              </p>
            </div>

            <div className="luxury-card" style={{ padding: "24px" }}>
              <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#f7f5ed", border: "1px solid #e6e3da", color: "#111622", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "12px" }}>
                <CodeIcon size={18} />
              </div>
              <h3 style={{ fontSize: "16px", fontWeight: 500, color: "#111622", margin: "0 0 8px" }}>
                Validated code handoff
              </h3>
              <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.6", margin: 0 }}>
                HTML, React, Next.js, Flutter, and Android templates generate strictly from the validated design snapshot.
              </p>
            </div>
          </div>
        </section>

        {/* Interactive FAQ Section */}
        <section style={{ marginBottom: "48px" }}>
          <div style={{ marginBottom: "20px" }}>
            <p className="eyebrow">Common questions</p>
            <h2 style={{ fontSize: "24px", fontWeight: 500, color: "#111622", margin: "0 0 6px", letterSpacing: "-0.02em" }}>
              Frequently asked questions
            </h2>
            <p style={{ fontSize: "14px", color: "#3c4453", margin: 0 }}>
              Architecture, scoring logic, and integrations in Gocara.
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
                {OFFICIAL_SUPPORT_EMAIL}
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
