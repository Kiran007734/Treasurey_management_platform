import { AppError } from "@/server/errors/AppError";
import { createHash } from "node:crypto";
import { createClient } from "@redis/client";

export type RateLimitRule = { name: string; limit: number; windowMs: number };
const configuredRequestLimit = Number.parseInt(
  process.env.RATE_LIMIT_REQUESTS_PER_MINUTE ?? "120",
  10,
);
export const rateLimitRules = {
  request: {
    name: "request",
    limit: Number.isFinite(configuredRequestLimit) ? Math.max(30, configuredRequestLimit) : 120,
    windowMs: 60_000,
  },
  authentication: { name: "authentication", limit: 5, windowMs: 60_000 },
  mfa: { name: "mfa", limit: 5, windowMs: 60_000 },
  exports: { name: "exports", limit: 10, windowMs: 3_600_000 },
  transactionCreation: { name: "transaction-creation", limit: 100, windowMs: 3_600_000 },
  approvals: { name: "approvals", limit: 50, windowMs: 3_600_000 },
  admin: { name: "admin", limit: 30, windowMs: 3_600_000 },
} as const satisfies Record<string, RateLimitRule>;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  backend: "memory" | "redis" | "unavailable";
  unavailable?: boolean;
};

type RedisClient = ReturnType<typeof createClient>;
let redisClient: RedisClient | undefined;
let redisConnectPromise: Promise<RedisClient> | undefined;
let redisUnavailableUntil = 0;

function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Redis rate-limiting operation timed out.")),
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

function closeRedisClient() {
  const current = redisClient;
  redisClient = undefined;
  if (current?.isOpen) void current.disconnect().catch(() => undefined);
}

function memoryRateLimitResult(key: string, rule: RateLimitRule, now: number): RateLimitResult {
  const bucketKey = `${rule.name}:${key}`;
  const current = buckets.get(bucketKey);
  const bucket =
    !current || current.resetAt <= now ? { count: 0, resetAt: now + rule.windowMs } : current;
  bucket.count += 1;
  buckets.set(bucketKey, bucket);
  return {
    allowed: bucket.count <= rule.limit,
    remaining: Math.max(0, rule.limit - bucket.count),
    resetAt: bucket.resetAt,
    backend: "memory",
  };
}

function unavailableRateLimitResult(rule: RateLimitRule, now: number): RateLimitResult {
  return {
    allowed: false,
    remaining: 0,
    resetAt: now + Math.min(rule.windowMs, 5_000),
    backend: "unavailable",
    unavailable: true,
  };
}

async function getRedisClient(): Promise<RedisClient> {
  const url = process.env.REDIS_URL?.trim();
  if (!url) throw new Error("REDIS_URL is required for production rate limiting.");
  if (redisUnavailableUntil > Date.now())
    throw new Error("Redis rate limiting is temporarily unavailable.");
  if (redisClient?.isOpen) return redisClient;
  if (redisConnectPromise) return redisConnectPromise;

  const client =
    redisClient ??
    createClient({
      url,
      disableOfflineQueue: true,
      socket: { reconnectStrategy: false, connectTimeout: 500 },
    });
  client.on("error", () => undefined);
  redisClient = client;
  redisConnectPromise = client
    .connect()
    .then(() => client)
    .catch((error) => {
      redisUnavailableUntil = Date.now() + 5_000;
      closeRedisClient();
      throw error;
    })
    .finally(() => {
      redisConnectPromise = undefined;
    });
  return redisConnectPromise;
}

/** Deterministic local fallback; deployed environments use the atomic Redis path below. */
export function consumeRateLimit(
  key: string,
  rule: RateLimitRule,
  now = Date.now(),
): RateLimitResult {
  return memoryRateLimitResult(key, rule, now);
}

/**
 * Production uses an atomic Redis counter so limits apply consistently across
 * web instances. Local/test processes retain the deterministic memory store.
 * If Redis is unavailable in production, reject the request rather than
 * silently weakening the security policy.
 */
export async function consumeRateLimitAsync(
  key: string,
  rule: RateLimitRule,
  now = Date.now(),
): Promise<RateLimitResult> {
  const backend =
    process.env.FLOW_RATE_LIMIT_BACKEND ??
    (process.env.NODE_ENV === "production" ? "redis" : "memory");
  if (backend === "memory") return consumeRateLimit(key, rule, now);
  if (backend !== "redis") return unavailableRateLimitResult(rule, now);
  try {
    return await withTimeout(
      (async () => {
        const client = await getRedisClient();
        const digest = createHash("sha256").update(key).digest("hex");
        const redisKey = `flow:rate-limit:${rule.name}:${digest}`;
        const [count, , ttl] = await client.multi().incr(redisKey)
          .pExpire(redisKey, rule.windowMs, "NX").pTTL(redisKey).exec();
        if (typeof count !== "number" || typeof ttl !== "number" || ttl < 0)
          throw new Error("Invalid Redis rate limit transaction result");
        const resetAt = now + Math.max(1, ttl > 0 ? ttl : rule.windowMs);
        return {
          allowed: count <= rule.limit,
          remaining: Math.max(0, rule.limit - count),
          resetAt,
          backend: "redis" as const,
        };
      })(),
      1_000,
    );
  } catch {
    redisUnavailableUntil = Date.now() + 5_000;
    closeRedisClient();
    return unavailableRateLimitResult(rule, now);
  }
}

export async function rateLimitBackendReady(): Promise<boolean> {
  const backend =
    process.env.FLOW_RATE_LIMIT_BACKEND ??
    (process.env.NODE_ENV === "production" ? "redis" : "memory");
  if (backend === "memory") return process.env.NODE_ENV !== "production";
  if (backend !== "redis") return false;
  try {
    const client = await withTimeout(getRedisClient(), 1_000);
    await withTimeout(client.ping(), 1_000);
    return true;
  } catch {
    redisUnavailableUntil = Date.now() + 5_000;
    closeRedisClient();
    return false;
  }
}

export async function requireRateLimit(key: string, rule: RateLimitRule) {
  const result = await consumeRateLimitAsync(key, rule);
  if (result.unavailable)
    throw new AppError("DATABASE", "The rate-limiting service is temporarily unavailable.");
  if (!result.allowed)
    throw new AppError("BUSINESS_RULE", "Too many requests. Please try again later.", {
      resetAt: result.resetAt,
    });
  return result;
}
