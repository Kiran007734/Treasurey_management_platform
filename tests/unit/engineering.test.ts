import assert from "node:assert/strict";
import test from "node:test";
import { jobRetryDelay } from "@/server/jobs/job.service";
import { webhookRetryDelay } from "@/server/webhooks/webhook.service";
import { allowedWebhook } from "@/server/webhooks/destination";

test("webhooks are disabled by default and scoped to operator-approved HTTPS hosts", () => {
  const url = "https://events.example.invalid/club";
  assert.equal(allowedWebhook(url, ""), false);
  assert.equal(allowedWebhook(url, "other.example.invalid, EVENTS.example.invalid"), true);
  for (const value of [
    "http://events.example.invalid",
    url + "?extra=1",
    url + "#test",
    "https://events.example.invalid:8888",
    "https://sub.events.example.invalid",
    "invalid",
  ]) {
    assert.equal(allowedWebhook(value, "events.example.invalid"), false);
  }
});

test("retry delay has a bounded random spread and saturates at the cap", () => {
  assert.equal(
    jobRetryDelay(1, 10000, 60000, () => 0),
    7500,
  );
  assert.equal(
    jobRetryDelay(2, 10000, 60000, () => 0.5),
    17500,
  );
  assert.equal(
    jobRetryDelay(80, 10000, 60000, () => 0),
    45000,
  );
  for (let i = 0; i < 100; i++) {
    const ms = webhookRetryDelay(80);
    assert.ok(ms >= 64800000 && ms <= 86400000);
  }
});
