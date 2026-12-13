import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const templateInput = z.object({ name: z.string().trim().min(3).max(120), reportType: z.enum(["CASH_FLOW", "BUDGET_UTILIZATION", "TRANSACTION_REGISTER", "AUDIT_TRAIL", "EVENT_SETTLEMENT", "MONTHLY_CLOSE"]), filters: z.record(z.string(), z.unknown()).default({}), columns: z.array(z.string().min(1)).min(1).max(40), isShared: z.boolean().default(false) });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const templates = await withDb((db) => delegate(db, "reportTemplate").findMany({ where: { organizationId: context.organizationId, OR: [{ isShared: true }, { createdBy: context.userId }] }, orderBy: { updatedAt: "desc" } }));
    return ok(templates);
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const parsed = templateInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Report template details are invalid."), 422);
    const template = await withDb((db) => delegate(db, "reportTemplate").create({ data: { organizationId: context.organizationId, createdBy: context.userId, ...parsed.data } }));
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: (template as { id: string }).id, action: "REPORT_TEMPLATE_CREATED", metadata: { reportType: parsed.data.reportType } });
    return ok(template, { status: 201 });
  } catch (error) { return fail(error, 400); }
}
