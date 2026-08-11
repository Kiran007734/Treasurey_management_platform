import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { toMinorUnits } from "@/server/treasury/money";
import { aggregateTransactions, calculateApprovalAnalytics, toDisplayCurrency } from "@/server/reports/analytics.service";
import { calculateFinancialHealth } from "@/server/reports/health-score.service";
import { loadReportDataset } from "@/server/reports/report-data.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const dataset = await loadReportDataset(context);
    const aggregate = aggregateTransactions(dataset.transactions);
    const allocated = dataset.budgets.reduce((sum, budget) => sum + toMinorUnits(String(budget.totalAllocated ?? "0")), 0n);
    const sponsorCommitted = dataset.sponsorships.reduce((sum, sponsorship) => sum + toMinorUnits(String(sponsorship.committedAmount ?? "0")), 0n);
    const sponsorReceived = dataset.sponsorships.reduce((sum, sponsorship) => sum + toMinorUnits(String(sponsorship.receivedAmount ?? "0")), 0n);
    const pendingReimbursements = dataset.reimbursements.filter((reimbursement) => !["PAID", "RECONCILED", "REJECTED"].includes(String(reimbursement.status))).reduce((sum, reimbursement) => sum + toMinorUnits(String(reimbursement.amount ?? "0")), 0n);
    const approvalAnalytics = calculateApprovalAnalytics(dataset.approvals.map((approval) => ({ createdAt: approval.transaction?.createdAt ?? new Date(), actedAt: approval.actedAt, action: approval.action })));
    const health = calculateFinancialHealth({ liquidityRatio: aggregate.expenseMinor > 0n ? Number(dataset.ledgerBalanceMinor) / Number(aggregate.expenseMinor) : 2, budgetUtilization: allocated > 0n ? Number((aggregate.expenseMinor * 100n) / allocated) : 0, approvalHours: approvalAnalytics.averageHours, reimbursementBacklog: dataset.reimbursements.filter((reimbursement) => !["PAID", "RECONCILED", "REJECTED"].includes(String(reimbursement.status))).length, sponsorCollectionRate: sponsorCommitted > 0n ? Number((sponsorReceived * 100n) / sponsorCommitted) : 100, cashFlowStability: 84, auditCompliance: 100, documentationCompleteness: 92 });
    return ok({ metrics: { currentBalance: toDisplayCurrency(dataset.ledgerBalanceMinor), income: toDisplayCurrency(aggregate.incomeMinor), expense: toDisplayCurrency(aggregate.expenseMinor), netCashFlow: toDisplayCurrency(aggregate.netMinor), budgetUtilization: allocated > 0n ? Number((aggregate.expenseMinor * 100n) / allocated) : 0, sponsorCollectionRate: sponsorCommitted > 0n ? Number((sponsorReceived * 100n) / sponsorCommitted) : 100, pendingReimbursements: toDisplayCurrency(pendingReimbursements), pendingApprovals: approvalAnalytics.backlog, healthScore: health.score }, health, categorySpending: aggregate.categorySpending, monthlyTrend: aggregate.monthlyTrend, largestTransactions: aggregate.largestTransactions, approvalAnalytics });
  } catch (error) {
    return fail(error, 400);
  }
}
