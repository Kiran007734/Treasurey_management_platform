import { ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { readinessStatus } from "@/server/monitoring/monitoring.service";
import { s3ConfigurationFromEnvironment } from "@/server/storage/s3.service";

export async function GET() {
  let database = false;
  try {
    await withDb(async (db) => {
      const count = delegate(db, "organization").count;
      if (!count) throw new Error("Database count is unavailable.");
      await count({});
    });
    database = true;
  } catch { database = false; }
  const development = process.env.NODE_ENV !== "production";
  const status = readinessStatus({ database, storage: Boolean(s3ConfigurationFromEnvironment() || development), email: Boolean(process.env.RESEND_API_KEY || development), queue: Boolean(process.env.FLOW_WORKER_SECRET || development), webhook: Boolean(process.env.INTEGRATION_ENCRYPTION_KEY || development), worker: Boolean(process.env.FLOW_WORKER_SECRET || development) });
  return ok(status, { status: status.ready ? 200 : 503 });
}
