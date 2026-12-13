import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { detectTransactionAnomalies } from "@/server/ai/anomaly.service";
import { recommendTreasuryActions } from "@/server/ai/recommendation.service";
import { aggregateTransactions, calculateApprovalAnalytics } from "@/server/reports/analytics.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { toMinorUnits } from "@/server/treasury/money";
import { writeAuditLog } from "@/server/audit/audit.service";

const generateInput = z.object({ kind: z.enum(["ANOMALY", "RECOMMENDATION"]).default("ANOMALY") });
const actionInput = z.object({ id: z.string().uuid(), action: z.enum(["ACCEPT", "DISMISS"]) });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const insights = await withDb((db) => delegate(db, "aIInsight").findMany({ where: { organizationId: context.organizationId }, orderBy: { generatedAt: "desc" }, take: 200, select: { id: true, organizationId: true, insightType: true, title: true, narrative: true, severity: true, evidence: true, acceptedAt: true, dismissedAt: true, modelVersion: true, generatedAt: true } }));
    return ok(insights);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const parsed = generateInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Insight generation request is invalid."), 422);
    const dataset = await loadReportDataset(context);
    const aggregate = aggregateTransactions(dataset.transactions);
    const items = parsed.data.kind === "ANOMALY"
      ? detectTransactionAnomalies(dataset.transactions)
      : (() => {
          const allocated = dataset.budgets.reduce((sum, budget) => sum + toMinorUnits(String(budget.totalAllocated ?? "0")), 0n);
          const approvals = calculateApprovalAnalytics(dataset.approvals.map((approval) => ({ createdAt: approval.transaction?.createdAt ?? new Date(), actedAt: approval.actedAt, action: approval.action })));
          return recommendTreasuryActions({ balanceMinor: dataset.ledgerBalanceMinor, lowBalanceThresholdMinor: 100_000n, budgetUtilization: allocated > 0n ? Number((aggregate.expenseMinor * 100n) / allocated) : 0, overdueApprovals: approvals.overdue, outstandingSponsors: dataset.sponsorships.filter((item) => !["RECEIVED", "CLOSED"].includes(String(item.status))).length, missingReceipts: dataset.reimbursements.filter((item) => !["PAID", "RECONCILED", "REJECTED"].includes(String(item.status))).length });
        })();
    const persisted = await withDb(async (db) => Promise.all(items.map((item) => delegate(db, "aIInsight").create({ data: { organizationId: context.organizationId, insightType: item.type, title: item.title, narrative: item.narrative, severity: item.severity, evidence: item.evidence, modelVersion: item.modelVersion } }))));
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: "ai:" + parsed.data.kind, action: "AI_INSIGHTS_GENERATED", metadata: { count: persisted.length, kind: parsed.data.kind } });
    return ok(persisted, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const parsed = actionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Insight review action is invalid."), 422);
    const insight = await withDb((db) => delegate(db, "aIInsight").findFirst({ where: { id: parsed.data.id, organizationId: context.organizationId } }));
    if (!insight) return fail(new Error("Insight not found."), 404);
    const updated = await withDb((db) => delegate(db, "aIInsight").update({ where: { id: parsed.data.id }, data: parsed.data.action === "ACCEPT" ? { acceptedAt: new Date(), dismissedAt: null } : { dismissedAt: new Date(), acceptedAt: null } }));
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: parsed.data.id, action: "AI_INSIGHT_" + parsed.data.action });
    return ok(updated);
  } catch (error) {
    return fail(error, 400);
  }
}
