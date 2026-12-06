import test from "node:test";
import assert from "node:assert/strict";
import {
  prepareWebsiteCaptureAuditHandoff,
  validateCapturedBufferForAudit,
  decodeBase64CaptureToFile,
  createWebsiteCaptureAuditFile,
} from "./audit-handoff.ts";

// Minimal valid PNG buffer
const VALID_PNG_BYTES = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, // PNG signature
  0, 0, 0, 13, 73, 72, 68, 82, // IHDR header
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, // 1x1 image
  0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180, // IDAT
  0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130, // IEND
]);

// Minimal valid JPEG buffer
const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xd9,
]);

// Minimal valid WEBP buffer
const VALID_WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, // 'RIFF'
  0x1a, 0x00, 0x00, 0x00, // length
  0x57, 0x45, 0x42, 0x50, // 'WEBP'
  0x56, 0x50, 0x38, 0x4c, // 'VP8L'
  0x0d, 0x00, 0x00, 0x00, 0x2f, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
]);
// Ensure RIFF letters are exact: 82, 73, 70, 70, ..., 87, 69, 66, 80
VALID_WEBP_BYTES[0] = 82; // R
VALID_WEBP_BYTES[1] = 73; // I
VALID_WEBP_BYTES[2] = 70; // F
VALID_WEBP_BYTES[3] = 70; // F
VALID_WEBP_BYTES[8] = 87; // W
VALID_WEBP_BYTES[9] = 69; // E
VALID_WEBP_BYTES[10] = 66; // B
VALID_WEBP_BYTES[11] = 80; // P

test("validateCapturedBufferForAudit passes for valid PNG bytes", () => {
  const result = validateCapturedBufferForAudit(VALID_PNG_BYTES, "image/png");
  assert.equal(result.valid, true);
});

test("validateCapturedBufferForAudit passes for valid JPEG and WEBP bytes", () => {
  assert.equal(validateCapturedBufferForAudit(VALID_JPEG_BYTES, "image/jpeg").valid, true);
  assert.equal(validateCapturedBufferForAudit(VALID_WEBP_BYTES, "image/webp").valid, true);
});

test("validateCapturedBufferForAudit rejects empty or corrupted buffers", () => {
  const empty = validateCapturedBufferForAudit(new Uint8Array(0), "image/png");
  assert.equal(empty.valid, false);
  assert.match(empty.reason ?? "", /empty/);

  const corrupted = validateCapturedBufferForAudit(new Uint8Array([1, 2, 3, 4]), "image/png");
  assert.equal(corrupted.valid, false);
  assert.match(corrupted.reason ?? "", /signature/);
});

test("validateCapturedBufferForAudit rejects oversized buffers (>8MB)", () => {
  // Mock oversized buffer check with fake length
  const hugeBuffer = new Uint8Array(8 * 1024 * 1024 + 1);
  hugeBuffer[0] = 137;
  hugeBuffer[1] = 80;
  hugeBuffer[2] = 78;
  hugeBuffer[3] = 71;
  hugeBuffer[4] = 13;
  hugeBuffer[5] = 10;
  hugeBuffer[6] = 26;
  hugeBuffer[7] = 10;

  const result = validateCapturedBufferForAudit(hugeBuffer, "image/png");
  assert.equal(result.valid, false);
  assert.match(result.reason ?? "", /exceeds 8 MB/);
});

