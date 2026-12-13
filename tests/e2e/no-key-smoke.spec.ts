import { expect, test } from "@playwright/test";
import { visitPublicPage } from "../support/public-navigation";

const publicRoutes = [
  "/",
  "/privacy",
  "/terms",
  "/landing/documentation",
  "/login/platform-admin",
  "/login/club-admin",
  "/login/treasurer",
  "/login/president",
  "/login/secretary",
  "/login/faculty-coordinator",
  "/login/member",
];

test("public pages and all seven portal entry points render without credentials", async ({
  page,
}) => {
  // The first request to each dynamic App Router entry point can compile a
  // route in the development web server. Keep the smoke test bounded while
  // allowing the complete public/portal catalog to render once.
  test.setTimeout(180_000);
  for (const route of publicRoutes) {
    await visitPublicPage(page, route);
  }
});

test("protected page redirects to sign-in without a session", async ({ page }) => {
  await page.goto("/dashboard/sponsorships", { waitUntil: "domcontentloaded" });
  const current = new URL(page.url());
  expect(current.pathname).toBe("/sign-in");
  expect(current.searchParams.get("redirect_url")).toBe("/dashboard/sponsorships");
});

test("health and readiness expose safe unauthenticated state", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["x-content-type-options"]).toBe("nosniff");
  expect(health.headers()["x-frame-options"]).toBe("DENY");
  expect(health.headers()["content-security-policy"]).toContain("connect-src 'self'");
  const healthBody = (await health.json()) as {
    status?: string;
    checks?: { database?: { status?: string } };
  };
  expect(["ok", "degraded"]).toContain(healthBody.status);
  expect(healthBody.checks?.database?.status).toBe("connected");

  const readiness = await request.get("/api/health/readiness");
  expect(readiness.status()).toBe(503);
  const readinessBody = (await readiness.json()) as { data?: { ready?: boolean; checks?: { security?: boolean } } };
  expect(readinessBody.data?.ready).toBe(false);
  expect(readinessBody.data?.checks?.security).toBe(false);
});

test("protected API fails closed without an authenticated session", async ({ request }) => {
  const response = await request.get("/api/sponsorships");
  expect(response.status()).toBe(401);
  const body = (await response.json()) as { error?: unknown };
  expect(body.error).toBeTruthy();
  expect(JSON.stringify(body)).not.toContain("postgresql://");
});

test("real-time streams fail closed without an authenticated session", async ({ request }) => {
  for (const path of ["/api/dashboard/stream", "/api/notifications/stream"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(401);
    const body = (await response.json()) as { error?: unknown };
    expect(body.error).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain("postgresql://");
  }
});

test("invitation acceptance requires a verified FLOW session", async ({ request }) => {
  const response = await request.post("/api/members/invitations/accept", {
    data: { token: "a".repeat(43) },
  });
  expect(response.status()).toBe(401);
  const body = (await response.json()) as { error?: unknown };
  expect(body.error).toBeTruthy();
  expect(JSON.stringify(body)).not.toContain("postgresql://");
});

test("worker heartbeat requires the worker secret", async ({ request }) => {
  const response = await request.post("/api/jobs/heartbeat");
  expect(response.status()).toBe(401);
  const body = (await response.json()) as { error?: unknown };
  expect(body.error).toBeTruthy();
  expect(JSON.stringify(body)).not.toContain("postgresql://");
});

test("Better Auth endpoints reject malformed credential requests without creating data", async ({ request }) => {
  test.setTimeout(210_000);
  for (const path of ["/api/auth/sign-up/email", "/api/auth/sign-in/email", "/api/auth/request-password-reset"]) {
    let response = await request.post(path, { data: {} });
    if (response.status() === 429) {
      await response.dispose();
      await new Promise(resolve => setTimeout(resolve, 61_000));
      response = await request.post(path, { data: {} });
    }
    expect(response.status(), path).toBe(400);
    const body = (await response.json()) as { code?: string; message?: string };
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(body)).not.toContain("postgresql://");
    expect(JSON.stringify(body)).not.toContain("sk_");
  }
});
