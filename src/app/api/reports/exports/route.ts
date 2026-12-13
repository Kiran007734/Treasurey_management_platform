import {storageFetch} from "@/server/monitoring/signals";
import { createHash } from "node:crypto";
import type { Prisma, Job } from "@prisma/client";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { getDb } from "@/server/db/client";
import { withAuditedTransaction, writeAuditLog } from "@/server/audit/audit.service";
import { AppError } from "@/server/errors/AppError";
import {
  presignDocumentDownload,
  s3ConfigurationFromEnvironment,
} from "@/server/storage/s3.service";

const input = z
  .object({
    format: z.enum(["csv", "xlsx", "pdf"]),
    title: z.string().trim().min(3).max(120).default("FLOW financial report"),
    reason: z.string().trim().min(3).max(500),
    reportType: z
      .enum([
        "CASH_FLOW",
        "BUDGET_UTILIZATION",
        "TRANSACTION_REGISTER",
        "AUDIT_TRAIL",
        "EVENT_SETTLEMENT",
        "MONTHLY_CLOSE",
      ])
      .default("MONTHLY_CLOSE"),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })
  .strict()
  .refine((x) => !x.from || !x.to || x.from <= x.to);
const guard = { permission: "reports:export", stepUpAction: "reports:export" };
const headers = { "cache-control": "private, no-store" };
function scope(organizationId: string, userId: string): Prisma.JobWhereInput {
  return {
    organizationId,
    type: { in: ["PDF", "REPORT", "EXCEL"] },
    AND: [
      { payload: { path: ["requestedBy"], equals: userId } },
      { payload: { path: ["exportRequest"], equals: true } },
    ],
  };
}
const ttl = 24 * 3600 * 1000;
function describe(job: Job) {
  const p = job.payload as Record<string, string>;
  const expiresAt = job.completedAt ? new Date(job.completedAt.getTime() + ttl) : null;
  const status =
    job.status === "SUCCEEDED"
      ? expiresAt && expiresAt.getTime() > Date.now()
        ? "Completed"
        : "Expired"
      : job.status === "PROCESSING"
        ? "Processing"
        : job.status === "QUEUED"
          ? "Pending"
          : job.status === "RETRYING"
            ? "Retrying"
            : "Failed";
  return {
    id: job.id,
    status,
    createdAt: job.createdAt,
    expiresAt,
    format: p.format,
    from: p.from,
    to: p.to,
    title: p.title,
  };
}
class Replay extends Error {
  constructor(readonly job: Job) {
    super();
  }
}
export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, guard);
    const { userId, organizationId } = context;
    const parsed = input.safeParse(await request.json());
    if (!parsed.success)
      throw new AppError("VALIDATION", "Check the format and export date range.");
    const key = request.headers.get("idempotency-key");
    if (key !== null && !z.string().uuid().safeParse(key).success)
      throw new AppError("VALIDATION", "Invalid request reference.");
    const fingerprint = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
    const { result } = await withAuditedTransaction(context, async (db) => {
      const tx = db as unknown as Prisma.TransactionClient;
      // Serialize identical requests, including two tabs using different request keys.
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR NO KEY UPDATE`;
      const base = scope(organizationId, userId);
      if (key) {
        const previous = await tx.job.findFirst({
          where: { ...base, payload: { path: ["requestKey"], equals: key } },
        });
        if (previous) {
          if ((previous.payload as Record<string, string>).fingerprint !== fingerprint)
            throw new AppError("CONFLICT", "Request reference already in use.");
          throw new Replay(previous);
        }
      }
      const pending = await tx.job.findFirst({
        where: {
          ...base,
          status: { in: ["QUEUED", "PROCESSING", "RETRYING"] },
          payload: { path: ["fingerprint"], equals: fingerprint },
        },
      });
      if (pending) throw new Replay(pending);
      const data = parsed.data;
      const result = await tx.job.create({
        data: {
          organizationId,
          type: data.format === "pdf" ? "PDF" : data.format === "xlsx" ? "EXCEL" : "REPORT",
          priority: "HIGH",
          payload: {
            ...data,
            exportRequest: true,
            requestedBy: userId,
            requestKey: key,
            fingerprint,
          },
        },
      });
      return {
        result,
        input: {
          resourceType: "SYSTEM",
          resourceId: result.id,
          action: "REPORT_EXPORT_QUEUED",
          metadata: { format: data.format, from: data.from, to: data.to },
        },
      };
    });
    return ok({ id: result.id, status: result.status }, { status: 202, headers });
  } catch (e) {
    if (e instanceof Replay)
      return ok(
        { id: e.job.id, status: e.job.status },
        { status: 202, headers: { ...headers, "Idempotent-Replay": "true" } },
      );
    return fail(e);
  }
}
export async function GET(request: NextRequest) {
  try {
    const ctx = await requireApiContext(request, guard);
    const { organizationId, userId } = ctx;
    const db = getDb() as unknown as Prisma.TransactionClient;
    const where = scope(organizationId, userId);
    const id = request.nextUrl.searchParams.get("download");
    if (id === null) {
      const jobs = await db.job.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 30,
      });
      return ok(jobs.map(describe), { headers });
    }
    if (!z.string().uuid().safeParse(id).success)
      throw new AppError("NOT_FOUND", "Export unavailable.");
    const job = await db.job.findFirst({ where: { ...where, id } });
    if (!job) throw new AppError("NOT_FOUND", "Export unavailable.");
    const info = describe(job);
    if (info.status === "Expired")
      return NextResponse.json(
        { error: { message: "Export expired. Request a new file." } },
        { status: 410, headers },
      );
    if (info.status !== "Completed") throw new AppError("CONFLICT", "This export is not ready.");
    const result = job.result as Record<string, string> | null;
    const format = info.format;
    const types = {
      pdf: "application/pdf",
      csv: "text/csv; charset=utf-8",
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    };
    if (
      !result?.reportId ||
      !result.reportExportId ||
      !(format === "pdf" || format === "csv" || format === "xlsx")
    )
      throw new AppError("NOT_FOUND", "File unavailable.");
    const file = await db.reportExport.findFirst({
      where: {
        id: result.reportExportId,
        organizationId,
        reportId: result.reportId,
        exportedBy: userId,
      },
    });
    const key =
      "organizations/" + organizationId + "/exports/" + result.reportId + "/report." + format;
    if (!file || result.storageKey !== key) throw new AppError("NOT_FOUND", "File unavailable.");
    const config = s3ConfigurationFromEnvironment();
    if (!config) return fail(new Error(), 503);
    const signed = presignDocumentDownload(config, key);
    const response = await storageFetch(signed.url, {
      headers: signed.headers,
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 404)
      throw new AppError("NOT_FOUND", "File missing. Request a new export.");
    if (!response.ok || !response.body) return fail(new Error(), 503);
    await writeAuditLog(ctx, {
      resourceType: "SYSTEM",
      resourceId: id,
      action: "REPORT_DOWNLOAD_REQUESTED",
      metadata: { format },
    });
    return new NextResponse(response.body, {
      headers: {
        ...headers,
        "content-type": types[format],
        "x-content-type-options": "nosniff",
        "content-disposition": 'attachment; filename="flow-' + id + "." + format + '"',
      },
    });
  } catch (e) {
    return fail(e, 503);
  }
}
