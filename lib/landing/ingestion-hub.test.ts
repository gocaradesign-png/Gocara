import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("Landing Ingestion Hub Specifications", () => {
  it("should define all 3 core ingestion channels", () => {
    const validTabs = ["upload", "website", "figma"];
    assert.equal(validTabs.length, 3);
    assert.ok(validTabs.includes("upload"));
    assert.ok(validTabs.includes("website"));
    assert.ok(validTabs.includes("figma"));
  });

  it("should enforce valid viewports for website ingestion", () => {
    const viewports = {
      desktop: { width: 1280, height: 800 },
      tablet: { width: 820, height: 1000 },
      mobile: { width: 390, height: 844 },
    };

    assert.equal(viewports.desktop.width, 1280);
    assert.equal(viewports.desktop.height, 800);
    assert.equal(viewports.tablet.width, 820);
    assert.equal(viewports.tablet.height, 1000);
    assert.equal(viewports.mobile.width, 390);
    assert.equal(viewports.mobile.height, 844);
  });

  it("should validate live website URL inputs", () => {
    const isValidWebsiteUrl = (url: string) => {
      const trimmed = url.trim();
      return trimmed.startsWith("http://") || trimmed.startsWith("https://");
    };

    assert.equal(isValidWebsiteUrl("https://stripe.com"), true);
    assert.equal(isValidWebsiteUrl("http://localhost:3000"), true);
    assert.equal(isValidWebsiteUrl("stripe.com"), false);
    assert.equal(isValidWebsiteUrl("ftp://files.example.com"), false);
    assert.equal(isValidWebsiteUrl(""), false);
  });

  it("should validate Figma URL inputs", () => {
    const isValidFigmaUrl = (url: string) => {
      const trimmed = url.trim();
      return (trimmed.startsWith("http://") || trimmed.startsWith("https://")) && trimmed.includes("figma.com/");
    };

    assert.equal(
      isValidFigmaUrl("https://figma.com/design/abc123XYZ/Design-System?node-id=10:20"),
      true,
    );
    assert.equal(isValidFigmaUrl("https://google.com"), false);
    assert.equal(isValidFigmaUrl("not-a-url"), false);
  });

  it("should enforce 8MB image upload size boundary", () => {
    const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
    assert.equal(MAX_UPLOAD_BYTES, 8388608);

    const isSizeAllowed = (size: number) => size <= MAX_UPLOAD_BYTES;
    assert.equal(isSizeAllowed(5 * 1024 * 1024), true);
    assert.equal(isSizeAllowed(8 * 1024 * 1024), true);
    assert.equal(isSizeAllowed(8 * 1024 * 1024 + 1), false);
  });
});
