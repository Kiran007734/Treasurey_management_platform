import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { toMinorUnits } from "@/server/treasury/money";
import { aggregateTransactions, calculateApprovalAnalytics, toDisplayCurrency } from "@/server/reports/analytics.service";
import { calculateFinancialHealth, deriveFinancialHealthInput } from "@/server/reports/health-score.service";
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
    const healthInput = deriveFinancialHealthInput({
      ledgerBalanceMinor: dataset.ledgerBalanceMinor,
      settledExpenseMinor: aggregate.expenseMinor,
      allocatedBudgetMinor: allocated,
      completedApprovalCount: approvalAnalytics.completedCount,
      averageApprovalHours: approvalAnalytics.averageHours,
      reimbursementBacklog: dataset.reimbursements.filter((reimbursement) => !["PAID", "RECONCILED", "REJECTED"].includes(String(reimbursement.status))).length,
      sponsorCommittedMinor: sponsorCommitted,
      sponsorReceivedMinor: sponsorReceived,
      settledExpenseCount: dataset.settledExpenseCount,
      documentedExpenseCount: dataset.documentedExpenseCount,
    });
    const health = calculateFinancialHealth(healthInput);
    return ok({ metrics: { currentBalance: toDisplayCurrency(dataset.ledgerBalanceMinor), income: toDisplayCurrency(aggregate.incomeMinor), expense: toDisplayCurrency(aggregate.expenseMinor), netCashFlow: toDisplayCurrency(dataset.cashMovementMinor), budgetUtilization: healthInput.budgetUtilization ?? null, sponsorCollectionRate: healthInput.sponsorCollectionRate ?? null, pendingReimbursements: toDisplayCurrency(pendingReimbursements), pendingApprovals: dataset.pendingApprovalCount, healthScore: health.score }, health, categorySpending: aggregate.categorySpending, monthlyTrend: aggregate.monthlyTrend, largestTransactions: aggregate.largestTransactions, approvalAnalytics });
  } catch (error) {
    return fail(error, 400);
  }
}
