import { ok } from "@/server/api/response";
import { emailTransportConfigured } from "@/server/notifications/email-transport";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { readinessStatus } from "@/server/monitoring/monitoring.service";
import { s3ConfigurationFromEnvironment } from "@/server/storage/s3.service";
import { isAuthConfigured } from "@/server/auth/config";
import { rateLimitBackendReady } from "@/server/rate-limit/rate-limiter";
import { workerHeartbeatReady } from "@/server/jobs/worker-heartbeat";
import { securitySecretsReady } from "@/server/security/runtime-secrets";

export async function GET() {
  let database = false;
  try {
    await withDb(async (db) => {
      const count = delegate(db, "organization").count;
      if (!count) throw new Error("Database count is unavailable.");
      await count({});
    });
    database = true;
  } catch {
    database = false;
  }
  const status = readinessStatus({
    database,
    storage: Boolean(s3ConfigurationFromEnvironment()),
    email: emailTransportConfigured(),
    queue: Boolean(process.env.FLOW_WORKER_SECRET),
    webhook: isAuthConfigured(),
    security: securitySecretsReady(),
    worker: Boolean(process.env.FLOW_WORKER_SECRET) && (await workerHeartbeatReady()),
    rateLimit: await rateLimitBackendReady(),
  });
  return ok(status, { status: status.ready ? 200 : 503 });
}
