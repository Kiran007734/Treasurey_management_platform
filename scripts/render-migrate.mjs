import { z } from "zod";
import { spawnSync } from "node:child_process";

const env = process.env;
function check() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  const origin = new URL(env.NEXT_PUBLIC_APP_URL);
  return (
    env.RENDER === "true" &&
    env.FLOW_RENDER_STAGING === "true" &&
    env.FLOW_ENVIRONMENT === "staging" &&
    env.NODE_ENV === "production" &&
    env.FLOW_STAGING_BACKUP_REFERENCE?.trim() &&
    env.FLOW_DEV_AUTH === "false" &&
    env.FLOW_ALLOW_DEMO_SEED === "false" &&
    z.email().safeParse(env.FLOW_REGISTRATION_APPROVAL_EMAIL).success &&
    z.email().safeParse(env.RESEND_FROM_EMAIL).success &&
    (!env.FLOW_REGISTRATION_ORG_ID || z.uuid().safeParse(env.FLOW_REGISTRATION_ORG_ID).success) &&
    env.DIRECT_URL === env.DATABASE_URL &&
    db.hostname === env.FLOW_RENDER_DB_HOST &&
    /^dpg-[a-z0-9-]+$/i.test(db.hostname) &&
    db.pathname === "/flow_staging" &&
    ["postgres:", "postgresql:"].includes(db.protocol) &&
    db.username &&
    db.password &&
    ["redis:", "rediss:"].includes(redis.protocol) &&
    /^[a-z0-9-]+$/i.test(redis.hostname) &&
    redis.hostname !== "localhost" &&
    env.FLOW_RATE_LIMIT_BACKEND === "redis" &&
    origin.origin === env.NEXT_PUBLIC_APP_URL &&
    ["NEXT_PUBLIC_APP_URL", "S3_ENDPOINT", "CLAMAV_URL"].every(
      (key) => new URL(env[key]).protocol === "https:",
    ) &&
    [
      "BETTER_AUTH_SECRET",
      "CSRF_SECRET",
      "AUDIT_SIGNING_KEY",
      "STORAGE_SIGNING_SECRET",
      "FLOW_MONITOR_SECRET",
      "INTEGRATION_ENCRYPTION_KEY",
      "FLOW_WORKER_SECRET",
    ].every((key) => env[key]?.trim().length >= 32) &&
    [
      "S3_BUCKET",
      "S3_REGION",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
      "RESEND_API_KEY",
      "RESEND_FROM_EMAIL",
    ].every((key) => env[key]?.trim())
  );
}
let valid = false;
try {
  valid = Boolean(check());
} catch {
  /* No URLs in logs. */
}
if (!valid) throw Error("Render staging settings or recovery reference missing or invalid");
for (const command of ["deploy", "status"]) {
  const result = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", command],
    { stdio: "ignore" },
  );
  if (result.status !== 0)
    throw Error("Staging migration " + command + " failed. Review privately before retrying.");
  console.log("Prisma migrate " + command + " passed");
}
