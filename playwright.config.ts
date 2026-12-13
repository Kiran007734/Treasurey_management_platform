import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";

const port = Number(process.env.FLOW_E2E_PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid local E2E port");
const baseURL = "http://localhost:" + port;
const workerSecret = process.env.FLOW_WORKER_SECRET || randomBytes(32).toString("base64url");
const testBuiltApp = process.env.FLOW_E2E_BUILT === "true";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "line",
  outputDir: "./test-results/e2e",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: testBuiltApp ? "node tests/support/serve-built-app.mjs" : "npm run dev",
    env: testBuiltApp ? {
      FLOW_WORKER_SECRET: workerSecret,
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      BETTER_AUTH_SECRET: randomBytes(32).toString("base64url"),
      NEXT_PUBLIC_APP_URL: baseURL,
      FLOW_RATE_LIMIT_BACKEND: process.env.FLOW_CHECK_REDIS === "true" ? "redis" : "memory",
    } : { PORT: String(port), FLOW_WORKER_SECRET: workerSecret },
    url: `${baseURL}/api/health`,
    reuseExistingServer: !testBuiltApp,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
