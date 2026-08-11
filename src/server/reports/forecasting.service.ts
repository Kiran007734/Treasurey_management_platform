import { toMinorUnits } from "@/server/treasury/money";
import { minorToDecimal } from "./analytics.service";

export type ForecastPoint = { date: string; net: string; netMinor: bigint };

export function movingAverage(values: readonly bigint[], window = 3) {
  const sample = values.slice(Math.max(0, values.length - window));
  return sample.length ? sample.reduce((sum, value) => sum + value, 0n) / BigInt(sample.length) : 0n;
}

export function forecastCashPosition(input: { currentBalance: string | number | bigint; cashFlow: readonly ForecastPoint[]; days: number; sponsorInflows?: string | number | bigint; plannedExpenses?: string | number | bigint }) {
  const averageDailyFlow = movingAverage(input.cashFlow.map((point) => point.netMinor), 7);
  const sponsorInflows = input.sponsorInflows ? toMinorUnits(input.sponsorInflows) : 0n;
  const plannedExpenses = input.plannedExpenses ? toMinorUnits(input.plannedExpenses) : 0n;
  const currentBalance = toMinorUnits(input.currentBalance);
  const projected = currentBalance + averageDailyFlow * BigInt(input.days) + sponsorInflows - plannedExpenses;
  const volatility = input.cashFlow.length ? input.cashFlow.reduce((sum, point) => sum + (point.netMinor < 0n ? -point.netMinor : point.netMinor), 0n) / BigInt(input.cashFlow.length) : 0n;
  const interval = volatility * BigInt(Math.max(1, Math.round(Math.sqrt(input.days))));
  const runwayDays = averageDailyFlow < 0n && currentBalance > 0n ? Number(currentBalance / -averageDailyFlow) : null;
  return { currentBalance: minorToDecimal(currentBalance), projectedBalance: minorToDecimal(projected), lowerBound: minorToDecimal(projected - interval), upperBound: minorToDecimal(projected + interval), averageDailyFlow: minorToDecimal(averageDailyFlow), runwayDays, risk: projected < 0n ? "HIGH" : projected < currentBalance / 4n ? "MEDIUM" : "LOW", confidence: Math.max(45, Math.min(92, 88 - input.cashFlow.length * 2)) } as const;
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
