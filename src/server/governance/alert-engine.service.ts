import type { TenantContext } from "@/server/tenant/context";
import { assertTenantResource } from "@/server/tenant/context";

export type AlertSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type AlertKind = "LOW_BALANCE" | "RAPID_SPENDING" | "BUDGET_OVERRUN" | "UNUSUAL_TRANSACTION" | "PENDING_REIMBURSEMENT" | "OUTSTANDING_SPONSOR" | "OVERDUE_APPROVAL" | "POLICY_VIOLATION" | "MISSING_DOCUMENT" | "SECURITY_EVENT";

export function evaluateAlerts(input: { organizationId: string; balanceMinor: bigint; lowBalanceThresholdMinor: bigint; spendingVelocity?: number; budgetUtilization?: number; unusualAmount?: boolean; overdueApprovals?: number; outstandingSponsors?: number }) {
  const alerts: Array<{ kind: AlertKind; severity: AlertSeverity; message: string }> = [];
  if (input.balanceMinor <= input.lowBalanceThresholdMinor) alerts.push({ kind: "LOW_BALANCE", severity: "HIGH", message: "Available treasury balance is below the configured threshold." });
  if ((input.spendingVelocity ?? 0) >= 2) alerts.push({ kind: "RAPID_SPENDING", severity: "MEDIUM", message: "Spending is moving faster than the recent baseline." });
  if ((input.budgetUtilization ?? 0) >= 100) alerts.push({ kind: "BUDGET_OVERRUN", severity: "CRITICAL", message: "A budget category is over its approved allocation." });
  if (input.unusualAmount) alerts.push({ kind: "UNUSUAL_TRANSACTION", severity: "HIGH", message: "A transaction amount is unusual for this workspace." });
  if ((input.overdueApprovals ?? 0) > 0) alerts.push({ kind: "OVERDUE_APPROVAL", severity: "MEDIUM", message: "Approval requests need escalation." });
  if ((input.outstandingSponsors ?? 0) > 0) alerts.push({ kind: "OUTSTANDING_SPONSOR", severity: "LOW", message: "Sponsor installments are approaching or past due." });
  return alerts;
}

export function createAlert(context: TenantContext, input: { organizationId: string; kind: AlertKind; severity: AlertSeverity; message: string; resourceId?: string }) {
  assertTenantResource(context, input.organizationId);
  return { ...input, organizationId: context.organizationId, triggeredAt: new Date(), resolvedAt: null };
}
