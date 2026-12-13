import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { buildCashFlowSeries } from "@/server/reports/analytics.service";
import { forecastCashPosition, modelScenario } from "@/server/reports/forecasting.service";
import { loadReportDataset } from "@/server/reports/report-data.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const dataset = await loadReportDataset(context);
    const cashFlow = buildCashFlowSeries(dataset.transactions).map((point) => ({ date: point.date, net: point.net, netMinor: point.netMinor }));
    const days = Number(request.nextUrl.searchParams.get("days") ?? 30);
    const forecast = forecastCashPosition({ currentBalance: dataset.ledgerBalanceMinor, cashFlow, days: Number.isFinite(days) ? Math.max(7, Math.min(365, days)) : 30, asOf: new Date() });
    const scenario = modelScenario({ currentBalance: dataset.ledgerBalanceMinor, sponsorDelay: request.nextUrl.searchParams.get("sponsorDelay") ?? "0", costIncrease: request.nextUrl.searchParams.get("costIncrease") ?? "0", emergencyExpense: request.nextUrl.searchParams.get("emergencyExpense") ?? "0" });
    return ok({ forecast, scenario, cashFlow });
  } catch (error) {
    return fail(error, 400);
  }
}
