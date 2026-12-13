import {withAuditedTransaction} from "@/server/audit/audit.service";
import type {PrismaClientLike} from "@/server/db/client";
import {books,lockBooks} from "@/server/accounting/posting";
import {checkReceipt} from "@/server/club/dues";
import {linkFiles} from "@/server/club/link-files";
import { createHash } from "node:crypto";
import { AppError, isUniqueConstraintError } from "@/server/errors/AppError";
import { delegate } from "@/server/db/delegate";
import { getDb, withDb, withDbTransaction } from "@/server/db/client";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { validateTransactionInput } from "@/server/treasury/financial-validation";
import { assertTransition } from "@/server/treasury/transaction-state";
import { toMinorUnits } from "@/server/treasury/money";
import { createReversalPlan } from "@/server/treasury/reversal.service";
import { appendTransactionLedgerEntry } from "@/server/ledger/ledger.service";

function transactionPayloadHash(input: ReturnType<typeof validateTransactionInput>) {
  const normalized = {
    ...input,
    evidenceIds:input.evidenceIds.length?input.evidenceIds:undefined,
    amount: undefined,
    amountMinor: toMinorUnits(input.amount).toString(),
  };
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export async function createTreasuryTransaction(context: TenantContext, rawInput: unknown, rawIdempotencyKey?: string | null) {
  requirePermission(context, "transactions:create");
  const input = validateTransactionInput(rawInput);
  const idempotencyKey = rawIdempotencyKey?.trim();
  if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
    throw new AppError("VALIDATION", "A valid Idempotency-Key header is required for transaction creation.");
  }
  const payloadHash = transactionPayloadHash(input);
  try {
    const create=async (db:PrismaClientLike) => {
      const client=books(db);
      if(input.dueId || input.evidenceIds.length || input.linkedBudgetId)await lockBooks(client,context.organizationId);
      const transactions = delegate(db, "transaction");
      const previous = await transactions.findFirst({ where: { organizationId: context.organizationId, idempotencyKey } });
      if (previous) {
        if ((previous as { idempotencyPayloadHash?: string | null }).idempotencyPayloadHash !== payloadHash) throw new AppError("CONFLICT", "This Idempotency-Key was already used with different transaction details.");
        return { transaction: previous, replayed: true };
      }

      if(input.dueId)await checkReceipt(client,context.organizationId,input.dueId,input.linkedEventId??null,String(input.amount));
      if(input.linkedBudgetId && !await client.budgetCategory.findFirst({where:{organizationId:context.organizationId,budgetId:input.linkedBudgetId,category:input.category,active:true,budget:{status:"ACTIVE",deletedAt:null}}}))throw new AppError("VALIDATION","Choose an active budget category.");
      const duplicateReference = await transactions.findFirst({ where: { organizationId: context.organizationId, referenceNumber: input.referenceNumber }, select: { id: true } });
      if (duplicateReference) throw new AppError("CONFLICT", "That transaction reference number is already in use in this workspace.");

      const account = await delegate(db, "treasuryAccount").findFirst({ where: { id: input.accountId, organizationId: context.organizationId }, select: { id: true } });
      if (!account) throw new AppError("NOT_FOUND", "Treasury account not found.");
      for (const [model,id] of [["treasuryAccount",input.destinationId],["transaction",input.correctsId],
        ["reimbursement",input.claimId],["sponsorship",input.linkedSponsorshipId]] as const) {
        if(id && !await delegate(db,model).findFirst({where:{id,organizationId:context.organizationId},select:{id:true}}))
          throw new AppError("NOT_FOUND","Invalid workspace reference.");
      }
      if (input.linkedEventId) {
        const event = await delegate(db, "event").findFirst({ where: { id: input.linkedEventId, organizationId: context.organizationId }, select: { id: true } });
        if (!event) throw new AppError("NOT_FOUND", "Linked event not found.");
      }
      if (input.linkedBudgetId) {
        const budget = await delegate(db, "budget").findFirst({ where: { id: input.linkedBudgetId, organizationId: context.organizationId }, select: { id: true } });
        if (!budget) throw new AppError("NOT_FOUND", "Linked budget not found.");
      }
      const transaction = await transactions.create({
        data: {
          organizationId: context.organizationId,
          dueId:input.dueId,
          accountId: input.accountId,
          createdBy: context.userId,
          amount: input.amount,
          type: input.type,
          status: "DRAFT",
          category: input.category,
          description: input.description,
          referenceNumber: input.referenceNumber,
          idempotencyKey,
          idempotencyPayloadHash: payloadHash,
          transactionDate: input.transactionDate,
          vendor: input.vendor,
          linkedEventId: input.linkedEventId,
          linkedBudgetId: input.linkedBudgetId,
          destinationId:input.destinationId,correctsId:input.correctsId,claimId:input.claimId,linkedSponsorshipId:input.linkedSponsorshipId,
        },
      });
      await linkFiles(client,context,input.evidenceIds,{transactionId:(transaction as {id:string}).id});
      return { transaction, replayed: false };
    };
    if(!input.evidenceIds.length&&!input.dueId)return await withDbTransaction(create);
    // A replay must never append a second attachment or audit entry.
    const replay = new Error("Replayed club transaction");
    let prior:Awaited<ReturnType<typeof create>>|undefined;
    try{
      const {result}=await withAuditedTransaction(context,async db=>{
        const created=await create(db);
        if(created.replayed){prior=created;throw replay;}
        const transaction=created.transaction as {id:string;type:string;status:string};
        return {result:created,input:{resourceType:"TRANSACTION",resourceId:transaction.id,action:"TRANSACTION_CREATED",metadata:{type:transaction.type,status:transaction.status,evidenceIds:input.evidenceIds,dueId:input.dueId??null}}};
      });
      return result;
    }catch(error){if(error===replay&&prior)return prior;throw error;}
  } catch (error) {
    if (error instanceof AppError || !isUniqueConstraintError(error)) throw error;
    const previous = await withDb((db) => delegate(db, "transaction").findFirst({ where: { organizationId: context.organizationId, idempotencyKey } }));
    if (previous) {
      if ((previous as { idempotencyPayloadHash?: string | null }).idempotencyPayloadHash !== payloadHash) throw new AppError("CONFLICT", "This Idempotency-Key was already used with different transaction details.");
      return { transaction: previous, replayed: true };
    }
    throw new AppError("CONFLICT", "The transaction reference number is already in use in this workspace.");
  }
}

