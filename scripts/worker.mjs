import { internalOrigin } from "./internal-origin.mjs";
const appUrl = internalOrigin("http://127.0.0.1:3000").replace(/\/$/, "");
const secret = process.env.FLOW_WORKER_SECRET;
const batchSize = Number(process.env.FLOW_WORKER_BATCH_SIZE ?? 20);
const pollMs = Number(process.env.FLOW_WORKER_POLL_MS ?? 10_000);

if (!secret) {
  throw new Error("FLOW_WORKER_SECRET is required for the FLOW background worker.");
}
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 50) {
  throw new Error("FLOW_WORKER_BATCH_SIZE must be an integer between 1 and 50.");
}
if (!Number.isInteger(pollMs) || pollMs < 1_000 || pollMs > 20_000) {
  throw new Error("FLOW_WORKER_POLL_MS must be between 1000 and 20000 milliseconds.");
}

async function invoke(path, body = {}) {
  const response = await fetch(appUrl + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
    headers: { "content-type": "application/json", "x-flow-worker-secret": secret },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function tick() {
  try {
    await invoke("/api/jobs/scheduler");
    const { data } = await invoke("/api/jobs/worker", { limit: batchSize });
    if (data.results.length) {
      const count = status => data.results.filter(job => job.status === status).length;
      console.info(JSON.stringify({
        level: count("DEAD") ? "error" : "info", message: "worker.batch",
        timestamp: new Date().toISOString(), durationMs: data.durationMs,
        processed: data.results.length, retrying: count("RETRYING"), dead: count("DEAD"),
      }));
    }
    await invoke("/api/jobs/heartbeat");
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "worker.tick_failed",
        timestamp: new Date().toISOString(),
        error: error?.name === "TimeoutError" ? "timeout" : "request_failed",
      }),
    );
  }
}

let stopping = false;
let wake;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopping = true;
    wake?.();
  });
}
while (!stopping) {
  await tick();
  if (!stopping) await new Promise((resolve) => {
    const timer = setTimeout(resolve, pollMs);
    wake = () => { clearTimeout(timer); resolve(); };
  });
}
