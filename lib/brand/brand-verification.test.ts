import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  GOCARA_BRAND_NAME,
  GOCARA_BRAND_NAME_UPPER,
  GOCARA_SUBTITLE,
  GOCARA_SYMBOL_SVG_STRING,
  GOCARA_LOGO_DATA_URI,
  GOCARA_SYMBOL_DATA_URI,
} from "./brand-constants.ts";
import { OFFICIAL_SUPPORT_EMAIL } from "../support/contact-helpers.ts";
import { generateAuditCertificateData } from "../export/audit-certificate.ts";

describe("Gocara Brand & Approved Logo Verification", () => {
  it("should enforce strict brand spelling Gocara and uppercase variants", () => {
    assert.equal(GOCARA_BRAND_NAME, "Gocara");
    assert.equal(GOCARA_BRAND_NAME_UPPER, "GOCARA");
    assert.equal(GOCARA_SUBTITLE, "UI Audit & Code Engine");
  });

  it("should provide well-formed standalone SVG vector markup embedding the approved symbol", () => {
    assert.ok(GOCARA_SYMBOL_SVG_STRING.startsWith("<svg"), "Must start with <svg");
    assert.ok(GOCARA_SYMBOL_SVG_STRING.trim().endsWith("</svg>"), "Must end with </svg>");
    assert.ok(GOCARA_SYMBOL_SVG_STRING.includes('viewBox="0 0 32 32"'), "Must be 32x32 viewbox");
    assert.ok(GOCARA_SYMBOL_SVG_STRING.includes("data:image/png;base64,"), "Must embed approved asset data URI");
  });

  it("should provide valid base64 data URIs for logo and symbol", () => {
    assert.ok(GOCARA_LOGO_DATA_URI.startsWith("data:image/png;base64,"), "Logo must be a valid PNG data URI");
    assert.ok(GOCARA_SYMBOL_DATA_URI.startsWith("data:image/png;base64,"), "Symbol must be a valid PNG data URI");
  });

  it("should have app/icon.svg and public/icon.svg matching the approved Gocara mark", async () => {
    const iconSvgPath = path.join(process.cwd(), "app", "icon.svg");
    const appIcon = await fs.readFile(iconSvgPath, "utf-8");
    assert.ok(appIcon.includes('viewBox="0 0 32 32"'), "app/icon.svg must be 32x32");
    assert.ok(appIcon.includes("data:image/png;base64,"), "app/icon.svg must embed the approved mark");

    const publicIconPath = path.join(process.cwd(), "public", "icon.svg");
    const pubIcon = await fs.readFile(publicIconPath, "utf-8");
    assert.ok(pubIcon.includes('viewBox="0 0 32 32"'), "public/icon.svg must be 32x32");
    assert.ok(pubIcon.includes("data:image/png;base64,"), "public/icon.svg must embed the approved mark");
  });

  it("should enforce Gocara spelling in metadata and certificate statements", async () => {
    const layoutPath = path.join(process.cwd(), "app", "layout.tsx");
    const layoutContent = await fs.readFile(layoutPath, "utf-8");
    assert.ok(layoutContent.includes('default: "Gocara"'), "Root layout default title must be Gocara");
    assert.ok(layoutContent.includes('template: "%s · Gocara"'), "Root layout template must use Gocara");

    const cert = generateAuditCertificateData({
      projectId: "proj-brand-check",
      projectName: "Gocara Verification Workspace",
      baselineScore: 70,
      currentScore: 88,
    });
    assert.equal(cert.verificationStamp.statement, "Audited & Verified via Gocara Intelligence Engine");
    assert.ok(cert.verificationStamp.engineName.startsWith("Gocara Intelligence"));
    assert.ok(cert.verificationStamp.shaSignature.startsWith("GOCARA-VERIFIED-"));

    assert.equal(OFFICIAL_SUPPORT_EMAIL, "srinudhigadhari@gmail.com");
  });
});
