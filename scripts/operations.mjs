import { internalOrigin } from "./internal-origin.mjs";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

export function createMonitor({
  origin,
  secret,
  webhook,
  transport = fetch,
  log = console.log,
  now = Date.now,
}) {
  const destination = new URL(webhook);
  if (
    destination.protocol !== "https:" ||
    destination.username ||
    destination.password ||
    destination.hash ||
    !secret ||
    secret.length < 32
  )
    throw Error("Invalid monitoring configuration");
  const state = new Map();
  let pending;
  async function get(path, headers = {}) {
    try {
      const r = await transport(origin + path, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok && !(path === "/api/health/readiness" && r.status === 503)) {
        await r.body?.cancel();
        return null;
      }
      return await r.json();
    } catch {
      return null;
    }
  }
  async function send(message) {
    try {
      const r = await transport(destination, {
        method: "POST",
        signal: AbortSignal.timeout(5000),
        redirect: "error",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(message),
      });
      await r.body?.cancel();
      return r.ok;
    } catch {
      return false;
    }
  }
  return async function tick() {
    const [live, ready, ops] = await Promise.all([
      get("/api/health/live"),
      get("/api/health/readiness"),
      get("/api/jobs/operations", { "x-flow-monitor-secret": secret }),
    ]);
    const checks = ready?.data?.checks;
    const groups = Array.isArray(ops?.groups) ? ops.groups : null;
    const total = (status) =>
      groups?.reduce(
        (sum, row) =>
          sum + (row?.status === status && Number.isSafeInteger(row.count) ? row.count : 0),
        0,
      ) ?? 0;
    const failed = total("DEAD") + total("FAILED");
    const counts = {
      failed,
      retrying: total("RETRYING"),
      overdue: Number.isSafeInteger(ops?.overdue) ? ops.overdue : 0,
      failedEmails: Number.isSafeInteger(ops?.failedEmails) ? ops.failedEmails : 0,
    };
    const timestamp = new Date(now()).toISOString();
    const flags = {
      application: live?.alive !== true || ops?.application === false,
      telemetry: !checks || typeof ops?.database !== "boolean" || (ops.database && !groups),
      readiness: ready?.data?.ready,
      database:
        checks?.database === false || ops?.database === false
          ? true
          : ops?.database === true && checks?.database === true
            ? false
            : null,
      worker: checks?.worker,
      storage: ops?.storage,
      email: ops?.email,
      jobs: groups ? failed > 0 : null,
      backlog: groups ? counts.overdue > 0 : null,
    };
    for (const name of ["readiness", "worker", "storage", "email"])
      flags[name] = typeof flags[name] === "boolean" ? !flags[name] : null;
    log(JSON.stringify({ level: "info", message: "operations.sample", timestamp, flags, counts }));
    const events = [];
    for (const [component, failedNow] of Object.entries(flags)) {
      if (failedNow === null) continue;
      const prev = state.get(component) ?? { active: false, samples: 0, at: 0 };
      prev.samples = failedNow ? prev.samples + 1 : 0;
      state.set(component, prev);
      const threshold = ["jobs", "email", "application"].includes(component) ? 1 : 2;
      if (failedNow && prev.samples < threshold) continue;
      const size = component === "jobs" ? failed : component === "email" ? counts.failedEmails : 0;
      if (
        prev.active === failedNow &&
        (!failedNow || (now() - prev.at < 900000 && size <= prev.size))
      )
        continue;
      events.push({ component, status: failedNow ? "firing" : "resolved", size });
    }
    if (!events.length && !pending) return;
    if (pending)
      for (const event of pending.events)
        if (
          !events.some((e) => e.component === event.component) &&
          (event.status === "firing" || flags[event.component] === false)
        )
          events.push(event);
    if (!events.length) {
      pending = undefined;
      return;
    }
    const payload = { service: "flow", environment: "staging", timestamp, events, counts };
    const delivered = await send(payload);
    log(
      JSON.stringify({
        level: delivered ? "info" : "error",
        message: delivered ? "alert.accepted" : "alert.delivery_failed",
        ...payload,
      }),
    );
    pending = delivered ? undefined : payload;
    if (delivered)
      for (const e of events)
        Object.assign(state.get(e.component), {
          active: e.status === "firing",
          at: now(),
          size: e.size,
        });
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.env.FLOW_ENVIRONMENT !== "staging") throw Error();
    const tick = createMonitor({
      origin: internalOrigin("http://web:3000"),
      secret: process.env.FLOW_MONITOR_SECRET,
      webhook: process.env.FLOW_ALERT_WEBHOOK_URL,
    });
    if (process.argv.includes("--test-alert")) {
      const result = await fetch(process.env.FLOW_ALERT_WEBHOOK_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(5000),
        redirect: "error",
        body: JSON.stringify({
          service: "flow",
          environment: "staging",
          timestamp: new Date().toISOString(),
          events: [{ component: "test", status: "test", size: 0 }],
        }),
      });
      await result.body?.cancel();
      if (!result.ok) throw Error();
      console.log(
        JSON.stringify({ message: "alert.test_accepted", timestamp: new Date().toISOString() }),
      );
      process.exitCode = 0;
    } else {
      const controller = new AbortController();
      for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => controller.abort());
      while (!controller.signal.aborted) {
        await tick();
        await sleep(30000, undefined, { signal: controller.signal }).catch(() => {});
      }
    }
  } catch {
    console.error(JSON.stringify({ level: "error", message: "monitor.stopped" }));
    process.exitCode = 1;
  }
}
