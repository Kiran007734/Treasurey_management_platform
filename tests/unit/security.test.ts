import assert from "node:assert/strict";
import test from "node:test";
import { createCsrfToken, validateCsrfToken, validateOrigin } from "@/server/csrf/csrf";
import {
  consumeRateLimit,
  consumeRateLimitAsync,
  rateLimitBackendReady,
  rateLimitRules,
} from "@/server/rate-limit/rate-limiter";
import { createStepUpToken, verifyStepUpToken } from "@/server/security/mfa";
import { sessionRevocationDecision } from "@/server/sessions/session-policy";
import { workerHeartbeatIsFresh } from "@/server/jobs/worker-heartbeat-policy";

test("CSRF tokens bind mutations to the session and expire", () => {
  const issuedAt = 1_000_000;
  const token = createCsrfToken("session-1", "test-secret", issuedAt);
  assert.equal(validateCsrfToken("GET", null, "session-1", "test-secret", issuedAt), true);
  assert.equal(validateCsrfToken("POST", token, "session-1", "test-secret", issuedAt), true);
  assert.throws(
    () => validateCsrfToken("POST", token, "session-2", "test-secret", issuedAt),
    /invalid/,
  );
  assert.throws(
    () => validateCsrfToken("POST", token, "session-1", "test-secret", issuedAt + 3_600_001),
    /expired/,
  );
});

test("origin validation rejects cross-site mutations", () => {
  assert.equal(validateOrigin("https://flow.example", null, "https://flow.example"), true);
  assert.throws(
    () => validateOrigin("https://attacker.example", null, "https://flow.example"),
    /trusted/,
  );
});

test("rate limits use the configured authentication policy", () => {
  const now = 2_000_000;
  for (let attempt = 0; attempt < rateLimitRules.authentication.limit; attempt += 1) {
    assert.equal(
      consumeRateLimit("security-test", rateLimitRules.authentication, now).allowed,
      true,
    );
  }
  assert.equal(
    consumeRateLimit("security-test", rateLimitRules.authentication, now).allowed,
    false,
  );
});

test("production rate limiting fails closed when Redis is unavailable", async () => {
  const environment = process.env as Record<string, string | undefined>;
  const original = {
    nodeEnv: environment.NODE_ENV,
    backend: environment.FLOW_RATE_LIMIT_BACKEND,
    redisUrl: environment.REDIS_URL,
  };
  environment.NODE_ENV = "production";
  environment.FLOW_RATE_LIMIT_BACKEND = "redis";
  environment.REDIS_URL = "redis://127.0.0.1:1";
  try {
    const result = await consumeRateLimitAsync(
      "redis-unavailable-test",
      rateLimitRules.authentication,
    );
    assert.equal(result.unavailable, true);
    assert.equal(result.allowed, false);
    assert.equal(result.backend, "unavailable");
    assert.equal(await rateLimitBackendReady(), false);
  } finally {
    if (original.nodeEnv === undefined) delete environment.NODE_ENV;
    else environment.NODE_ENV = original.nodeEnv;
    if (original.backend === undefined) delete environment.FLOW_RATE_LIMIT_BACKEND;
    else environment.FLOW_RATE_LIMIT_BACKEND = original.backend;
    if (original.redisUrl === undefined) delete environment.REDIS_URL;
    else environment.REDIS_URL = original.redisUrl;
  }
});

test("worker heartbeat freshness rejects stale, malformed, and future timestamps", () => {
  const now = 10_000;
  assert.equal(workerHeartbeatIsFresh(String(now - 29_000), now), true);
  assert.equal(workerHeartbeatIsFresh(String(now - 30_001), now), false);
  assert.equal(workerHeartbeatIsFresh(String(now + 1), now), false);
  assert.equal(workerHeartbeatIsFresh("not-a-timestamp", now), false);
  assert.equal(workerHeartbeatIsFresh(null, now), false);
});

test("step-up tokens are bound to the active session", () => {
  const issuedAt = 3_000_000;
  const token = createStepUpToken("session-1", "test-secret", issuedAt);
  assert.equal(
    verifyStepUpToken(token, "session-1", "test-secret", 300_000, issuedAt).getTime(),
    issuedAt,
  );
  assert.throws(
    () => verifyStepUpToken(token, "session-2", "test-secret", 300_000, issuedAt),
    /invalid/,
  );
});

test("session revocation is limited to another active session owned by the current user", () => {
  assert.equal(
    sessionRevocationDecision("session-1", "user-1", {
      id: "session-1",
      userId: "user-1",
      status: "active",
    }),
    "CURRENT",
  );
  assert.equal(
    sessionRevocationDecision("session-1", "user-1", {
      id: "session-2",
      userId: "user-2",
      status: "active",
    }),
    "NOT_OWNED",
  );
  assert.equal(
    sessionRevocationDecision("session-1", "user-1", {
      id: "session-2",
      userId: "user-1",
      status: "ended",
    }),
    "INACTIVE",
  );
  assert.equal(
    sessionRevocationDecision("session-1", "user-1", {
      id: "session-2",
      userId: "user-1",
      status: "active",
    }),
    "REVOKE",
  );
});
