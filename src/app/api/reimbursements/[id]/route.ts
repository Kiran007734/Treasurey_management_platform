import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { AppError, isUniqueConstraintError } from "@/server/errors/AppError";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { postClaim, lockBooks, books } from "@/server/accounting/posting";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import { authorizeReimbursementDecision, markReimbursementPaid } from "@/server/governance/reimbursement.service";
import type { ApprovalDecision } from "@/server/governance/approval.service";
import type { ReimbursementStatus } from "@/server/governance/reimbursement.service";
import { persistNotification } from "@/server/notifications/persistence.service";

const actionInput = z.object({
  action: z.enum(["APPROVE", "REJECT", "REQUEST_CHANGES", "PAY"]),
  comment: z.string().trim().max(1_000).optional(),
  transactionId: z.string().uuid().optional(),
});

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { anyPermissions: ["transactions:view", "reimbursements:approve", "reimbursements:view:own"] });
    const { id } = await params;
    const reimbursement = await withDbTransaction(async (db) => delegate(db, "reimbursement").findFirst({
      where: { id, organizationId: context.organizationId, ...(context.role === "MEMBER" ? { memberId: context.membershipId } : {}) },
      include: { receipts: true, event: { select: { id: true, name: true } }, member: { include: { user: { select: { name: true, email: true } } } }, approvals: { orderBy: { approvalLevel: "asc" }, include: { approver: { select: { name: true } } } } },
    }));
    if (!reimbursement) return fail(new AppError("NOT_FOUND", "Reimbursement not found in this workspace."), 404);
    return ok(reimbursement);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parsed = actionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Reimbursement action is invalid."), 422);
    const context = await requireApiContext(request, { permission: "reimbursements:approve" });
    const {result} = await withAuditedTransaction(context, async (db) => {
      await lockBooks(books(db),context.organizationId);
      const reimbursements = delegate(db, "reimbursement");
      const current = await reimbursements.findFirst({
        where: { id, organizationId: context.organizationId },
        include: { approvals: { orderBy: { approvalLevel: "asc" } }, member: { select: { id: true, userId: true } } },
      }) as { id: string; organizationId: string; memberId: string; amount: unknown; status: ReimbursementStatus; approvals?: Array<{ approverId: string; approvalLevel: number; action: ApprovalDecision; actedAt: Date; comment?: string | null }>; member?: { id: string; userId: string } } | null;
      if (!current) throw new AppError("NOT_FOUND", "Reimbursement not found in this workspace.");

      if (parsed.data.action === "PAY") {
        if (!parsed.data.transactionId) throw new AppError("VALIDATION", "A payment transaction is required.");
        const transaction = await delegate(db, "transaction").findFirst({ where: { id: parsed.data.transactionId, organizationId: context.organizationId, type: "REIMBURSEMENT_PAYMENT", amount: String(current.amount) }, select: { id: true, status: true } }) as { id: string; status: string } | null;
        if (!transaction || !["APPROVED", "PAID", "RECONCILED"].includes(transaction.status)) throw new AppError("BUSINESS_RULE", "The payment transaction must be an approved workspace transaction.");
        const paid = markReimbursementPaid(context, { organizationId: current.organizationId, status: current.status, transactionId: transaction.id });
        try {
          const claimed = await reimbursements.updateMany!({ where: { id: current.id, organizationId: context.organizationId, status: "APPROVED", transactionId: null }, data: { status: paid.status, paidAt: paid.paidAt, transactionId: paid.transactionId } });
          if (!claimed.count) throw new AppError("CONFLICT", "This reimbursement has already been processed.");
        } catch (error) {
          if (isUniqueConstraintError(error)) throw new AppError("CONFLICT", "The payment transaction is already linked to a reimbursement.");
          throw error;
        }
        const updated = await reimbursements.findUnique({ where: { id: current.id } });
        await postClaim(db,context,id,true);
        return {result:{updated,targetUserId:current.member?.userId},input:{resourceType:"REIMBURSEMENT",resourceId:id,action:"REIMBURSEMENT_PAID",metadata:{transactionId:transaction.id}}};
      }

      const approvals = (current.approvals ?? []).map((approval) => ({ approverId: approval.approverId, role: "TREASURER" as const, decision: approval.action, actedAt: approval.actedAt, comment: approval.comment ?? undefined }));
      const decision = authorizeReimbursementDecision(context, {
        organizationId: current.organizationId,
        memberId: current.memberId,
        amount: String(current.amount),
        status: current.status,
        approvals,
        decision: parsed.data.action === "APPROVE" ? "APPROVED" : parsed.data.action === "REJECT" ? "REJECTED" : "REQUEST_CHANGES",
        comment: parsed.data.comment,
      });
      try {
        await delegate(db, "reimbursementApproval").create({ data: { reimbursementId: current.id, organizationId: context.organizationId, approverId: context.userId, approvalLevel: decision.approvals.length, action: decision.record.decision, comment: parsed.data.comment?.trim() || undefined } });
      } catch (error) {
        if (isUniqueConstraintError(error)) throw new AppError("CONFLICT", "This reimbursement approval level was already recorded. Refresh and try again.");
        throw error;
      }
      const updated = await reimbursements.update({ where: { id: current.id }, data: { status: decision.nextStatus, ...(decision.complete ? { approvedAt: new Date() } : {}) } });
      if(decision.complete && parsed.data.action==="APPROVE") await postClaim(db,context,id,false);
      return {result:{updated,targetUserId:current.member?.userId},input:{resourceType:"REIMBURSEMENT",resourceId:id,action:"REIMBURSEMENT_"+parsed.data.action,metadata:{complete:decision.complete}}};
    });
    
    if (result.targetUserId && result.targetUserId !== context.userId) {
      await persistNotification({ organizationId: context.organizationId, userId: result.targetUserId }, {
        organizationId: context.organizationId,
        userId: result.targetUserId,
        category: "REIMBURSEMENT",
        title: parsed.data.action === "PAY" ? "Reimbursement paid" : parsed.data.action === "APPROVE" ? "Reimbursement approved" : parsed.data.action === "REJECT" ? "Reimbursement rejected" : "Reimbursement needs changes",
        message: "Your reimbursement request was updated to " + String((result.updated as { status?: string }).status ?? "updated").toLowerCase().replaceAll("_", " ") + ".",
        resourceId: id,
        href: "/dashboard/reimbursements",
        channels: ["IN_APP"],
      }).catch(() => undefined);
    }
    return ok(result.updated);
  } catch (error) {
    return fail(error, 400);
  }
}
