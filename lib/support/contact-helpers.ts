export const OFFICIAL_SUPPORT_EMAIL = "srinudhigadhari@gmail.com";

export const INQUIRY_TYPES = [
  { id: "technical-support", label: "Technical Support & Troubleshooting" },
  { id: "enterprise-security", label: "Enterprise Security & Self-Hosted API" },
  { id: "feature-feedback", label: "Feature Request & UX Feedback" },
  { id: "partnership", label: "Partnership & Commercial License" },
] as const;

export type InquiryType = (typeof INQUIRY_TYPES)[number]["id"];

export interface ContactFormData {
  fullName: string;
  email: string;
  inquiryType: InquiryType;
  subject: string;
  message: string;
}

export interface ContactFormValidation {
  valid: boolean;
  errors: Partial<Record<keyof ContactFormData, string>>;
}

export function validateContactForm(data: ContactFormData): ContactFormValidation {
  const errors: Partial<Record<keyof ContactFormData, string>> = {};

  if (!data.fullName || typeof data.fullName !== "string" || !data.fullName.trim()) {
    errors.fullName = "Please enter your full name.";
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!data.email || typeof data.email !== "string" || !emailRegex.test(data.email.trim())) {
    errors.email = "Please enter a valid email address.";
  }

  const validTypes = INQUIRY_TYPES.map((t) => t.id);
  if (!data.inquiryType || !validTypes.includes(data.inquiryType)) {
    errors.inquiryType = "Please select a valid inquiry type.";
  }

  if (!data.subject || typeof data.subject !== "string" || data.subject.trim().length < 3) {
    errors.subject = "Subject must be at least 3 characters long.";
  }

  if (!data.message || typeof data.message !== "string" || data.message.trim().length < 10) {
    errors.message = "Message must be at least 10 characters long.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function buildMailtoUrl(data: ContactFormData): string {
  const typeLabel = INQUIRY_TYPES.find((t) => t.id === data.inquiryType)?.label || "General Inquiry";
  const subjectLine = `[Gocara ${typeLabel}] ${data.subject.trim()}`;
  const bodyText = `Name: ${data.fullName.trim()}
Email: ${data.email.trim()}
Inquiry Type: ${typeLabel}

Message:
${data.message.trim()}

---
Sent via Gocara Official Support Portal
Destination: ${OFFICIAL_SUPPORT_EMAIL}`;

  return `mailto:${OFFICIAL_SUPPORT_EMAIL}?subject=${encodeURIComponent(subjectLine)}&body=${encodeURIComponent(bodyText)}`;
}