export async function submitTreasuryTransaction(context: TenantContext, transactionId: string) {
  requirePermission(context, "transactions:create");
  return withDbTransaction(async (db) => {
    const transactions = delegate(db, "transaction");
    const current = (await transactions.findFirst({
      where: { id: transactionId, organizationId: context.organizationId },
    })) as { status: "DRAFT"; version: number } | null;
    if (!current) throw new AppError("NOT_FOUND", "Transaction not found in this workspace.");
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

export async function reverseTreasuryTransaction(context: TenantContext, transactionId: string, reason: string) {
  requirePermission(context, "transactions:reverse");
  const {withAuditedTransaction}=await import("@/server/audit/audit.service");
  const {postTransaction,lockBooks,books}=await import("@/server/accounting/posting");
  const {result}=await withAuditedTransaction(context, async (db) => {
    await lockBooks(books(db),context.organizationId);
    const transactions = delegate(db, "transaction");
    const current = await transactions.findFirst({ where: { id: transactionId, organizationId: context.organizationId }, select: { id: true, organizationId: true, accountId: true, amount: true, type: true, status: true, referenceNumber: true, version: true } }) as { id: string; organizationId: string; accountId: string; amount: unknown; type: string; status: string; referenceNumber: string; version: number } | null;
    if (!current) throw new AppError("NOT_FOUND", "Transaction not found in this workspace.");
    const existing = await delegate(db, "transactionReversal").findFirst({ where: { organizationId: context.organizationId, originalTransactionId: current.id }, select: { reversalTransactionId: true } });
    const plan = createReversalPlan(context, { organizationId: current.organizationId, originalTransactionId: current.id, accountId: current.accountId, amount: String(current.amount), originalType: current.type, originalStatus: current.status, reason, alreadyReversed: Boolean(existing) });
    let reversal;
    try {
      reversal = await transactions.create({ data: {
        ...plan.transaction, category:"Reversal",
        amount: String(current.amount),
        createdBy: context.userId,
        approvedBy: context.userId,
        approvedAt: new Date(),
        referenceNumber: `REV-${current.id}`,
      } });
    } catch (error) {
      if (isUniqueConstraintError(error)) throw new AppError("CONFLICT", "A reversal for this transaction is already being recorded. Refresh and try again.");
      throw error;
    }
    const reversalId = (reversal as { id: string }).id;
    await postTransaction(db,context,reversalId,current.id);
    await appendTransactionLedgerEntry(context, db, {
      organizationId: context.organizationId,
      transactionId: reversalId,
      accountId: current.accountId,
      transactionType: current.type,
      amount: String(current.amount),
      reversing: true,
    });
    try {
      await delegate(db, "transactionReversal").create({ data: { organizationId: context.organizationId, originalTransactionId: current.id, reversalTransactionId: reversalId, reason: plan.reason, createdBy: context.userId } });
    } catch (error) {
      if (isUniqueConstraintError(error)) throw new AppError("CONFLICT", "A reversal for this transaction is already recorded. Refresh and try again.");
      throw error;
    }
    if (!transactions.updateMany) throw new AppError("DATABASE", "The transaction repository cannot record concurrency-safe reversals.");
    const updatedCount = await transactions.updateMany({ where: { id: current.id, organizationId: context.organizationId, version: current.version }, data: { status: "REVERSED", version: { increment: 1 } } });
    if (!updatedCount.count) throw new AppError("CONFLICT", "This transaction changed while the reversal was being recorded. Refresh and try again.");
    const updated = await transactions.findUnique({ where: { id: current.id } });
    return {result:{ original: updated, reversal },input:{resourceType:"TRANSACTION",resourceId:current.id,
      action:"TRANSACTION_REVERSED",metadata:{reversalTransactionId:reversalId,reason:plan.reason}}};
  });
  return result;
}

export async function getTreasuryAccountBalance(context: TenantContext, accountId: string) {
  requirePermission(context, "transactions:view");
  const account = await delegate(getDb(), "treasuryAccount").findFirst({
    where: { id: accountId, organizationId: context.organizationId },
    select: { id: true, name: true, currency: true },
  });
  if (!account) throw new Error("Treasury account not found");
  const {readBooks}=await import("@/server/accounting/reports");
  const report=await readBooks(context.organizationId);
  const chart=report.trial.find(a=>a.treasuryId===accountId);
  const entries=report.register.flatMap(j=>j.lines.filter(l=>l.accountId===chart?.id).map(l=>({...l,reference:j.reference,postingDate:j.postingDate})));
  return {account,entries,balance:report.complete?chart?.balance??"0.00":null};
}
