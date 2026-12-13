import test from "node:test";
import assert from "node:assert/strict";
import { internalOrigin } from "../../scripts/internal-origin.mjs";
import { verifyHealth } from "../../scripts/staging-health.mjs";

test("Render uses internal DNS and rejects missing hosts without falling back", () => {
  process.env.FLOW_RENDER_STAGING = "true";
  process.env.FLOW_ENVIRONMENT = "staging";
  delete process.env.FLOW_WEB_HOST;
  assert.throws(() => internalOrigin("http://web:3000"));
  process.env.FLOW_WEB_HOST = "https://example.invalid";
  assert.throws(() => internalOrigin("http://web:3000"));
  process.env.FLOW_WEB_HOST = "fixture";
  assert.equal(internalOrigin(), "http://fixture:10001");
  delete process.env.FLOW_RENDER_STAGING;
  delete process.env.FLOW_INTERNAL_URL;
  assert.equal(internalOrigin("http://web:3000"), "http://web:3000");
});

test("Render public acceptance requires live and hidden monitoring routes", async (t) => {
  process.env.FLOW_ENVIRONMENT = "staging";
  process.env.FLOW_RENDER_STAGING = "true";
  process.env.FLOW_STAGING_ORIGIN = process.env.NEXT_PUBLIC_APP_URL = "https://fixture.invalid";
  const paths = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const path = new URL(url).pathname;
    paths.push(path);
    return path === "/api/health/live"
      ? Response.json({ alive: true })
      : new Response(null, { status: 404 });
  });
  await verifyHealth();
  assert.deepEqual(paths, [
    "/api/health/live",
    "/api/health",
    "/api/health/readiness",
    "/api/jobs/operations",
  ]);
});
