import "server-only";

import { createClient } from "@redis/client";
import {
  workerHeartbeatIsFresh,
  workerHeartbeatTtlSeconds,
} from "@/server/jobs/worker-heartbeat-policy";

type RedisClient = ReturnType<typeof createClient>;
let client: RedisClient | undefined;
let connectPromise: Promise<RedisClient> | undefined;

function heartbeatKey() {
  return process.env.FLOW_WORKER_HEARTBEAT_KEY?.trim() || "flow:worker:heartbeat";
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Worker heartbeat Redis operation timed out.")),
      timeoutMs,
    );
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function closeClient() {
  const current = client;
  client = undefined;
  if (current?.isOpen) void current.disconnect().catch(() => undefined);
}

async function redisClient() {
  const url = process.env.REDIS_URL?.trim();
  if (!url) throw new Error("REDIS_URL is required for worker heartbeat.");
  if (client?.isOpen) return client;
  if (connectPromise) return connectPromise;
  const next =
    client ??
    createClient({
      url,
      disableOfflineQueue: true,
      socket: { reconnectStrategy: false, connectTimeout: 500 },
    });
  next.on("error", () => undefined);
  client = next;
  connectPromise = next
    .connect()
    .then(() => next)
    .finally(() => {
      connectPromise = undefined;
    });
  return connectPromise;
}

export async function recordWorkerHeartbeat(now = Date.now()) {
  try {
    const redis = await withTimeout(redisClient(), 1_000);
    await withTimeout(
      redis.set(heartbeatKey(), String(now), { EX: workerHeartbeatTtlSeconds }),
      1_000,
    );
    return true;
  } catch {
    closeClient();
    return false;
  }
}

export async function workerHeartbeatReady(now = Date.now()) {
  try {
    const redis = await withTimeout(redisClient(), 1_000);
    const value = await withTimeout(redis.get(heartbeatKey()), 1_000);
    return workerHeartbeatIsFresh(value, now);
  } catch {
    closeClient();
    return false;
  }
}
