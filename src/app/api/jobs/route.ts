import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createJob } from "@/server/jobs/job.service";
import { writeAuditLog } from "@/server/audit/audit.service";

const jobInput = z.object({ type: z.enum(["EMAIL", "NOTIFICATION", "REPORT", "PDF", "EXCEL", "OCR", "WATERMARK", "VIRUS_SCAN", "SNAPSHOT", "SCHEDULED_REPORT", "REMINDER", "WEBHOOK", "INTEGRATION_SYNC", "AI_ANALYSIS", "CLEANUP"]), priority: z.enum(["LOW", "NORMAL", "HIGH", "CRITICAL"]).default("NORMAL"), payload: z.record(z.string(), z.unknown()).default({}), maxAttempts: z.number().int().min(1).max(10).default(5) });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "audit:view" });
    const status = request.nextUrl.searchParams.get("status");
    const jobs = await withDb((db) => delegate(db, "job").findMany({ where: { organizationId: context.organizationId, ...(status ? { status } : {}) }, orderBy: [{ priority: "desc" }, { availableAt: "asc" }], take: 100 }));
    return ok(jobs);
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "audit:view" });
    const parsed = jobInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Job details are invalid."), 422);
    const job = createJob({ organizationId: context.organizationId, ...parsed.data });
    const stored = await withDb((db) => delegate(db, "job").create({ data: { id: job.id, organizationId: context.organizationId, type: job.type, priority: job.priority, payload: job.payload, maxAttempts: job.maxAttempts, availableAt: job.availableAt, status: "QUEUED" } }));
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: job.id, action: "JOB_QUEUED", metadata: { type: job.type, priority: job.priority } });
    return ok(stored, { status: 201 });
  } catch (error) { return fail(error, 400); }
}
