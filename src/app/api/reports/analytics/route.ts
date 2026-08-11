import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { buildCashFlowSeries, calculateApprovalAnalytics } from "@/server/reports/analytics.service";
import { buildExecutiveInsights } from "@/server/reports/reporting.service";
import { loadReportDataset } from "@/server/reports/report-data.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const dataset = await loadReportDataset(context);
    const insights = buildExecutiveInsights(dataset.transactions, { liquidityRatio: 2.1, budgetUtilization: 61, approvalHours: 4.2, reimbursementBacklog: dataset.reimbursements.filter((item) => !["PAID", "RECONCILED", "REJECTED"].includes(String(item.status))).length, sponsorCollectionRate: 61, cashFlowStability: 84, auditCompliance: 100, documentationCompleteness: 92 });
    const approvalAnalytics = calculateApprovalAnalytics(dataset.approvals.map((approval) => ({ createdAt: approval.transaction?.createdAt ?? new Date(), actedAt: approval.actedAt, action: approval.action })));
    return ok({ ...insights, cashFlow: buildCashFlowSeries(dataset.transactions), approvalAnalytics });
  } catch (error) {
    return fail(error, 400);
  }
}
