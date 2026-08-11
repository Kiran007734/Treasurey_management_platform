import { AppError } from "@/server/errors/AppError";
import { assertPositiveMoney, toMinorUnits, type MoneyInput } from "@/server/treasury/money";

export function validateBudgetSpend(input: { allocated: MoneyInput; spent: MoneyInput; amount: MoneyInput; alertThreshold?: number; blockOverspend?: boolean; override?: boolean }) {
  const allocated = assertPositiveMoney(input.allocated);
  const spent = toMinorUnits(input.spent);
  const amount = assertPositiveMoney(input.amount);
  const projected = spent + amount;
  const utilization = Number((projected * 10_000n) / allocated) / 100;
  if (input.blockOverspend && projected > allocated && !input.override) throw new AppError("BUSINESS_RULE", "This expense would exceed the approved budget.");
  return { projectedSpent: projected, remaining: allocated - projected, utilization, warning: utilization >= (input.alertThreshold ?? 80), urgent: utilization >= 95 };
}
