import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createMonitor } from "../../scripts/operations.mjs";

function fixture() {
  const secret = randomUUID();
  const state = {
    time: 1,
    logs: [],
    deliveries: [],
    healthy: true,
    online: true,
    application: true,
    accept: true,
    private: randomUUID(),
  };
  const tick = createMonitor({
    origin: "http://web:3000",
    secret,
    webhook: "https://receiver.invalid/" + secret,
    now: () => state.time,
    log: (msg) => state.logs.push(JSON.parse(msg)),
    transport: async (url, init) => {
      assert.equal(init.redirect, "error");
      if (init.method === "POST") {
        state.deliveries.push(JSON.parse(init.body));
        return new Response(null, { status: state.accept ? 204 : 503 });
      }
      if (!state.online) throw Error(state.private);
      if (url.endsWith("live")) return Response.json({ alive: true });
      if (url.endsWith("readiness"))
        return Response.json(
          { data: { ready: state.healthy, checks: { database: state.healthy, worker: true } } },
          { status: state.healthy ? 200 : 503 },
        );
      assert.equal(init.headers["x-flow-monitor-secret"], secret);
      return Response.json({
        database: state.healthy,
        email: true,
        storage: true,
        application: state.application,
        groups: [],
        junk: state.private,
      });
    },
  });
  return { tick, state, secret };
}
test("application error alerts, suppression, reminder, recovery and privacy", async () => {
  const { tick, state, secret } = fixture();
  await tick();
  assert.equal(state.deliveries.length, 0);
  state.application = false;
  await tick();
  await tick();
  assert.equal(state.deliveries.length, 1);
  assert.equal(state.deliveries[0].events[0].component, "application");
  state.time += 900000;
  await tick();
  assert.equal(state.deliveries.length, 2);
  state.application = true;
  await tick();
  assert.equal(state.deliveries[2].events[0].status, "resolved");
  assert.ok(!JSON.stringify(state.logs).includes(secret));
  assert.ok(!JSON.stringify([state.logs, state.deliveries]).includes(state.private));
});
test("database alert needs two samples and missing telemetry cannot clear it", async () => {
  const { tick, state } = fixture();
  state.healthy = false;
  await tick();
  assert.equal(state.deliveries.length, 0);
  await tick();
  assert.ok(state.deliveries[0].events.some((e) => e.component === "database"));
  state.online = false;
  await tick();
  await tick();
  const events = state.deliveries.flatMap((x) => x.events);
  assert.ok(events.some((e) => e.component === "telemetry"));
  assert.ok(!events.some((e) => e.status === "resolved"));
  assert.ok(!JSON.stringify(state.logs).includes(state.private));
});
test("receiver outage retries and reports recovery after acceptance", async () => {
  const { tick, state } = fixture();
  state.accept = false;
  state.online = false;
  await tick();
  assert.ok(state.logs.some((l) => l.message === "alert.delivery_failed"));
  state.accept = true;
  state.online = true;
  await tick();
  await tick();
  assert.deepEqual(
    state.deliveries.map((p) => p.events[0].status),
    ["firing", "firing", "resolved"],
  );
});
test("rejects insecure receiver and missing authorization", () => {
  assert.throws(() => createMonitor({ webhook: "http://receiver.invalid", secret: randomUUID() }));
  assert.throws(() => createMonitor({ webhook: "https://receiver.invalid" }));
});
