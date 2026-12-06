import test from "node:test";
import assert from "node:assert/strict";
import { RateLimiter } from "./rate-limiter.ts";

test("RateLimiter enforces request limits and reports remaining quota", () => {
  // Set strict mode for test
  process.env.TEST_RATE_LIMIT_STRICT = "true";
  try {
    const limiter = new RateLimiter({ windowMs: 10_000, maxRequests: 3 });

    const r1 = limiter.consume("client-1");
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 2);

    const r2 = limiter.consume("client-1");
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 1);

    const r3 = limiter.consume("client-1");
    assert.equal(r3.allowed, true);
    assert.equal(r3.remaining, 0);

    // 4th request exceeds limit
    const r4 = limiter.consume("client-1");
    assert.equal(r4.allowed, false);
    assert.equal(r4.remaining, 0);
    assert.ok(r4.retryAfterSeconds > 0);

    // Different client has its own quota
    const rClient2 = limiter.consume("client-2");
    assert.equal(rClient2.allowed, true);
    assert.equal(rClient2.remaining, 2);

    // Reset clears buckets
    limiter.reset();
    const rAfterReset = limiter.consume("client-1");
    assert.equal(rAfterReset.allowed, true);
    assert.equal(rAfterReset.remaining, 2);
  } finally {
    delete process.env.TEST_RATE_LIMIT_STRICT;
  }
});
