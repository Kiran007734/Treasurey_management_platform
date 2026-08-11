import type { TenantContext } from "@/server/tenant/context";
import { assertTenantResource } from "@/server/tenant/context";

export type DashboardMetricsInput = { organizationId: string; balanceMinor: bigint; incomeMinor: bigint; expenseMinor: bigint; pendingApprovals: number; pendingReimbursements: number; unreconciledTransactions: number; outstandingSponsorMinor: bigint; budgetAllocatedMinor: bigint; budgetSpentMinor: bigint; highValueApprovals?: number; budgetExceptions?: number; policyViolations?: number };

export function buildExecutiveDashboard(context: TenantContext, input: DashboardMetricsInput) {
  assertTenantResource(context, input.organizationId);
  const utilization = input.budgetAllocatedMinor === 0n ? 0 : Number((input.budgetSpentMinor * 10_000n) / input.budgetAllocatedMinor) / 100;
  return { role: context.role, balanceMinor: input.balanceMinor, incomeMinor: input.incomeMinor, expenseMinor: input.expenseMinor, netMinor: input.incomeMinor - input.expenseMinor, pendingApprovals: input.pendingApprovals, pendingReimbursements: input.pendingReimbursements, unreconciledTransactions: input.unreconciledTransactions, outstandingSponsorMinor: input.outstandingSponsorMinor, budgetUtilization: utilization, governance: { highValueApprovals: input.highValueApprovals ?? 0, budgetExceptions: input.budgetExceptions ?? 0, policyViolations: input.policyViolations ?? 0 }, generatedAt: new Date() };
}
