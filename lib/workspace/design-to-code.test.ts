import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reconstructFromRgbaPixels } from "../reconstruction/screenshot-reconstructor.ts";
import { UX_AUDIT_EXPORT_FORMAT_OPTIONS } from "./ux-audit-export.ts";
import {
  deriveDesignToCodeTitle,
  generateDirectCodeFromReconstruction,
  validateDesignToCodeScreenshotMeta,
} from "./design-to-code.ts";

function buildMockUiRgbaBuffer(width: number, height: number): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Crisp light background (>55% of canvas so dominant bg = #f8fafc)
      let r = 248;
      let g = 250;
      let b = 252;

      // Top dark navigation bar
      if (y >= 4 && y <= 18 && x >= 8 && x <= width - 8) {
        r = 15;
        g = 23;
        b = 42;
      } else if (y >= 32 && y <= 76 && x >= 24 && x <= 116) {
        // Distinct dark navy card block
        r = 30;
        g = 41;
        b = 59;
      } else if (y >= 88 && y <= 104 && x >= 24 && x <= 96) {
        // Emerald CTA button
        r = 16;
        g = 185;
        b = 129;
      }

      pixels[idx] = r;
      pixels[idx + 1] = g;
      pixels[idx + 2] = b;
      pixels[idx + 3] = 255;
    }
  }
  return pixels;
}

describe("Direct Design to Code helpers", () => {
  it("validates screenshot mime type and file size limits", () => {
    assert.equal(validateDesignToCodeScreenshotMeta({ type: "image/png", size: 2048 }).valid, true);
    assert.equal(validateDesignToCodeScreenshotMeta({ type: "image/webp", size: 1024 }).valid, true);
    assert.equal(validateDesignToCodeScreenshotMeta({ type: "image/svg+xml", size: 512 }).valid, false);
    assert.equal(validateDesignToCodeScreenshotMeta({ type: "image/png", size: 0 }).valid, false);
    assert.equal(
      validateDesignToCodeScreenshotMeta({ type: "image/png", size: 9 * 1024 * 1024 }).valid,
      false,
    );
  });

  it("derives clean PascalCase screen titles from uploaded filenames", () => {
    assert.equal(deriveDesignToCodeTitle("moneygo-login-screen.png"), "MoneygoLoginScreen");
    assert.equal(deriveDesignToCodeTitle("123_checkout.webp"), "Screen123Checkout");
    assert.equal(deriveDesignToCodeTitle("   "), "UploadedScreen");
  });

  it("converts a reconstructed screenshot directly across all 6 UX_AUDIT_EXPORT_FORMAT_OPTIONS without audit state", () => {
    const gridW = 160;
    const gridH = 120;
    const pixels = buildMockUiRgbaBuffer(gridW, gridH);
    const recon = reconstructFromRgbaPixels(pixels, gridW, gridH, 800, 600, {
      projectId: "direct-design-to-code",
      sourceLabel: "checkout-shot.png",
    });

    assert.equal(recon.supported, true);
    for (const option of UX_AUDIT_EXPORT_FORMAT_OPTIONS) {
      const output = generateDirectCodeFromReconstruction(recon, option.id, "CheckoutShot");
      assert.equal(output.allowed, true, `Expected ${option.id} to succeed`);
      assert.ok(output.files.length > 0, `Expected files for ${option.id}`);
      assert.equal(output.formatLabel, option.label);
    }
  });

  it("rejects unsupported/blank screenshot reconstructions honestly", () => {
    const output = generateDirectCodeFromReconstruction(
      {
        supported: false,
        source: "screenshot-reconstruction",
        confidence: 0,
        reason: "Editable reconstruction is not available for this input yet.",
      },
      "react-tailwind",
      "BlankShot",
    );
    assert.equal(output.allowed, false);
    assert.equal(output.files.length, 0);
    assert.match(output.reason ?? "", /reconstruction is not available/i);
  });
});
