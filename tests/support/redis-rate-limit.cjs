require("tsx/cjs");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { consumeRateLimitAsync } = require("../../src/server/rate-limit/rate-limiter.ts");

async function verify() {
  assert.equal(process.env.FLOW_RATE_LIMIT_BACKEND, "redis");
  const rule = { name: "acceptance", limit: 5, windowMs: 1500 };
  const key = randomUUID();
  const attempts = await Promise.all(Array.from({ length: 12 }, () => consumeRateLimitAsync(key, rule)));
  assert.ok(attempts.every(attempt => attempt.backend === "redis"));
  assert.equal(attempts.filter(attempt => attempt.allowed).length, rule.limit);
  await delay(800);
  assert.equal((await consumeRateLimitAsync(key, rule)).allowed, false);
  await delay(800);
  const next = await consumeRateLimitAsync(key, rule);
  assert.ok(next.allowed && next.backend === "redis" && next.remaining === rule.limit - 1);
}

verify().then(() => { console.log("PASS concurrent Redis limit and fixed-window expiry"); process.exit(0); },
  () => { console.error("Redis limit verification failed"); process.exit(1); });
