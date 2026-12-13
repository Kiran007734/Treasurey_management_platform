export const workerHeartbeatTtlSeconds = 30;

export function workerHeartbeatIsFresh(value: string | null, now = Date.now()) {
  if (!value?.trim()) return false;
  const timestamp = Number(value);
  return (
    Number.isFinite(timestamp) &&
    timestamp <= now &&
    now - timestamp <= workerHeartbeatTtlSeconds * 1_000
  );
}
