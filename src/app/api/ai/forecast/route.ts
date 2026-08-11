import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { buildForecastCurve, forecastBudgetRisk } from "@/server/ai/forecasting.service";
import { aggregateTransactions, buildCashFlowSeries } from "@/server/reports/analytics.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { toMinorUnits } from "@/server/treasury/money";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const requestedDays = Number(request.nextUrl.searchParams.get("days") ?? 30);
    const days = Number.isFinite(requestedDays) ? Math.max(7, Math.min(365, Math.floor(requestedDays))) : 30;
    const dataset = await loadReportDataset(context);
    const cashFlow = buildCashFlowSeries(dataset.transactions);
    const aggregate = aggregateTransactions(dataset.transactions);
    const allocatedMinor = dataset.budgets.reduce((sum, budget) => sum + toMinorUnits(String(budget.totalAllocated ?? "0")), 0n);
    const earliest = dataset.transactions.reduce<Date | undefined>((first, transaction) => !first || transaction.transactionDate < first ? transaction.transactionDate : first, undefined);
    const observedDays = earliest ? Math.max(1, Math.ceil((Date.now() - earliest.getTime()) / 86_400_000)) : 30;
    const forecast = buildForecastCurve({ currentBalance: dataset.ledgerBalanceMinor, cashFlow, days });
    const budget = forecastBudgetRisk({ allocatedMinor, spentMinor: aggregate.expenseMinor, dailySpendMinor: aggregate.expenseMinor / BigInt(observedDays), daysRemaining: days });
    return ok({ organizationId: context.organizationId, generatedAt: new Date().toISOString(), forecast, budget });
  } catch (error) {
    return fail(error, 400);
  }
}
