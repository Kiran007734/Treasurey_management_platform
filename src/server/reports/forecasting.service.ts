import { toMinorUnits } from "@/server/treasury/money";
import { minorToDecimal } from "./analytics.service";

export type ForecastPoint = { date: string; net: string; netMinor: bigint };

export function movingAverage(values: readonly bigint[], window = 3) {
  const sample = values.slice(Math.max(0, values.length - window));
  return sample.length ? sample.reduce((sum, value) => sum + value, 0n) / BigInt(sample.length) : 0n;
}

export function forecastCashPosition(input: { currentBalance: string | number | bigint; cashFlow: readonly ForecastPoint[]; days: number; asOf?: Date; sponsorInflows?: string | number | bigint; plannedExpenses?: string | number | bigint }) {
  const asOf = input.asOf ?? new Date();
  const endDay = Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate());
  const startDay = endDay - 29 * 86_400_000;
  const recent = input.cashFlow.filter((point) => {
    const day = Date.parse(`${point.date}T00:00:00.000Z`);
    return Number.isFinite(day) && day >= startDay && day <= endDay;
  });
  const flowByDay = new Map(recent.map((point) => [point.date, point.netMinor]));
  const lastSevenDays = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(endDay - (6 - index) * 86_400_000).toISOString().slice(0, 10);
    return flowByDay.get(day) ?? 0n;
  });
  const averageDailyFlow = lastSevenDays.reduce((sum, value) => sum + value, 0n) / 7n;
  const sponsorInflows = input.sponsorInflows ? toMinorUnits(input.sponsorInflows) : 0n;
  const plannedExpenses = input.plannedExpenses ? toMinorUnits(input.plannedExpenses) : 0n;
  const currentBalance = toMinorUnits(input.currentBalance);
  const projected = currentBalance + averageDailyFlow * BigInt(input.days) + sponsorInflows - plannedExpenses;
  const volatility = lastSevenDays.reduce((sum, value) => {
    const deviation = value - averageDailyFlow;
    return sum + (deviation < 0n ? -deviation : deviation);
  }, 0n) / 7n;
  const interval = volatility * BigInt(Math.max(1, Math.round(Math.sqrt(input.days))));
  const runwayDays = averageDailyFlow < 0n && currentBalance > 0n ? Number(currentBalance / -averageDailyFlow) : null;
  return { currentBalance: minorToDecimal(currentBalance), projectedBalance: minorToDecimal(projected), lowerBound: minorToDecimal(projected - interval), upperBound: minorToDecimal(projected + interval), averageDailyFlow: minorToDecimal(averageDailyFlow), runwayDays, risk: projected < 0n ? "HIGH" : projected < currentBalance / 4n ? "MEDIUM" : "LOW", observedDays: recent.length, minimumObservedDays: 7, forecastAvailable: recent.length >= 7 } as const;
}

export function modelScenario(input: { currentBalance: string | number | bigint; sponsorDelay?: string | number | bigint; costIncrease?: string | number | bigint; budgetReduction?: string | number | bigint; emergencyExpense?: string | number | bigint }) {
  const currentBalance = toMinorUnits(input.currentBalance);
  let negativeImpact = 0n;
  for (const value of [input.sponsorDelay, input.costIncrease, input.budgetReduction, input.emergencyExpense]) {
    if (value !== undefined) negativeImpact += toMinorUnits(value);
  }
  const projectedBalance = currentBalance - negativeImpact;
  return { currentBalance: minorToDecimal(currentBalance), impact: minorToDecimal(-negativeImpact), projectedBalance: minorToDecimal(projectedBalance), liquidityRisk: projectedBalance < 0n ? "Critical" : projectedBalance < currentBalance / 3n ? "Elevated" : "Managed" };
}
