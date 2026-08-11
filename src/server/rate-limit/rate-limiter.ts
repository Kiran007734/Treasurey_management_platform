import { AppError } from "@/server/errors/AppError";

export type RateLimitRule = { name: string; limit: number; windowMs: number };
const configuredRequestLimit = Number.parseInt(process.env.RATE_LIMIT_REQUESTS_PER_MINUTE ?? "120", 10);
export const rateLimitRules = {
  request: { name: "request", limit: Number.isFinite(configuredRequestLimit) ? Math.max(30, configuredRequestLimit) : 120, windowMs: 60_000 },
  authentication: { name: "authentication", limit: 5, windowMs: 60_000 },
  mfa: { name: "mfa", limit: 5, windowMs: 60_000 },
  exports: { name: "exports", limit: 10, windowMs: 3_600_000 },
  transactionCreation: { name: "transaction-creation", limit: 100, windowMs: 3_600_000 },
  approvals: { name: "approvals", limit: 50, windowMs: 3_600_000 },
  admin: { name: "admin", limit: 30, windowMs: 3_600_000 },
} as const satisfies Record<string, RateLimitRule>;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/** Redis-compatible shape: replace this store with an atomic INCR/PEXPIRE implementation in multi-instance deployments. */
export function consumeRateLimit(key: string, rule: RateLimitRule, now = Date.now()) {
  const bucketKey = `${rule.name}:${key}`;
  const current = buckets.get(bucketKey);
  const bucket = !current || current.resetAt <= now ? { count: 0, resetAt: now + rule.windowMs } : current;
  bucket.count += 1;
  buckets.set(bucketKey, bucket);
  return { allowed: bucket.count <= rule.limit, remaining: Math.max(0, rule.limit - bucket.count), resetAt: bucket.resetAt };
}

export function requireRateLimit(key: string, rule: RateLimitRule) {
  const result = consumeRateLimit(key, rule);
  if (!result.allowed) throw new AppError("BUSINESS_RULE", "Too many requests. Please try again later.", { resetAt: result.resetAt });
  return result;
}
