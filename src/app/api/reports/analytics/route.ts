import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { aggregateTransactions, buildCashFlowSeries, calculateApprovalAnalytics } from "@/server/reports/analytics.service";
import { buildExecutiveInsights } from "@/server/reports/reporting.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { deriveFinancialHealthInput } from "@/server/reports/health-score.service";
import { toMinorUnits } from "@/server/treasury/money";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const dataset = await loadReportDataset(context);
    const approvalAnalytics = calculateApprovalAnalytics(dataset.approvals.map((approval) => ({ createdAt: approval.transaction?.createdAt ?? new Date(), actedAt: approval.actedAt, action: approval.action })));
    const aggregate = aggregateTransactions(dataset.transactions);
    const allocatedBudgetMinor = dataset.budgets.reduce((sum, budget) => sum + toMinorUnits(String(budget.totalAllocated ?? "0")), 0n);
    const sponsorCommittedMinor = dataset.sponsorships.reduce((sum, sponsorship) => sum + toMinorUnits(String(sponsorship.committedAmount ?? "0")), 0n);
    const sponsorReceivedMinor = dataset.sponsorships.reduce((sum, sponsorship) => sum + toMinorUnits(String(sponsorship.receivedAmount ?? "0")), 0n);
    const healthInput = deriveFinancialHealthInput({
      ledgerBalanceMinor: dataset.ledgerBalanceMinor,
      settledExpenseMinor: aggregate.expenseMinor,
      allocatedBudgetMinor,
      completedApprovalCount: approvalAnalytics.completedCount,
      averageApprovalHours: approvalAnalytics.averageHours,
      reimbursementBacklog: dataset.reimbursements.filter((item) => !["PAID", "RECONCILED", "REJECTED"].includes(String(item.status))).length,
      sponsorCommittedMinor,
      sponsorReceivedMinor,
      settledExpenseCount: dataset.settledExpenseCount,
      documentedExpenseCount: dataset.documentedExpenseCount,
    });
    const insights = buildExecutiveInsights(dataset.transactions, healthInput);
    return ok({ ...insights, cashFlow: buildCashFlowSeries(dataset.transactions), approvalAnalytics });
  } catch (error) {
    return fail(error, 400);
  }
}
