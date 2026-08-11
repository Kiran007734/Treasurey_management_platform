import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { recordTransactionApproval } from "@/server/governance/approval.service";
import { reconcileTransaction } from "@/server/treasury/reconciliation.service";
import { submitTreasuryTransaction } from "@/server/treasury/treasury.service";
import { assertTransition, type TransactionAction } from "@/server/treasury/transaction-state";

const actionInput = z.object({ action: z.enum(["SUBMIT", "MOVE_TO_REVIEW", "APPROVE", "REJECT", "REQUEST_CHANGES", "MARK_PAID", "RECONCILE", "CANCEL"]), bankReference: z.string().trim().optional(), statementReference: z.string().trim().optional(), notes: z.string().trim().max(500).optional(), comment: z.string().trim().max(1_000).optional() });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const { id } = await params;
    const transaction = await withDb((db) => delegate(db, "transaction").findFirst({ where: { id, organizationId: context.organizationId }, include: { account: true, event: true, budget: true, approvals: { orderBy: { approvalLevel: "asc" } }, ledgerEntries: { orderBy: { sequenceNumber: "asc" } }, attachments: true } }));
    if (!transaction) return fail(new Error("Transaction not found in this workspace."), 404);
    return ok(transaction);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parsed = actionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Transaction action is invalid."), 422);
    const action = parsed.data.action;
    const permission = action === "SUBMIT" ? "transactions:create" : action === "RECONCILE" ? "transactions:reconcile" : "transactions:approve";
    const context = await requireApiContext(request, { permission });
    const current = await withDb((db) => delegate(db, "transaction").findFirst({ where: { id, organizationId: context.organizationId }, select: { id: true, organizationId: true, status: true, amount: true } })) as { id: string; organizationId: string; status: string; amount: unknown } | null;
    if (!current) return fail(new Error("Transaction not found in this workspace."), 404);
    if (action === "SUBMIT") return ok(await submitTreasuryTransaction(context, id));
    if (["APPROVE", "REJECT", "REQUEST_CHANGES"].includes(action)) return ok(await recordTransactionApproval(context, { transactionId: id, decision: action as "APPROVED" | "REJECTED" | "REQUEST_CHANGES", comment: parsed.data.comment }));
    if (action === "RECONCILE") {
      const result = reconcileTransaction(context, { organizationId: current.organizationId, status: current.status as Parameters<typeof reconcileTransaction>[1]["status"], bankReference: parsed.data.bankReference ?? "", statementReference: parsed.data.statementReference, notes: parsed.data.notes });
      return ok(await withDb((db) => delegate(db, "transaction").update({ where: { id }, data: result })));
    }
    const transition = assertTransition(current.status as Parameters<typeof assertTransition>[0], action as TransactionAction);
    const data: Record<string, unknown> = { status: transition, version: { increment: 1 } };
    if (action === "MARK_PAID") data.paidAt = new Date();
    return ok(await withDb((db) => delegate(db, "transaction").update({ where: { id }, data })));
  } catch (error) {
    return fail(error, 400);
  }
}
