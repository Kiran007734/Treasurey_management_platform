import assert from "node:assert/strict";
import { createMonitor } from "../../scripts/operations.mjs";
export async function checkMonitor({ db, origin, env, stage, disableStorage, stopDatabase }) {
  const path = origin + "/api/jobs/operations";
  const secret = env.FLOW_MONITOR_SECRET;
  const probe = async () => {
    const r = await fetch(path, { headers: { "x-flow-monitor-secret": secret } });
    assert.equal(r.status, 200);
    return r.json();
  };
  stage("monitor authentication and signed storage probe");
  assert.equal((await fetch(path)).status, 401);
  assert.equal(
    (await fetch(path, { headers: { "x-flow-monitor-secret": env.FLOW_WORKER_SECRET } })).status,
    401,
  );
  const first = await probe();
  assert.ok(first.storage && first.database && first.application && first.email);
  console.log("PASS monitor isolation and signed fixture read");
  const events = [],
    logs = [];
  const tick = createMonitor({
    origin,
    secret,
    webhook: "https://receiver.invalid",
    log: (line) => logs.push(line),
    transport: async (url, init) => {
      if (typeof url === "string" && url.startsWith(origin + "/")) return fetch(url, init);
      assert.equal(url.hostname, "receiver.invalid");
      events.push(...JSON.parse(init.body).events);
      return new Response(null, { status: 202 });
    },
  });
  stage("missing worker and restored heartbeat");
  await tick();
  await tick();
  assert.ok(events.some((e) => e.component === "worker" && e.status === "firing"));
  const work = (action) =>
    fetch(origin + "/api/jobs/" + action, {
      method: "POST",
      headers: {
        "x-flow-worker-secret": env.FLOW_WORKER_SECRET,
        "content-type": "application/json",
      },
      body: "{}",
    });
  assert.ok((await work("heartbeat")).ok);
  await tick();
  assert.ok(events.some((e) => e.component === "worker" && e.status === "resolved"));
  console.log("PASS worker heartbeat outage and recovery");
  stage("failed email and dead job");
  const marker = "sensitive-fixture@example.invalid";
  const row = await db.emailQueue.create({
    data: {
      email: marker,
      template: "SECURITY_ALERT",
      payload: { title: "Fixture", body: "Fixture" },
      maxAttempts: 1,
    },
  });
  await db.job.create({
    data: { type: "EMAIL", payload: { emailQueueId: row.id }, maxAttempts: 1 },
  });
  assert.ok((await work("worker")).ok);
  const state = await probe();
  assert.equal(state.failedEmails, 1);
  assert.ok(state.groups.some((g) => g.type === "EMAIL" && g.status === "DEAD" && g.count === 1));
  await tick();
  for (const key of ["jobs", "email"]) assert.ok(events.some((e) => e.component === key));
  console.log("PASS failed email and dead job aggregate");
  stage("storage read failure");
  disableStorage();
  await tick();
  await tick();
  assert.ok(events.some((e) => e.component === "storage"));
  console.log("PASS storage fixture unavailable");
  stage("database offline");
  await stopDatabase();
  await tick();
  await tick();
  assert.ok(events.some((e) => e.component === "database"));
  console.log("PASS stopped disposable PostgreSQL alert");
  stage("alert privacy");
  for (const value of [marker, row.id, secret, env.FLOW_WORKER_SECRET, env.S3_SECRET_ACCESS_KEY])
    assert.ok(!JSON.stringify([logs, state, events]).includes(value));
  console.log("PASS aggregate privacy");
}
