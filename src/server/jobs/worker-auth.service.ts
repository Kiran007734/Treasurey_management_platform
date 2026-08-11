import { timingSafeEqual } from "node:crypto";

export function authorizeWorkerHeaders(headers: Headers) {
  const configured = process.env.FLOW_WORKER_SECRET;
  if (!configured) {
    if (process.env.NODE_ENV === "production") throw new Error("FLOW_WORKER_SECRET is required for worker execution.");
    return true;
  }
  const supplied = headers.get("x-flow-worker-secret") ?? headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!supplied) return false;
  const expected = Buffer.from(configured);
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
