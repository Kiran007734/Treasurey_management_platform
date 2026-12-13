import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverPath = path.join(projectRoot, ".next", "standalone", "server.js");
const port = Number.parseInt(process.env.FLOW_SMOKE_PORT ?? "3100", 10);
const origin = `http://127.0.0.1:${port}`;

async function request(pathname) {
  return fetch(origin + pathname, {
    redirect: "manual",
    headers: { "x-forwarded-for": "198.51.100.10" },
  });
}

async function waitForHealth(child) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.spawnError) throw new Error("Standalone server could not be started.");
    if (child.exited) throw new Error("Standalone server exited before health became available.");
    if (child.exitCode !== null)
      throw new Error(
        `Standalone server exited before health became available (code ${child.exitCode}).`,
      );
    try {
      const response = await request("/api/health");
      if (response.status === 200) return;
    } catch {
      // The server may still be starting.
    }
    await delay(250);
  }
  throw new Error("Standalone server did not become healthy within 30 seconds.");
}

async function main() {
  await access(serverPath, constants.R_OK);
  const child = spawn(process.execPath, [serverPath], {
    cwd: projectRoot,
    env: {
      ...process.env,
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      RATE_LIMIT_REQUESTS_PER_MINUTE: "1000",
      FLOW_RATE_LIMIT_BACKEND: "memory",
    },
    stdio: "ignore",
  });
  child.spawnError = null;
  child.exited = false;
  child.once("error", (error) => {
    child.spawnError = error;
  });
  child.once("exit", () => {
    child.exited = true;
  });
  try {
    await waitForHealth(child);
    const live = await request("/api/health/live");
    if (!live.ok || !(await live.json()).alive) throw new Error("Liveness check failed.");
    const health = await request("/api/health");
    if (health.status !== 200) throw new Error(`Health endpoint returned ${health.status}.`);

    const readiness = await request("/api/health/readiness");
    if (readiness.status !== 503)
      throw new Error(
        `Readiness endpoint returned ${readiness.status}; expected 503 before optional deployment services are configured.`,
      );

    const dashboard = await request("/dashboard");
    const target = new URL(dashboard.headers.get("location") ?? "/", origin);
    if (
      ![307, 308].includes(dashboard.status) ||
      target.origin !== origin || target.pathname !== "/sign-in" ||
      target.searchParams.get("redirect_url") !== "/dashboard"
    )
      throw new Error("Protected dashboard did not redirect to sign-in.");

    const protectedApi = await request("/api/sponsorships");
    if (protectedApi.status !== 401)
      throw new Error(
        `Protected API returned ${protectedApi.status}; expected 401 without a session.`,
      );

    console.log(
      "Standalone production smoke passed: health=200 readiness=503 dashboard=redirect protected-api=401",
    );
  } finally {
    if (child.exitCode === null) child.kill("SIGTERM");
    await Promise.race([new Promise((resolve) => child.once("exit", resolve)), delay(5_000)]);
    if (child.exitCode === null) child.kill("SIGKILL");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Standalone smoke failed.");
  process.exitCode = 1;
});
