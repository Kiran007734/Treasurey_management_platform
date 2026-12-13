import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { validateBudgetSpend } from "@/server/treasury/budget.integration";
import { assertPositiveMoney, type MoneyInput } from "@/server/treasury/money";

export function createBudget(context: TenantContext, input: { name: string; scope: "ANNUAL" | "SEMESTER" | "EVENT" | "CUSTOM"; totalAllocated: MoneyInput; startDate: Date; endDate: Date; categories: Array<{ category: string; allocatedAmount: MoneyInput }> }) {
  requirePermission(context, "budgets:create");
  if (input.endDate <= input.startDate) throw new AppError("VALIDATION", "Budget end date must be after its start date.");
  if (!input.name.trim() || input.categories.length === 0) throw new AppError("VALIDATION", "A budget needs a name and at least one category.");
  assertPositiveMoney(input.totalAllocated);
  input.categories.forEach((category) => {
    if (!category.category.trim()) throw new AppError("VALIDATION", "Budget categories require a name.");
    assertPositiveMoney(category.allocatedAmount);
  });
  return { organizationId: context.organizationId, name: input.name.trim(), scope: input.scope, totalAllocated: input.totalAllocated, startDate: input.startDate, endDate: input.endDate, categories: input.categories, createdBy: context.userId, status: "ACTIVE" as const };
}

export function adjustBudget(context: TenantContext, input: { organizationId: string; oldAmount: MoneyInput; newAmount: MoneyInput; reason: string; approved: boolean }) {
  requirePermission(context, "budgets:update");
  requirePermission(context, "budgets:approve");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Budget belongs to another workspace.");
  if (!input.reason.trim()) throw new AppError("VALIDATION", "Budget adjustments require a reason.");
  if (!input.approved) throw new AppError("BUSINESS_RULE", "Budget adjustments require approval before posting.");
  const oldAmount = assertPositiveMoney(input.oldAmount);
  const newAmount = assertPositiveMoney(input.newAmount);
  return { ...input, oldAmount, newAmount, adjustedBy: context.userId, createdAt: new Date() };
}

export function budgetAlert(utilization: number, threshold = 80) {
  if (utilization >= 100) return { alertType: "OVER_BUDGET", severity: "CRITICAL" } as const;
  if (utilization >= 95) return { alertType: "APPROACHING_LIMIT", severity: "HIGH" } as const;
  if (utilization >= threshold) return { alertType: "APPROACHING_LIMIT", severity: "MEDIUM" } as const;
  return null;
}

export { validateBudgetSpend };
