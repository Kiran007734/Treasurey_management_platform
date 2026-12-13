import { setTimeout as delay } from "node:timers/promises";
export function stagingOrigin() {
  const origin = process.env.FLOW_STAGING_ORIGIN;
  if (
    process.env.FLOW_ENVIRONMENT !== "staging" ||
    !origin ||
    origin !== process.env.NEXT_PUBLIC_APP_URL ||
    !origin.startsWith("https://") ||
    new URL(origin).origin !== origin
  )
    throw new Error("Set the approved staging HTTPS origin in both origin settings.");
  return origin;
}
export async function verifyHealth() {
  const origin = stagingOrigin();
  for (let i = 0; i < 30; i++) {
    try {
      const get = (path) =>
        fetch(origin + path, { redirect: "error", signal: AbortSignal.timeout(5000) });
      const live = await get("/api/health/live");
      const health = await get("/api/health");
      const ready = await get("/api/health/readiness");
      if (process.env.FLOW_RENDER_STAGING === "true") {
        const operations = await get("/api/jobs/operations");
        if (
          live.ok &&
          (await live.json()).alive === true &&
          [health, ready, operations].every((response) => response.status === 404)
        ) {
          console.log(
            "PASS public HTTPS liveness and route isolation. Check private readiness from the monitor.",
          );
          return;
        }
        throw Error();
      }
      const status = (await ready.json()).data;
      if (
        live.ok &&
        (await live.json()).alive === true &&
        health.ok &&
        ready.ok &&
        status?.ready === true &&
        ["database", "storage", "email", "worker", "rateLimit", "security"].every(
          (k) => status.checks[k] === true,
        )
      ) {
        console.log("PASS staging HTTPS, liveness and readiness checks");
        return;
      }
    } catch {
      /* Allow application and worker startup. */
    }
    await delay(2000);
  }
  throw new Error("Staging health checks failed.");
}
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await verifyHealth();
  } catch {
    console.error("Staging HTTPS origin or readiness verification failed.");
    process.exitCode = 1;
  }
}
