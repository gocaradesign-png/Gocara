"use client";

import { useState } from "react";
import {
  OFFICIAL_SUPPORT_EMAIL,
  INQUIRY_TYPES,
  type ContactFormData,
  validateContactForm,
  buildMailtoUrl,
} from "@/lib/support/contact-helpers";
import { GocaraLogo } from "./brand/gocara-logo";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function SupportContactModal({ isOpen, onClose }: Props) {
  const [formData, setFormData] = useState<ContactFormData>({
    fullName: "",
    email: "",
    inquiryType: "technical-support",
    subject: "",
    message: "",
  });

  const [errors, setErrors] = useState<Partial<Record<keyof ContactFormData, string>>>({});
  const [copied, setCopied] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);

  if (!isOpen) return null;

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
    setSentSuccess(true);
  }

  return (
    <div
      className="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog" style={{ maxWidth: "520px", maxHeight: "90vh", overflowY: "auto" }}>
        <div className="dialog-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
              <GocaraLogo variant="icon-only" size={22} inverted idSuffix="support-modal" />
              <h2 id="support-modal-title" style={{ margin: 0 }}>Contact Gocara Team</h2>
            </div>
            <p style={{ margin: 0 }}>Direct inquiry routing to our core engineering team.</p>
          </div>
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            aria-label="Close dialog"
            style={{ padding: "4px 8px", fontSize: "14px" }}
          >
            ✕
          </button>
        </div>

        {/* Email banner with quick copy */}
        <div
          style={{
            background: "#f7f5ed",
            border: "1px solid #e6e3da",
            borderRadius: "10px",
            padding: "12px 14px",
            marginBottom: "18px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <span style={{ fontSize: "12px", color: "#657082", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Direct Inbox:
            </span>
            <div style={{ fontSize: "15px", fontWeight: 600, color: "#111622" }}>
              {OFFICIAL_SUPPORT_EMAIL}
            </div>
          </div>
          <button
            type="button"
            className="button button-secondary"
            onClick={handleCopyEmail}
            style={{ fontSize: "13px", padding: "6px 12px" }}
          >
            {copied ? "Copied!" : "Copy Email"}
          </button>
        </div>

        {sentSuccess ? (
          <div style={{ padding: "24px 16px", textAlign: "center" }}>
            <div style={{ fontSize: "32px", marginBottom: "8px" }}>📬</div>
            <h3 style={{ fontSize: "18px", fontWeight: 700, color: "#111622", margin: "0 0 8px" }}>
              Email Client Launched
            </h3>
            <p style={{ fontSize: "15px", color: "#3c4453", lineHeight: "1.6", margin: "0 0 16px" }}>
              Your default email client has been opened with your pre-formatted inquiry addressed to <strong>{OFFICIAL_SUPPORT_EMAIL}</strong>.
            </p>
            <button type="button" className="button button-primary" onClick={onClose} style={{ width: "100%" }}>
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="contact-fullName">Your Name</label>
              <input
                id="contact-fullName"
                type="text"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                placeholder="Jane Designer"
                style={{ width: "100%", padding: "8px 12px", border: errors.fullName ? "1px solid #ef4444" : "1px solid #d5d1c5", borderRadius: "8px" }}
              />
              {errors.fullName && <small className="input-error">{errors.fullName}</small>}
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="contact-email">Email Address</label>
              <input
                id="contact-email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="jane@company.com"
                style={{ width: "100%", padding: "8px 12px", border: errors.email ? "1px solid #ef4444" : "1px solid #d5d1c5", borderRadius: "8px" }}
              />
              {errors.email && <small className="input-error">{errors.email}</small>}
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="contact-inquiryType">Inquiry Category</label>
              <select
                id="contact-inquiryType"
                value={formData.inquiryType}
                onChange={(e) => setFormData({ ...formData, inquiryType: e.target.value as ContactFormData["inquiryType"] })}
                style={{ width: "100%", padding: "10px 12px", border: "1px solid #d5d1c5", borderRadius: "8px", background: "#fcfbf7", color: "#111622" }}
              >
                {INQUIRY_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="contact-subject">Subject</label>
              <input
                id="contact-subject"
                type="text"
                value={formData.subject}
                onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                placeholder="Brief summary of inquiry"
                style={{ width: "100%", padding: "8px 12px", border: errors.subject ? "1px solid #ef4444" : "1px solid var(--line)", borderRadius: "6px" }}
              />
              {errors.subject && <small className="input-error">{errors.subject}</small>}
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label htmlFor="contact-message">Message / Details</label>
              <textarea
                id="contact-message"
                rows={4}
                value={formData.message}
                onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                placeholder="Please include any relevant project URLs or reproduction steps…"
                style={{ width: "100%", padding: "8px 12px", border: errors.message ? "1px solid #ef4444" : "1px solid var(--line)", borderRadius: "6px", resize: "vertical" }}
              />
              {errors.message && <small className="input-error">{errors.message}</small>}
            </div>

            <div className="dialog-actions" style={{ marginTop: "8px" }}>
              <button type="button" className="button button-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="button button-primary">
                Send to {OFFICIAL_SUPPORT_EMAIL}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
