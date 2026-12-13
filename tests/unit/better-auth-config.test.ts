import assert from "node:assert/strict";
import test from "node:test";
import { betterAuthSecret } from "@/server/config/env";
import { isAuthConfigured } from "@/server/auth/config";
import { factorVerificationAge } from "@/server/auth/mfa-session";
import { securitySecretsReady } from "@/server/security/runtime-secrets";

test("production Better Auth requires an explicit secret", () => {
  assert.equal(isAuthConfigured({}, "production"), false);
  assert.equal(isAuthConfigured({ BETTER_AUTH_SECRET: "a".repeat(32) }, "production"), true);
});

test("development fallback is generated and never a placeholder", () => {
  const first = betterAuthSecret("development");
  const second = betterAuthSecret("development");
  assert.equal(first.length >= 32, true);
  assert.equal(second.length >= 32, true);
  assert.notEqual(first, second);
});

test("MFA step-up age is derived from the session timestamp, not enrollment alone", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  assert.deepEqual(factorVerificationAge({ twoFactorEnabled: true, createdAt: "2026-12-03T11:57:00.000Z" }, now), [0, 3]);
  assert.deepEqual(factorVerificationAge({ twoFactorEnabled: true, createdAt: "2026-12-03T11:45:00.000Z" }, now), [0, 15]);
  assert.equal(factorVerificationAge({ twoFactorEnabled: false, createdAt: "2026-12-03T11:59:00.000Z" }, now), null);
  assert.equal(factorVerificationAge({ twoFactorEnabled: true, createdAt: "not-a-date" }, now), null);
});

test("readiness requires every production signing and worker secret", () => {
  const configured = Object.fromEntries([
    "BETTER_AUTH_SECRET",
    "CSRF_SECRET",
    "STORAGE_SIGNING_SECRET",
    "AUDIT_SIGNING_KEY",
    "INTEGRATION_ENCRYPTION_KEY",
    "FLOW_WORKER_SECRET",
  ].map((name) => [name, "x".repeat(32)]));
  assert.equal(securitySecretsReady(configured), true);
  assert.equal(securitySecretsReady({ ...configured, AUDIT_SIGNING_KEY: "short" }), false);
  assert.equal(securitySecretsReady({ ...configured, CSRF_SECRET: "generate-a-unique-32-byte-secret-placeholder" }), false);
});
