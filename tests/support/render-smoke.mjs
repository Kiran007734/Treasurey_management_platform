import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

export async function verifyRender({ env, origin, start, stage }) {
  const internal = "http://127.0.0.1:10001";
  stage("public live, sign-in and service route isolation");
  assert.equal((await fetch(origin + "/sign-in")).status, 200);
  for (const path of [
    "health",
    "health/readiness",
    "jobs/operations",
    "jobs/worker",
    "jobs/scheduler",
    "jobs/heartbeat",
  ]) {
    const method = /worker|scheduler|heartbeat/.test(path) ? "POST" : "GET";
    const res = await fetch(origin + "/api/" + path, { method, redirect: "manual" });
    assert.equal(res.status, 404);
  }
  console.log("PASS public pages and six restricted service routes");
  stage("private listener route scope and credentials");
  assert.equal((await fetch(internal + "/sign-in")).status, 404);
  assert.equal((await fetch(internal + "/api/jobs/operations")).status, 401);
  assert.equal((await fetch(internal + "/api/jobs/worker", { method: "POST" })).status, 401);
  const response = await fetch(internal + "/api/jobs/operations", {
    headers: { "x-flow-monitor-secret": env.FLOW_MONITOR_SECRET },
  });
  assert.equal(response.status, 200);
  const status = await response.json();
  assert.ok(status.database && status.storage);
  console.log("PASS private monitor authentication and marker fixture");
  stage("internal hostname, worker tick and heartbeat");
  const worker = start(process.execPath, ["scripts/worker.mjs"], {
    env: { ...env, FLOW_WORKER_POLL_MS: "1000" },
  });
  for (let i = 0; i < 45 && worker.exitCode === null; i++) {
    const r = await fetch(internal + "/api/health/readiness");
    const state = (await r.json()).data;
    if (state?.checks.worker && state.checks.database && state.checks.rateLimit) {
      assert.equal(state.checks.email, false);
      assert.equal(r.status, 503);
      console.log(
        "PASS scheduler, worker heartbeat, database and Redis, missing mail keeps readiness closed",
      );
      return;
    }
    await sleep(500);
  }
  throw Error("Worker did not become healthy");
}
