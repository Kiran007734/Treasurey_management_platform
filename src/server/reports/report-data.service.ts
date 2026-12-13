import "server-only";
import { getDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import type { TenantContext } from "@/server/tenant/context";
import { readBooks } from "@/server/accounting/reports";
import { toMinorUnits } from "@/server/treasury/money";
import { AppError } from "@/server/errors/AppError";
import { isIncome, isSettled } from "./analytics.service";
import type { ReportTransaction } from "./types";

type TransactionRow = { id: string; amount: unknown; type: string; status: string; category: string; description: string; referenceNumber: string; transactionDate: Date; attachments?: Array<{ id: string }>; event?: { name?: string } | null; account?: { name?: string } | null };
type AmountRow = { amount?: unknown; committedAmount?: unknown; receivedAmount?: unknown; pendingAmount?: unknown; totalAllocated?: unknown; status?: string };

export async function loadReportDataset(context: TenantContext) {
  const db = getDb();
  const transactionsPromise = delegate(db, "transaction").findMany({ where: { organizationId: context.organizationId }, select: { id: true, amount: true, type: true, status: true, category: true, description: true, referenceNumber: true, transactionDate: true, attachments: { select: { id: true } }, event: { select: { name: true } }, account: { select: { name: true } } } });
  const ledgerPromise = readBooks(context.organizationId);
  const budgetsPromise = delegate(db, "budget").findMany({ where: { organizationId: context.organizationId, deletedAt: null, status: "ACTIVE" }, select: { totalAllocated: true, status: true } });
  const sponsorshipsPromise = delegate(db, "sponsorship").findMany({ where: { organizationId: context.organizationId, status: { in: ["COMMITTED", "PARTIAL", "RECEIVED"] } }, select: { committedAmount: true, receivedAmount: true, pendingAmount: true, status: true } });
  const reimbursementsPromise = delegate(db, "reimbursement").findMany({ where: { organizationId: context.organizationId }, select: { amount: true, status: true } });
  const approvalsPromise = delegate(db, "transactionApproval").findMany({ where: { organizationId: context.organizationId }, select: { actedAt: true, action: true, transaction: { select: { createdAt: true } } } });
  const pendingApprovalPromise = delegate(db, "transaction").count?.({ where: { organizationId: context.organizationId, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }) ?? Promise.resolve(0);
  const [transactionRows, ledgerRows, budgetRows, sponsorshipRows, reimbursementRows, approvalRows, pendingApprovalCount] = await Promise.all([transactionsPromise, ledgerPromise, budgetsPromise, sponsorshipsPromise, reimbursementsPromise, approvalsPromise, pendingApprovalPromise]);
  const raw = (transactionRows as TransactionRow[]).map((row): ReportTransaction => ({ id: row.id, amount: String(row.amount), type: row.type, status: row.status, category: row.category, description: row.description, referenceNumber: row.referenceNumber, transactionDate: new Date(row.transactionDate), attachmentCount: row.attachments?.length ?? 0, eventName: row.event?.name, accountName: row.account?.name }));
  if(ledgerRows.audit.errors.length) throw new AppError("BUSINESS_RULE","Financial history is incomplete. Review Accounting reconciliation.");
  const amount=ledgerRows.summary.cash;
  const ledgerBalanceMinor=amount.startsWith("-")?-toMinorUnits(amount.slice(1)):toMinorUnits(amount);
  const accounts=new Map(ledgerRows.trial.map(a=>[a.id,a]));
  let cashMovementMinor=0n;
  for(const j of ledgerRows.register) if(j.kind!=="OPENING" && j.returnMode!=="OPENING") for(const line of j.lines) {
    if(accounts.get(line.accountId)?.treasuryId)cashMovementMinor+=toMinorUnits(line.debit)-toMinorUnits(line.credit);
  }
  const sources=new Map(raw.map(row=>[row.id,row]));
  const transactions:ReportTransaction[]=raw.filter(row=>!isSettled(row) && row.status!=="REVERSED");
  for(const j of ledgerRows.register) {
    const t=sources.get(j.transactionId??(j.metadata as {transactionId?:string})?.transactionId??"");
    for(const line of j.lines) {
      const a=accounts.get(line.accountId);
      if(!a || !["INCOME","EXPENSE"].includes(a.classification)) continue;
      const debit=toMinorUnits(line.debit)>0n;
      transactions.push({eventId:j.eventId,id:j.returnOf?j.id:t?.id??j.id,amount:debit?line.debit:line.credit,
        contra:debit===(a.classification==="INCOME"),type:a.classification,status:"APPROVED",
        description:j.description,referenceNumber:t?.referenceNumber??j.reference,transactionDate:j.postingDate,
        category:t?.category??a.name,eventName:t?.eventName,accountName:t?.accountName,attachmentCount:t?.attachmentCount});
    }
  }
  const settledExpenses = transactions.filter((transaction) => isSettled(transaction) && !isIncome(transaction) && transaction.type !== "TRANSFER");
  const cashAccounts = ledgerRows.trial.filter(a=>a.treasuryId).map(a=>({name:a.name, balance:a.balance}));
  return { cashAccounts, transactions, cashMovementMinor, ledgerBalanceMinor, settledExpenseCount: settledExpenses.length, documentedExpenseCount: settledExpenses.filter((transaction) => (transaction.attachmentCount ?? 0) > 0).length, pendingApprovalCount: Number(pendingApprovalCount), budgets: budgetRows as AmountRow[], sponsorships: sponsorshipRows as AmountRow[], reimbursements: reimbursementRows as AmountRow[], approvals: approvalRows as Array<{ actedAt?: Date | null; action: string; transaction?: { createdAt?: Date } | null }> };
}
