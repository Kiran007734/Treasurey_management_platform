import { timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db/client";
import { recentFailure } from "@/server/monitoring/signals";
import {
  presignDocumentDownload,
  s3ConfigurationFromEnvironment,
} from "@/server/storage/s3.service";

async function storageReady() {
  try {
    const config = s3ConfigurationFromEnvironment();
    if (!config) return false;
    const signed = presignDocumentDownload(config, "operations/readiness.txt");
    const response = await fetch(signed.url, {
      headers: signed.headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    try {
      if (!response.ok || Number(response.headers.get("content-length")) !== 13) return false;
      return (await response.text()) === "FLOW-ready-v1";
    } finally {
      if (!response.bodyUsed) await response.body?.cancel();
    }
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const expected = Buffer.from(process.env.FLOW_MONITOR_SECRET ?? "");
  const actual = Buffer.from(request.headers.get("x-flow-monitor-secret") ?? "");
  const headers = { "cache-control": "private, no-store" };
  if (
    expected.length < 32 ||
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  )
    return new Response(null, { status: 401, headers });
  const db = getDb() as unknown as PrismaClient;
  const [storage, counts] = await Promise.all([
    storageReady(),
    Promise.all([
      db.job.groupBy({
        by: ["type", "status"],
        where: { status: { in: ["FAILED", "DEAD", "RETRYING"] } },
        _count: true,
      }),
      db.emailQueue.count({ where: { status: { in: ["FAILED", "DEAD"] } } }),
      db.job.count({
        where: {
          status: { in: ["QUEUED", "RETRYING"] },
          availableAt: { lt: new Date(Date.now() - 600000) },
        },
      }),
    ]).catch(() => null),
  ]);
  const groups = counts?.[0].map((row) => ({
    type: row.type,
    status: row.status,
    count: row._count,
  }));
  return Response.json(
    {
      database: !!counts,
      storage: storage && !recentFailure("storage"),
      application: !recentFailure("application"),
      email: recentFailure("email") ? false : counts ? counts[1] === 0 : null,
      failedEmails: counts?.[1],
      overdue: counts?.[2],
      groups,
    },
    { headers },
  );
}
