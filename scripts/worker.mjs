const appUrl = (process.env.FLOW_INTERNAL_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const secret = process.env.FLOW_WORKER_SECRET;

if (!secret) {
  throw new Error("FLOW_WORKER_SECRET is required for the FLOW background worker.");
}

async function invoke(path, body = {}) {
  const response = await fetch(appUrl + path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-flow-worker-secret": secret },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

async function tick() {
  try {
    await invoke("/api/jobs/scheduler");
    await invoke("/api/jobs/worker", { limit: Number(process.env.FLOW_WORKER_BATCH_SIZE ?? 20) });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", message: "worker.tick_failed", timestamp: new Date().toISOString(), error: error instanceof Error ? error.message : "Unknown worker error" }));
  }
}

await tick();
setInterval(() => { void tick(); }, Number(process.env.FLOW_WORKER_POLL_MS ?? 10_000));
