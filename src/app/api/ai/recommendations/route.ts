import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { aggregateTransactions, calculateApprovalAnalytics } from "@/server/reports/analytics.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { recommendTreasuryActions } from "@/server/ai/recommendation.service";
import { toMinorUnits } from "@/server/treasury/money";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const dataset = await loadReportDataset(context);
    const aggregate = aggregateTransactions(dataset.transactions);
    const allocated = dataset.budgets.reduce((sum, budget) => sum + toMinorUnits(String(budget.totalAllocated ?? "0")), 0n);
    const utilization = allocated > 0n ? Number((aggregate.expenseMinor * 100n) / allocated) : 0;
    const approvals = calculateApprovalAnalytics(dataset.approvals.map((approval) => ({ createdAt: approval.transaction?.createdAt ?? new Date(), actedAt: approval.actedAt, action: approval.action })));
    const outstandingSponsors = dataset.sponsorships.filter((sponsorship) => !["RECEIVED", "CLOSED"].includes(String(sponsorship.status))).length;
    const missingReceipts = dataset.reimbursements.filter((reimbursement) => !["PAID", "RECONCILED", "REJECTED"].includes(String(reimbursement.status))).length;
    return ok({ organizationId: context.organizationId, insights: recommendTreasuryActions({ balanceMinor: dataset.ledgerBalanceMinor, lowBalanceThresholdMinor: 100_000n, budgetUtilization: utilization, overdueApprovals: approvals.overdue, outstandingSponsors, missingReceipts }) });
  } catch (error) { return fail(error, 400); }
}
