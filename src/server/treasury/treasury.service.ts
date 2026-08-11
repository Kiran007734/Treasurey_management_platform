import { delegate } from "@/server/db/delegate";
import { getDb, withDbTransaction } from "@/server/db/client";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { validateTransactionInput } from "@/server/treasury/financial-validation";
import { assertTransition } from "@/server/treasury/transaction-state";

export async function createTreasuryTransaction(context: TenantContext, rawInput: unknown) {
  requirePermission(context, "transactions:create");
  const input = validateTransactionInput(rawInput);
  return withDbTransaction(async (db) => {
    const accounts = delegate(db, "treasuryAccount");
    const account = await accounts.findFirst({
      where: { id: input.accountId, organizationId: context.organizationId },
      select: { id: true },
    });
    if (!account) throw new Error("Treasury account not found");
    if (input.linkedEventId) {
      const event = await delegate(db, "event").findFirst({
        where: { id: input.linkedEventId, organizationId: context.organizationId },
        select: { id: true },
      });
      if (!event) throw new Error("Linked event not found");
    }
    if (input.linkedBudgetId) {
      const budget = await delegate(db, "budget").findFirst({
        where: { id: input.linkedBudgetId, organizationId: context.organizationId },
        select: { id: true },
      });
      if (!budget) throw new Error("Linked budget not found");
    }
    return delegate(db, "transaction").create({
      data: {
        organizationId: context.organizationId,
        accountId: input.accountId,
        createdBy: context.userId,
        amount: input.amount,
        type: input.type,
        status: "DRAFT",
        category: input.category,
        description: input.description,
        referenceNumber: input.referenceNumber,
        transactionDate: input.transactionDate,
        vendor: input.vendor,
        linkedEventId: input.linkedEventId,
        linkedBudgetId: input.linkedBudgetId,
        attachments: input.attachments.length
          ? {
              create: input.attachments.map((attachment) => ({
                ...attachment,
                organizationId: context.organizationId,
                uploadedBy: context.userId,
              })),
            }
          : undefined,
      },
    });
  });
}

export async function submitTreasuryTransaction(context: TenantContext, transactionId: string) {
  requirePermission(context, "transactions:create");
  return withDbTransaction(async (db) => {
    const transactions = delegate(db, "transaction");
    const current = (await transactions.findFirst({
      where: { id: transactionId, organizationId: context.organizationId },
    })) as { status: "DRAFT"; version: number } | null;
    if (!current) throw new Error("Transaction not found");
    const next = assertTransition(current.status, "SUBMIT");
    return transactions.update({
      where: { id: transactionId },
      data: {
        status: next,
        submittedBy: context.userId,
        submittedAt: new Date(),
        version: { increment: 1 },
      },
    });
  });
}

export async function getTreasuryAccountBalance(context: TenantContext, accountId: string) {
  requirePermission(context, "transactions:view");
  const account = await delegate(getDb(), "treasuryAccount").findFirst({
    where: { id: accountId, organizationId: context.organizationId },
    select: { id: true, name: true, currency: true },
  });
  if (!account) throw new Error("Treasury account not found");
  const entries = await delegate(getDb(), "ledgerEntry").findMany({
    where: { accountId, organizationId: context.organizationId },
    orderBy: { sequenceNumber: "asc" },
  });
  return { account, entries };
}
