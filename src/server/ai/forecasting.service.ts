import { forecastCashPosition, type ForecastPoint } from "@/server/reports/forecasting.service";
import { minorToDecimal } from "@/server/reports/analytics.service";
import { toMinorUnits } from "@/server/treasury/money";

export type ForecastScenario = "BEST_CASE" | "EXPECTED" | "WORST_CASE";

export function buildForecastCurve(input: { currentBalance: string | number | bigint; cashFlow: readonly ForecastPoint[]; days: number; sponsorInflows?: string | number | bigint; plannedExpenses?: string | number | bigint }) {
  const expected = forecastCashPosition(input);
  const current = toMinorUnits(input.currentBalance);
  const average = toMinorUnits(expected.averageDailyFlow);
  const spread = input.cashFlow.length ? input.cashFlow.reduce((sum, point) => sum + (point.netMinor < 0n ? -point.netMinor : point.netMinor), 0n) / BigInt(input.cashFlow.length) : 0n;
  const days = Math.max(7, Math.min(365, Math.floor(input.days)));
  const points = Array.from({ length: days }, (_, index) => {
    const day = index + 1;
    const expectedBalance = current + average * BigInt(day);
    const band = spread * BigInt(Math.max(1, Math.round(Math.sqrt(day))));
    return { day, expected: minorToDecimal(expectedBalance), bestCase: minorToDecimal(expectedBalance + band), worstCase: minorToDecimal(expectedBalance - band) };
  });
  return { ...expected, points, scenarios: [{ scenario: "BEST_CASE" as const, projectedBalance: expected.upperBound }, { scenario: "EXPECTED" as const, projectedBalance: expected.projectedBalance }, { scenario: "WORST_CASE" as const, projectedBalance: expected.lowerBound }] };
}

export function forecastBudgetRisk(input: { allocatedMinor: bigint; spentMinor: bigint; dailySpendMinor: bigint; daysRemaining: number }) {
  const projectedSpend = input.spentMinor + input.dailySpendMinor * BigInt(Math.max(0, input.daysRemaining));
  const variance = projectedSpend - input.allocatedMinor;
  return { allocated: input.allocatedMinor.toString(), spent: input.spentMinor.toString(), projectedSpend: projectedSpend.toString(), variance: variance.toString(), risk: variance > 0n ? "HIGH" as const : projectedSpend * 100n >= input.allocatedMinor * 85n ? "MEDIUM" as const : "LOW" as const, recommendation: variance > 0n ? "Review approved commitments and submit a governed reallocation before new spending." : "Continue monitoring the category burn rate against the approved allocation." };
}
