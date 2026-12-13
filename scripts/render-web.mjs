import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const port = Number(process.env.PORT);
if (
  process.env.FLOW_ENVIRONMENT !== "staging" ||
  process.env.FLOW_RENDER_STAGING !== "true" ||
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535 ||
  port === 10001
) {
  throw Error("Expected a staging Render web port");
}

const bind = process.env.RENDER === "true" ? "0.0.0.0" : "127.0.0.1";
process.env.HOSTNAME = bind;
const proof = randomBytes(32).toString("hex");
process.env.FLOW_PRIVATE_PROOF = proof;
const loopback = "http://127.0.0.1:" + port;
await import("../.next/standalone/server.js");

// Bind the primary HTTP listener first. Render only publishes the primary port.
for (let i = 0; ; i++) {
  try {
    const live = await fetch(loopback + "/api/health/live", {
      redirect: "error",
      signal: AbortSignal.timeout(2000),
    });
    if (live.ok && (await live.json()).alive) break;
  } catch {
    /* Next is starting. */
  }
  if (i === 90) throw Error("Web startup timed out");
  await delay(300);
}

// Forward only fixed service routes. The job handlers also check their own credentials.
const routes = new Set([
  "GET /api/health/live",
  "GET /api/health",
  "GET /api/health/readiness",
  "GET /api/jobs/operations",
  "POST /api/jobs/heartbeat",
  "POST /api/jobs/scheduler",
  "POST /api/jobs/worker",
]);
const bridge = createServer(async (req, res) => {
  if (!routes.has(req.method + " " + req.url)) return res.writeHead(404).end();
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) return res.writeHead(413).end();
    }
    const headers = { "x-flow-private-proof": proof, "content-type": "application/json" };
    for (const name of ["x-flow-worker-secret", "x-flow-monitor-secret"]) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }
    const result = await fetch(loopback + req.url, {
      headers,
      method: req.method,
      body: req.method === "POST" ? body : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    const data = Buffer.from(await result.arrayBuffer());
    res
      .writeHead(result.status, { "content-type": "application/json", "cache-control": "no-store" })
      .end(data);
  } catch {
    res.writeHead(502).end();
  }
});
bridge.listen(10001, bind);
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => bridge.close());
