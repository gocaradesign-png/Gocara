import assert from "node:assert/strict";
import { test } from "node:test";
import { sanitizeCaptureFailureDetail } from "./capture-errors.ts";

test("sanitizeCaptureFailureDetail maps upstream errors cleanly without leaking paths or tokens", () => {
  assert.equal(
    sanitizeCaptureFailureDetail(new Error("page.goto: net::ERR_NAME_NOT_RESOLVED at https://example.invalid")),
    "The website domain could not be resolved from the server.",
  );
  assert.equal(
    sanitizeCaptureFailureDetail(
      new Error("browserType.launch: error while loading shared libraries: libnss3.so\n    at D:\\gocara\\foo.ts:10"),
    ),
    "Serverless Chromium failed to launch in this environment.",
  );
  const redacted = sanitizeCaptureFailureDetail(
    new Error("Unexpected token=secret_abc123 in /var/task/node_modules/playwright-core/index.js"),
  );
  assert.equal(redacted.includes("secret_abc123"), false);
  assert.equal(redacted.includes("/var/task"), false);
});
