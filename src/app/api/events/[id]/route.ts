import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import { assertEventTransition, type EventAction, type EventStatus } from "@/server/governance/event-finance.service";
import { withAuditedTransaction } from "@/server/audit/audit.service";

const eventActionInput = z.object({ action: z.enum(["APPROVE", "ACTIVATE", "COMPLETE", "CANCEL"]) });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { permission: "events:view" });
    const { id } = await params;
    const financialAccess = context.role !== "MEMBER";
    const event = await withDb((db) => delegate(db, "event").findFirst({
      where: { id, organizationId: context.organizationId, deletedAt: null },
      select: {
        id: true, name: true, description: true, location: true, startDate: true, endDate: true, status: true, createdAt: true,
        ...(financialAccess ? { budget: { select: { id: true, name: true, totalAllocated: true } }, summary: true, sponsorships: { select: { id: true, committedAmount: true, receivedAmount: true, pendingAmount: true, status: true, sponsor: { select: { name: true } } } } } : {}),
      },
    }));
    if (!event) return fail({ code: "NOT_FOUND", message: "Event was not found in this workspace." }, 404);
    return ok(event);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parsed = eventActionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new AppError("VALIDATION", "Event action is invalid."), 422);
    const context = await requireApiContext(request, { anyPermissions: ["events:manage", "transactions:approve"] });
    const action = parsed.data.action as EventAction;
    if (action === "APPROVE" || action === "ACTIVATE") requirePermission(context, "transactions:approve");
    else requirePermission(context, "events:manage");
    const {result} = await withAuditedTransaction(context,async (db) => {
      const events = delegate(db, "event");
      const event = await events.findFirst({ where: { id, organizationId: context.organizationId, deletedAt: null }, select: { id: true, status: true } }) as { id: string; status: EventStatus } | null;
      if (!event) throw new AppError("NOT_FOUND", "Event was not found in this workspace.");
      const nextStatus = assertEventTransition(event.status, action);
      const result=await events.update({where:{id:event.id,organizationId:context.organizationId,status:event.status,deletedAt:null},data:{status:nextStatus}});
      return {result,input:{resourceType:"EVENT",resourceId:id,action:"EVENT_"+action,metadata:{nextStatus}}};
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}
