// Process liveness must remain independent of databases and the worker.
export function GET() {
  return Response.json({ alive: true }, { headers: { "cache-control": "no-store" } });
}
