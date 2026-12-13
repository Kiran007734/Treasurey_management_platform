// One web process per deployment. Share counters across Next route bundles.
type Failure = "application" | "email" | "storage";
const runtime = globalThis as typeof globalThis & {
  flowLastFailure?: Partial<Record<Failure, number>>;
};
const last = (runtime.flowLastFailure ??= {});
export function recordFailure(kind: Failure) {
  const now = Date.now();
  if (now - (last[kind] ?? 0) > 30000)
    console.error(
      JSON.stringify({
        level: "error",
        message: "operation.failed",
        kind,
        timestamp: new Date(now).toISOString(),
      }),
    );
  last[kind] = now;
}
export function recentFailure(kind: Failure) {
  return Date.now() - (last[kind] ?? 0) < 300000;
}
export async function storageFetch(url: string, options: RequestInit) {
  try {
    const response = await fetch(url, options);
    if (!response.ok && response.status !== 404) recordFailure("storage");
    return response;
  } catch (error) {
    recordFailure("storage");
    throw error;
  }
}