test("prepareWebsiteCaptureAuditHandoff produces valid File, FormData, and Viewport Metadata for Desktop", async () => {
  const handoff = prepareWebsiteCaptureAuditHandoff({
    buffer: VALID_PNG_BYTES,
    mimeType: "image/png",
    websiteUrl: "https://example.com/pricing",
    viewport: "desktop",
    projectId: "proj-123",
  });

  assert.equal(handoff.metadata.url, "https://example.com/pricing");
  assert.equal(handoff.metadata.viewport, "desktop");
  assert.equal(handoff.metadata.dimensions.width, 1280);
  assert.equal(handoff.metadata.dimensions.height, 800);
  assert.ok(handoff.file instanceof File);
  assert.equal(handoff.file.type, "image/png");

  // Verify FormData contains all required audit ingestion fields
  assert.equal(handoff.formData.get("projectId"), "proj-123");
  assert.equal(handoff.formData.get("source"), "website-capture");
  assert.equal(handoff.formData.get("websiteUrl"), "https://example.com/pricing");
  assert.equal(handoff.formData.get("viewport"), "desktop");
  assert.ok(handoff.formData.get("capturedAt"));
  assert.ok(handoff.formData.get("image") instanceof File);

  // Validate that the produced File matches image verification
  const buffer = new Uint8Array(await handoff.file.arrayBuffer());
  const validated = validateCapturedBufferForAudit(buffer, "image/png");
  assert.equal(validated.valid, true);
  assert.equal(handoff.file.size, VALID_PNG_BYTES.length);
});

test("prepareWebsiteCaptureAuditHandoff correctly records Tablet (820x1000) and Mobile (390x844) metadata", () => {
  const tabletHandoff = prepareWebsiteCaptureAuditHandoff({
    buffer: VALID_PNG_BYTES,
    mimeType: "image/png",
    websiteUrl: "https://example.com/about",
    viewport: "tablet",
    projectId: "proj-tablet",
  });
  assert.equal(tabletHandoff.metadata.viewport, "tablet");
  assert.equal(tabletHandoff.metadata.dimensions.width, 820);
  assert.equal(tabletHandoff.metadata.dimensions.height, 1000);

  const mobileHandoff = prepareWebsiteCaptureAuditHandoff({
    buffer: VALID_PNG_BYTES,
    mimeType: "image/png",
    websiteUrl: "https://example.com/mobile-landing",
    viewport: "mobile",
    projectId: "proj-mobile",
  });
  assert.equal(mobileHandoff.metadata.viewport, "mobile");
  assert.equal(mobileHandoff.metadata.dimensions.width, 390);
  assert.equal(mobileHandoff.metadata.dimensions.height, 844);
});

test("decodeBase64CaptureToFile decodes base64 capture and produces valid audit file", async () => {
  const base64 = Buffer.from(VALID_PNG_BYTES).toString("base64");
  const file = decodeBase64CaptureToFile(base64, "image/png", "batch-page.png");

  assert.equal(file.name, "batch-page.png");
  assert.equal(file.type, "image/png");
  assert.equal(file.size, VALID_PNG_BYTES.length);

  const buffer = new Uint8Array(await file.arrayBuffer());
  const validated = validateCapturedBufferForAudit(buffer, "image/png");
  assert.equal(validated.valid, true);
});

test("createWebsiteCaptureAuditFile wraps buffer into a verified File", async () => {
  const file = createWebsiteCaptureAuditFile(VALID_PNG_BYTES, "image/png", "single-capture.png");

  assert.equal(file.name, "single-capture.png");
  assert.equal(file.type, "image/png");
  assert.equal(file.size, VALID_PNG_BYTES.length);

  const buffer = new Uint8Array(await file.arrayBuffer());
  const validated = validateCapturedBufferForAudit(buffer, "image/png");
  assert.equal(validated.valid, true);
});

test("prepareWebsiteCaptureAuditHandoff works with base64 string buffer (batch captures)", async () => {
  const base64 = Buffer.from(VALID_PNG_BYTES).toString("base64");
  const handoff = prepareWebsiteCaptureAuditHandoff({
    buffer: base64,
    mimeType: "image/png",
    websiteUrl: "https://example.com/batch-page",
    viewport: "desktop",
    projectId: "proj-batch",
  });

  assert.equal(handoff.metadata.url, "https://example.com/batch-page");
  assert.equal(handoff.file.size, VALID_PNG_BYTES.length);

  const buffer = new Uint8Array(await handoff.file.arrayBuffer());
  const validated = validateCapturedBufferForAudit(buffer, "image/png");
  assert.equal(validated.valid, true);
});
