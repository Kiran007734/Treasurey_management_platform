import { internalOrigin } from "./internal-origin.mjs";
// Only run inside the private staging monitor container.
async function main() {
  if (process.env.FLOW_ENVIRONMENT !== "staging" || !process.env.FLOW_MONITOR_SECRET) throw Error();
  const origin = internalOrigin("http://web:3000");
  if (process.env.FLOW_RENDER_STAGING === "true") {
    const ready = await fetch(origin + "/api/health/readiness", {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!ready.ok || (await ready.json()).data?.ready !== true) throw Error();
  }
  const response = await fetch(origin + "/api/jobs/operations", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "x-flow-monitor-secret": process.env.FLOW_MONITOR_SECRET },
  });
  if (!response.ok) throw Error();
  const s = await response.json();
  if (
    !s.database ||
    !s.application ||
    !s.email ||
    !s.storage ||
    s.overdue !== 0 ||
    !Array.isArray(s.groups) ||
    s.groups.some((g) => g.status !== "RETRYING")
  )
    throw Error();
  console.log("PASS internal operational checks");
}
main().catch(() => {
  console.error("Staging operations unhealthy or inaccessible. Review monitor logs.");
  process.exitCode = 1;
});
