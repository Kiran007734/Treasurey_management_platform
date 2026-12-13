import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import {books} from "@/server/accounting/posting";
import {linkFiles} from "@/server/club/link-files";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import { createReimbursement } from "@/server/governance/reimbursement.service";
import { AppError } from "@/server/errors/AppError";

const reimbursementInput = z.object({
  memberId: z.string().uuid().optional(),
  amount: z.union([z.string(), z.number()]),
  category: z.string().trim().min(1).max(80),
  description: z.string().trim().min(5).max(500),
  expenseDate: z.coerce.date(),
  eventId: z.string().uuid().optional(),
  evidenceIds:z.array(z.string().uuid()).max(5).default([]),
  receipts: z.number().int().min(0).max(20).default(0),
});

function decimalFromMinorUnits(minor: bigint) {
  const absolute = minor < 0n ? -minor : minor;
  const major = absolute / 100n;
  const cents = String(absolute % 100n).padStart(2, "0");
  return `${minor < 0n ? "-" : ""}${major}.${cents}`;
}

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { anyPermissions: ["transactions:view", "reimbursements:approve", "reimbursements:view:own"] });
    const reimbursements = await withDb((db) => delegate(db, "reimbursement").findMany({
      where: { organizationId: context.organizationId, ...(context.role === "MEMBER" ? { memberId: context.membershipId } : {}) },
      orderBy: { submittedAt: "desc" },
      include: { receipts: true, event: { select: { id: true, name: true } }, member: { include: { user: { select: { name: true, email: true } } } }, approvals: { orderBy: { approvalLevel: "asc" }, include: { approver: { select: { name: true } } } } },
    }));
    return ok(reimbursements);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reimbursements:create" });
    const parsed = reimbursementInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Reimbursement details are invalid."), 422);
    const memberId = context.role === "MEMBER" ? context.membershipId : parsed.data.memberId;
    if (!memberId) return fail(new Error("A workspace member must be selected."), 422);
    const plan = createReimbursement(context, { ...parsed.data, receipts:parsed.data.evidenceIds.length,memberId });
    const {result:reimbursement} = await withAuditedTransaction(context,async (db) => {
      const member = await delegate(db, "membership").findFirst({ where: { id: plan.memberId, organizationId: context.organizationId, deletedAt: null, status: "ACTIVE" }, select: { id: true } });
      if (!member) throw new AppError("NOT_FOUND", "The selected member is not active in this workspace.");
      if (parsed.data.eventId) {
        const event = await delegate(db, "event").findFirst({ where: { id: parsed.data.eventId, organizationId: context.organizationId, deletedAt: null }, select: { id: true } });
        if (!event) throw new AppError("NOT_FOUND", "The selected event is not in this workspace.");
      }
      const created=await delegate(db, "reimbursement").create({ data: {
        organizationId: plan.organizationId,
        memberId: plan.memberId,
        amount: decimalFromMinorUnits(plan.amount),
        category: plan.category,
        description: plan.description,
        status: plan.status,
        expenseDate: parsed.data.expenseDate,
        eventId: parsed.data.eventId,
      } });
      const reimbursementId=(created as {id:string}).id;
      await linkFiles(books(db),context,parsed.data.evidenceIds,{reimbursementId});
      return {result:created,input:{
      resourceType: "REIMBURSEMENT",
      resourceId: reimbursementId,
      action: "REIMBURSEMENT_SUBMITTED",
      metadata: { amount: String(plan.amount), category: plan.category,evidenceIds:parsed.data.evidenceIds,eventId:parsed.data.eventId??null },
    }};});
    return ok({ reimbursement, approvalPlan: { ...plan.approvalPlan, amountMinor: plan.approvalPlan.amountMinor.toString() } }, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
