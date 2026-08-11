import "server-only";
import { getDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import type { TenantContext } from "@/server/tenant/context";
import { signedLedgerAmount } from "@/server/ledger/ledger.service";
import type { ReportTransaction } from "./types";

type TransactionRow = { id: string; amount: unknown; type: string; status: string; category: string; description: string; referenceNumber: string; transactionDate: Date; event?: { name?: string } | null; account?: { name?: string } | null };
type LedgerRow = { entryType: "DEBIT" | "CREDIT"; amount: unknown };
type AmountRow = { amount?: unknown; committedAmount?: unknown; receivedAmount?: unknown; pendingAmount?: unknown; totalAllocated?: unknown; status?: string };

export async function loadReportDataset(context: TenantContext) {
  const db = getDb();
  const transactionsPromise = delegate(db, "transaction").findMany({ where: { organizationId: context.organizationId }, select: { id: true, amount: true, type: true, status: true, category: true, description: true, referenceNumber: true, transactionDate: true, event: { select: { name: true } }, account: { select: { name: true } } } });
  const ledgerPromise = delegate(db, "ledgerEntry").findMany({ where: { organizationId: context.organizationId }, select: { entryType: true, amount: true } });
  const budgetsPromise = delegate(db, "budget").findMany({ where: { organizationId: context.organizationId, deletedAt: null }, select: { totalAllocated: true, status: true } });
  const sponsorshipsPromise = delegate(db, "sponsorship").findMany({ where: { organizationId: context.organizationId }, select: { committedAmount: true, receivedAmount: true, pendingAmount: true, status: true } });
  const reimbursementsPromise = delegate(db, "reimbursement").findMany({ where: { organizationId: context.organizationId }, select: { amount: true, status: true } });
  const approvalsPromise = delegate(db, "transactionApproval").findMany({ where: { organizationId: context.organizationId }, select: { actedAt: true, action: true, transaction: { select: { createdAt: true } } } });
  const [transactionRows, ledgerRows, budgetRows, sponsorshipRows, reimbursementRows, approvalRows] = await Promise.all([transactionsPromise, ledgerPromise, budgetsPromise, sponsorshipsPromise, reimbursementsPromise, approvalsPromise]);
  const transactions = (transactionRows as TransactionRow[]).map((row): ReportTransaction => ({ id: row.id, amount: String(row.amount), type: row.type, status: row.status, category: row.category, description: row.description, referenceNumber: row.referenceNumber, transactionDate: new Date(row.transactionDate), eventName: row.event?.name, accountName: row.account?.name }));
  const ledgerBalanceMinor = (ledgerRows as LedgerRow[]).reduce((sum, row) => sum + signedLedgerAmount({ entryType: row.entryType, amount: String(row.amount) }), 0n);
  return { transactions, ledgerBalanceMinor, budgets: budgetRows as AmountRow[], sponsorships: sponsorshipRows as AmountRow[], reimbursements: reimbursementRows as AmountRow[], approvals: approvalRows as Array<{ actedAt?: Date | null; action: string; transaction?: { createdAt?: Date } | null }> };
}
