import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const input = z.object({ format: z.enum(["csv", "xlsx", "pdf"]), title: z.string().trim().min(3).max(120).default("FLOW financial report"), reason: z.string().trim().min(3).max(500), reportType: z.enum(["CASH_FLOW", "BUDGET_UTILIZATION", "TRANSACTION_REGISTER", "AUDIT_TRAIL", "EVENT_SETTLEMENT", "MONTHLY_CLOSE"]).default("MONTHLY_CLOSE") });

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:export", stepUpAction: "reports:export" });
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Asynchronous export request is invalid."), 422);
    const type = parsed.data.format === "pdf" ? "PDF" : parsed.data.format === "xlsx" ? "EXCEL" : "REPORT";
    const job = await withDb((db) => delegate(db, "job").create({ data: { organizationId: context.organizationId, type, priority: "HIGH", status: "QUEUED", payload: { exportRequest: true, ...parsed.data, requestedBy: context.userId } } }));
    await writeAuditLog(context, { resourceType: "REPORT", resourceId: (job as { id: string }).id, action: "REPORT_EXPORT_QUEUED", metadata: { format: parsed.data.format, reason: parsed.data.reason } });
    return ok(job, { status: 202 });
  } catch (error) {
    return fail(error, 400);
  }
}
