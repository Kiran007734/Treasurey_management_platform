import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { toMinorUnits, type MoneyInput } from "@/server/treasury/money";

export type EventStatus = "PLANNING" | "APPROVED" | "ACTIVE" | "COMPLETED" | "CANCELLED";
export type EventAction = "APPROVE" | "ACTIVATE" | "COMPLETE" | "CANCEL";

const eventTransitions: Record<EventStatus, Partial<Record<EventAction, EventStatus>>> = {
  PLANNING: { APPROVE: "APPROVED", CANCEL: "CANCELLED" },
  APPROVED: { ACTIVATE: "ACTIVE", CANCEL: "CANCELLED" },
  ACTIVE: { COMPLETE: "COMPLETED", CANCEL: "CANCELLED" },
  COMPLETED: {},
  CANCELLED: {},
};

export function assertEventTransition(status: EventStatus, action: EventAction) {
  const next = eventTransitions[status]?.[action];
  if (!next) throw new AppError("BUSINESS_RULE", `Cannot ${action.toLowerCase()} a ${status.toLowerCase()} event.`);
  return next;
}

export function calculateEventSummary(input: { budget: MoneyInput; income: MoneyInput; expense: MoneyInput }) {
  const budget = toMinorUnits(input.budget); const income = toMinorUnits(input.income); const expense = toMinorUnits(input.expense);
  return { budget, income, expense, profitLoss: income - expense, variance: budget - expense };
}

export function updateEventFinance(context: TenantContext, input: { organizationId: string; budget: MoneyInput; income: MoneyInput; expense: MoneyInput; status: string }) {
  requirePermission(context, "events:manage");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Event belongs to another workspace.");
  if (input.status === "CANCELLED") throw new AppError("BUSINESS_RULE", "Cancelled events cannot receive financial updates.");
  return { organizationId: context.organizationId, ...calculateEventSummary(input), updatedAt: new Date() };
}
