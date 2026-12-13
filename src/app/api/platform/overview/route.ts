import { NextRequest } from "next/server";
import { requirePlatformAdmin } from "@/server/api/platform-guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { readinessStatus } from "@/server/monitoring/monitoring.service";
import { s3ConfigurationFromEnvironment } from "@/server/storage/s3.service";
import { rateLimitBackendReady } from "@/server/rate-limit/rate-limiter";
import { workerHeartbeatReady } from "@/server/jobs/worker-heartbeat";

async function count(model: string, where: Record<string, unknown> = {}) {
  return withDb(async (db) => delegate(db, model).count?.({ where }) ?? 0);
}

export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin(request, "platform:analytics:read");
    const [
      organizations,
      activeOrganizations,
      pendingVerification,
      users,
      activeUsers,
      transactions,
      openIncidents,
      queuedJobs,
      processingJobs,
      deadJobs,
    ] = await Promise.all([
      count("organization", { deletedAt: null }),
      count("organization", { deletedAt: null, status: { in: ["ACTIVE", "APPROVED"] } }),
      count("organization", { deletedAt: null, verificationStatus: "PENDING" }),
      count("user", { deletedAt: null }),
      count("user", { deletedAt: null, isActive: true }),
      count("transaction"),
      count("securityIncident", { status: { in: ["OPEN", "INVESTIGATING", "CONTAINED"] } }),
      count("job", { status: { in: ["QUEUED", "RETRYING"] } }),
      count("job", { status: "PROCESSING" }),
      count("job", { status: "DEAD" }),
    ]);
    const health = readinessStatus({
      database: true,
      storage: Boolean(s3ConfigurationFromEnvironment()),
      email: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL),
      queue: Boolean(process.env.FLOW_WORKER_SECRET),
      webhook: Boolean(process.env.INTEGRATION_ENCRYPTION_KEY),
      worker: Boolean(process.env.FLOW_WORKER_SECRET) && (await workerHeartbeatReady()),
      rateLimit: await rateLimitBackendReady(),
    });
    return ok({
      metrics: {
        organizations,
        activeOrganizations,
        pendingVerification,
        users,
        activeUsers,
        transactions,
        openIncidents,
      },
      health,
      jobs: { queued: queuedJobs, processing: processingJobs, dead: deadJobs },
    });
  } catch (error) {
    return fail(error, 403);
  }
}
