import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { recordTransactionApproval } from "@/server/governance/approval.service";
import { reconcileTransaction } from "@/server/treasury/reconciliation.service";
import { reverseTreasuryTransaction, submitTreasuryTransaction } from "@/server/treasury/treasury.service";
import { assertTransition, type TransactionAction } from "@/server/treasury/transaction-state";
import { writeAuditLog } from "@/server/audit/audit.service";
import { AppError } from "@/server/errors/AppError";

const actionInput = z.object({ action: z.enum(["SUBMIT", "MOVE_TO_REVIEW", "APPROVE", "REJECT", "REQUEST_CHANGES", "MARK_PAID", "RECONCILE", "REVERSE", "CANCEL"]), bankReference: z.string().trim().optional(), statementReference: z.string().trim().optional(), notes: z.string().trim().max(500).optional(), comment: z.string().trim().max(1_000).optional(), reason: z.string().trim().max(1_000).optional() });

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
    const permission = action === "SUBMIT" || action === "CANCEL" ? "transactions:create" : action === "RECONCILE" ? "transactions:reconcile" : action === "REVERSE" ? "transactions:reverse" : "transactions:approve";
    const context = await requireApiContext(request, { permission });
    const current = await withDb((db) => delegate(db, "transaction").findFirst({ where: { id, organizationId: context.organizationId }, select: { id: true, organizationId: true, status: true, amount: true, version: true } })) as { id: string; organizationId: string; status: string; amount: unknown; version: number } | null;
    if (!current) return fail(new Error("Transaction not found in this workspace."), 404);
    if (action === "SUBMIT") {
      const transaction = await submitTreasuryTransaction(context, id);
      await writeAuditLog(context, { resourceType: "TRANSACTION", resourceId: id, action: "TRANSACTION_SUBMITTED", metadata: { status: (transaction as { status?: string }).status } });
      return ok(transaction);
    }
    if (action === "REVERSE") {
      const result = await reverseTreasuryTransaction(context, id, parsed.data.reason ?? "");

      return ok(result);
    }
    if (["APPROVE", "REJECT", "REQUEST_CHANGES"].includes(action)) {
      const result = await recordTransactionApproval(context, { transactionId: id, decision: action as "APPROVED" | "REJECTED" | "REQUEST_CHANGES", comment: parsed.data.comment });

      return ok(result);
    }
    if (action === "RECONCILE") {
      const result = reconcileTransaction(context, { organizationId: current.organizationId, status: current.status as Parameters<typeof reconcileTransaction>[1]["status"], bankReference: parsed.data.bankReference ?? "", statementReference: parsed.data.statementReference, notes: parsed.data.notes });
      const updated = await withDb(async (db) => {
        const transactions = delegate(db, "transaction");
        if (!transactions.updateMany) throw new AppError("DATABASE", "The transaction repository cannot record concurrency-safe reconciliation.");
        const changed = await transactions.updateMany({ where: { id, organizationId: context.organizationId, version: current.version }, data: { ...result, version: { increment: 1 } } });
        if (!changed.count) throw new AppError("CONFLICT", "This transaction changed while reconciliation was being recorded. Refresh and try again.");
        return transactions.findUnique({ where: { id } });
      });
      await writeAuditLog(context, { resourceType: "TRANSACTION", resourceId: id, action: "TRANSACTION_RECONCILED", metadata: { bankReference: parsed.data.bankReference } });
      return ok(updated);
    }
    const transition = assertTransition(current.status as Parameters<typeof assertTransition>[0], action as TransactionAction);
    const data: Record<string, unknown> = { status: transition, version: { increment: 1 } };
    if (action === "MARK_PAID") data.paidAt = new Date();
    const updated = await withDb(async (db) => {
      const transactions = delegate(db, "transaction");
      if (!transactions.updateMany) throw new AppError("DATABASE", "The transaction repository cannot record concurrency-safe state changes.");
      const changed = await transactions.updateMany({ where: { id, organizationId: context.organizationId, version: current.version }, data });
      if (!changed.count) throw new AppError("CONFLICT", "This transaction changed while the state change was being recorded. Refresh and try again.");
      return transactions.findUnique({ where: { id } });
    });
    await writeAuditLog(context, { resourceType: "TRANSACTION", resourceId: id, action: "TRANSACTION_" + action, metadata: { nextStatus: transition } });
    return ok(updated);
  } catch (error) {
    return fail(error, 400);
  }
}
