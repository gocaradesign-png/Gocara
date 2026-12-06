import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OFFICIAL_SUPPORT_EMAIL,
  INQUIRY_TYPES,
  validateContactForm,
  buildMailtoUrl,
  type ContactFormData,
} from "./contact-helpers.ts";

describe("Support Contact Helpers", () => {
  it("should have official support email configured accurately", () => {
    assert.equal(OFFICIAL_SUPPORT_EMAIL, "srinudhigadhari@gmail.com");
  });

  it("should define all 4 inquiry categories", () => {
    assert.equal(INQUIRY_TYPES.length, 4);
    const ids = INQUIRY_TYPES.map((t) => t.id);
    assert.ok(ids.includes("technical-support"));
    assert.ok(ids.includes("enterprise-security"));
    assert.ok(ids.includes("feature-feedback"));
    assert.ok(ids.includes("partnership"));
  });

  it("should reject invalid contact form submissions with actionable error messages", () => {
    const invalidData: ContactFormData = {
      fullName: "",
      email: "invalid-email",
      inquiryType: "technical-support",
      subject: "hi",
      message: "short",
    };

    const result = validateContactForm(invalidData);
    assert.equal(result.valid, false);
    assert.ok(result.errors.fullName?.includes("full name"));
    assert.ok(result.errors.email?.includes("valid email"));
    assert.ok(result.errors.subject?.includes("at least 3 characters"));
    assert.ok(result.errors.message?.includes("at least 10 characters"));
  });

  it("should reject invalid or unsupported inquiry types", () => {
    const data = {
      fullName: "Alex Rivera",
      email: "alex@example.com",
      inquiryType: "invalid-category" as unknown as ContactFormData["inquiryType"],
      subject: "Question about enterprise deployment",
      message: "We need custom on-premise installation support.",
    };

    const result = validateContactForm(data);
    assert.equal(result.valid, false);
    assert.ok(result.errors.inquiryType?.includes("valid inquiry type"));
  });

  it("should accept valid form submissions", () => {
    const validData: ContactFormData = {
      fullName: "Elena Rostova",
      email: "elena.rostova@designlab.io",
      inquiryType: "technical-support",
      subject: "Issue connecting Figma Bridge Plugin",
      message: "The 6-character sync code did not register on Figma Web.",
    };

    const result = validateContactForm(validData);
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, {});
  });

  it("should construct well-formed mailto URLs targeting official support inbox", () => {
    const data: ContactFormData = {
      fullName: "Marcus Vance",
      email: "marcus@vancecorp.com",
      inquiryType: "enterprise-security",
      subject: "Self-Hosted SSRF Firewall Inquiry",
      message: "Can we configure custom CIDR blocks for internal subnets?",
    };

    const mailto = buildMailtoUrl(data);
    assert.ok(mailto.startsWith(`mailto:${OFFICIAL_SUPPORT_EMAIL}?`));
    assert.ok(mailto.includes(encodeURIComponent("[Gocara Enterprise Security & Self-Hosted API] Self-Hosted SSRF Firewall Inquiry")));
    assert.ok(mailto.includes(encodeURIComponent("marcus@vancecorp.com")));
    assert.ok(mailto.includes(encodeURIComponent(OFFICIAL_SUPPORT_EMAIL)));
  });
});
