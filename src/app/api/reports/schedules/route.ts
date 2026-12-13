import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createScheduledReportPlan } from "@/server/reports/scheduled-report.service";
import { writeAuditLog } from "@/server/audit/audit.service";

const scheduledInput = z.object({ name: z.string().trim().min(3).max(120), reportType: z.enum(["CASH_FLOW", "BUDGET_UTILIZATION", "TRANSACTION_REGISTER", "AUDIT_TRAIL", "EVENT_SETTLEMENT", "MONTHLY_CLOSE"]), frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY", "SEMESTER", "ANNUAL"]), format: z.enum(["PDF", "CSV", "XLSX"]), recipients: z.array(z.string().email()).min(1).max(20), filters: z.record(z.string(), z.unknown()).default({}) });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const schedules = await withDb((db) => delegate(db, "scheduledReport").findMany({ where: { organizationId: context.organizationId }, orderBy: { nextRunAt: "asc" } }));
    return ok(schedules);
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:export", stepUpAction: "reports:export" });
    const parsed = scheduledInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Scheduled report details are invalid."), 422);
    const plan = createScheduledReportPlan(parsed.data);
    const schedule = await withDb((db) => delegate(db, "scheduledReport").create({ data: { organizationId: context.organizationId, createdBy: context.userId, name: plan.name, reportType: parsed.data.reportType, frequency: plan.frequency, format: parsed.data.format, recipients: plan.recipients, filters: parsed.data.filters, nextRunAt: plan.nextRunAt, isActive: true } }));
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: (schedule as { id: string }).id, action: "REPORT_SCHEDULE_CREATED", metadata: { reportType: parsed.data.reportType, frequency: plan.frequency } });
    return ok(schedule, { status: 201 });
  } catch (error) { return fail(error, 400); }
}
