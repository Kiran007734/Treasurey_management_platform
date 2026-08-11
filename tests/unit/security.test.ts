import assert from "node:assert/strict";
import test from "node:test";
import { createCsrfToken, validateCsrfToken, validateOrigin } from "@/server/csrf/csrf";
import { consumeRateLimit, rateLimitRules } from "@/server/rate-limit/rate-limiter";
import { createStepUpToken, verifyStepUpToken } from "@/server/security/mfa";

test("CSRF tokens bind mutations to the session and expire", () => {
  const issuedAt = 1_000_000;
  const token = createCsrfToken("session-1", "test-secret", issuedAt);
  assert.equal(validateCsrfToken("GET", null, "session-1", "test-secret", issuedAt), true);
  assert.equal(validateCsrfToken("POST", token, "session-1", "test-secret", issuedAt), true);
  assert.throws(() => validateCsrfToken("POST", token, "session-2", "test-secret", issuedAt), /invalid/);
  assert.throws(() => validateCsrfToken("POST", token, "session-1", "test-secret", issuedAt + 3_600_001), /expired/);
});

test("origin validation rejects cross-site mutations", () => {
  assert.equal(validateOrigin("https://flow.example", null, "https://flow.example"), true);
  assert.throws(() => validateOrigin("https://attacker.example", null, "https://flow.example"), /trusted/);
});

test("rate limits use the configured authentication policy", () => {
  const now = 2_000_000;
  for (let attempt = 0; attempt < rateLimitRules.authentication.limit; attempt += 1) {
    assert.equal(consumeRateLimit("security-test", rateLimitRules.authentication, now).allowed, true);
  }
  assert.equal(consumeRateLimit("security-test", rateLimitRules.authentication, now).allowed, false);
});

test("step-up tokens are bound to the active session", () => {
  const issuedAt = 3_000_000;
  const token = createStepUpToken("session-1", "test-secret", issuedAt);
  assert.equal(verifyStepUpToken(token, "session-1", "test-secret", 300_000, issuedAt).getTime(), issuedAt);
  assert.throws(() => verifyStepUpToken(token, "session-2", "test-secret", 300_000, issuedAt), /invalid/);
});
