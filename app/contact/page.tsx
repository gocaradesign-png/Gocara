"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import {
  OFFICIAL_SUPPORT_EMAIL,
  INQUIRY_TYPES,
  type ContactFormData,
  validateContactForm,
  buildMailtoUrl,
} from "@/lib/support/contact-helpers";

export default function ContactPage() {
  const [formData, setFormData] = useState<ContactFormData>({
    fullName: "",
    email: "",
    inquiryType: "technical-support",
    subject: "",
    message: "",
  });

  const [errors, setErrors] = useState<Partial<Record<keyof ContactFormData, string>>>({});
  const [copied, setCopied] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(OFFICIAL_SUPPORT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validation = validateContactForm(formData);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    const mailto = buildMailtoUrl(formData);
    window.location.href = mailto;
    setSubmitted(true);
  }

  return (
    <AppShell currentPage="Contact">
      <main className="workspace-content" style={{ maxWidth: "980px", margin: "0 auto", padding: "36px 28px" }}>
        <header className="page-header" style={{ marginBottom: "32px" }}>
          <div>
            <p className="eyebrow">GET IN TOUCH</p>
            <h1 style={{ fontSize: "34px", letterSpacing: "-0.03em", fontWeight: 700, color: "#111622" }}>
              Official Gocara Support
            </h1>
            <p className="page-description" style={{ fontSize: "15px", color: "#3c4453", maxWidth: "620px" }}>
              Have questions, technical feedback, or enterprise requests? Reach out directly to the Gocara engineering team.
            </p>
          </div>
          <Link href="/about" className="button button-secondary">
            About Gocara &amp; FAQ →
          </Link>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "28px", alignItems: "start" }}>
          {/* Direct Support Info Card */}
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <div className="luxury-card" style={{ padding: "24px" }}>
              <span
                style={{
                  background: "#f7f5ed",
                  border: "1px solid #e6e3da",
                  color: "#111622",
                  fontSize: "12px",
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: "6px",
                  marginBottom: "10px",
                  display: "inline-block",
                }}
              >
                Direct Inbox
              </span>
              <h3 style={{ fontSize: "20px", fontWeight: 700, margin: "4px 0 8px", color: "#111622" }}>
                Official Communication
              </h3>
              <p style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.6", margin: "0 0 16px" }}>
                Messages submitted here route directly to our core engineering inbox:
              </p>

              <div
                style={{
                  background: "#fcfbf7",
                  border: "1px solid #e6e3da",
                  borderRadius: "10px",
                  padding: "12px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  marginBottom: "16px",
                }}
              >
                <div style={{ fontFamily: "var(--gc-font-mono, monospace)", fontSize: "13px", fontWeight: 600, color: "#111622", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {OFFICIAL_SUPPORT_EMAIL}
                </div>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={handleCopyEmail}
                  style={{ fontSize: "13px", padding: "6px 12px" }}
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>

              <div style={{ fontSize: "14px", color: "#3c4453", lineHeight: "1.7" }}>
                <div>⏱ <strong style={{ color: "#111622" }}>Response SLA:</strong> Within 24 business hours</div>
                <div style={{ marginTop: "4px" }}>🔒 <strong style={{ color: "#111622" }}>Privacy:</strong> We never share or sell contact details</div>
              </div>
            </div>

            <div className="luxury-card" style={{ padding: "24px" }}>
              <h4 style={{ fontSize: "18px", fontWeight: 600, margin: "0 0 8px", color: "#111622" }}>
                Looking for answers quickly?
              </h4>
              <p style={{ fontSize: "14px", color: "#3c4453", margin: "0 0 16px", lineHeight: "1.6" }}>
                Check out our interactive guide or browse the frequently asked questions.
              </p>
              <div style={{ display: "flex", gap: "10px" }}>
                <Link href="/guide" className="button button-secondary">
                  Guide
                </Link>
                <Link href="/about" className="button button-secondary">
                  FAQ
                </Link>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="luxury-card" style={{ padding: "32px" }}>
            <h3 style={{ fontSize: "22px", fontWeight: 700, margin: "0 0 6px", color: "#111622" }}>
              Send an Inquiry
            </h3>
            <p style={{ fontSize: "14px", color: "#3c4453", margin: "0 0 22px" }}>
              Fill out the details below to launch your pre-formatted email message.
            </p>

            {submitted ? (
              <div style={{ textAlign: "center", padding: "32px 16px" }}>
                <div style={{ fontSize: "36px", marginBottom: "12px" }}>📬</div>
                <h4 style={{ fontSize: "20px", fontWeight: 700, color: "#111622", margin: "0 0 8px" }}>
                  Email Client Launched
                </h4>
                <p style={{ fontSize: "15px", color: "#3c4453", lineHeight: "1.6", margin: "0 0 20px" }}>
                  Your email client has been opened with your pre-populated message addressed to{" "}
                  <strong style={{ color: "#111622" }}>{OFFICIAL_SUPPORT_EMAIL}</strong>. Send the email from your client to finalize submission.
                </p>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setSubmitted(false)}
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="form-fullName">Full Name</label>
                  <input
                    id="form-fullName"
                    type="text"
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="Alex Morgan"
                    style={{ borderColor: errors.fullName ? "#ef4444" : undefined }}
                  />
                  {errors.fullName && <small style={{ color: "#dc2626", fontSize: "13px" }}>{errors.fullName}</small>}
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="form-email">Email Address</label>
                  <input
                    id="form-email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="alex@company.com"
                    style={{ borderColor: errors.email ? "#ef4444" : undefined }}
                  />
                  {errors.email && <small style={{ color: "#dc2626", fontSize: "13px" }}>{errors.email}</small>}
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="form-inquiryType">Inquiry Type</label>
                  <select
                    id="form-inquiryType"
                    value={formData.inquiryType}
                    onChange={(e) => setFormData({ ...formData, inquiryType: e.target.value as ContactFormData["inquiryType"] })}
                  >
                    {INQUIRY_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="form-subject">Subject</label>
                  <input
                    id="form-subject"
                    type="text"
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    placeholder="Summary of inquiry or question"
                    style={{ borderColor: errors.subject ? "#ef4444" : undefined }}
                  />
                  {errors.subject && <small style={{ color: "#dc2626", fontSize: "13px" }}>{errors.subject}</small>}
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label htmlFor="form-message">Message</label>
                  <textarea
                    id="form-message"
                    rows={5}
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder="Please include relevant project context, URLs, or specifics…"
                    style={{ resize: "vertical", borderColor: errors.message ? "#ef4444" : undefined }}
                  />
                  {errors.message && <small style={{ color: "#dc2626", fontSize: "13px" }}>{errors.message}</small>}
                </div>

                <button type="submit" className="button button-primary" style={{ padding: "12px", marginTop: "4px" }}>
                  Send via {OFFICIAL_SUPPORT_EMAIL}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </AppShell>
  );
}
