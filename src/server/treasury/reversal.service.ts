import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { assertReversalAllowed } from "@/server/ledger/ledger.service";
import { assertPositiveMoney, type MoneyInput } from "@/server/treasury/money";

export type ReversalInput = { organizationId: string; originalTransactionId: string; accountId: string; amount: MoneyInput; originalType: string; originalStatus: string; reason: string; alreadyReversed: boolean };

export function createReversalPlan(context: TenantContext, input: ReversalInput) {
  requirePermission(context, "transactions:reverse");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "This transaction belongs to another workspace.");
  if (input.alreadyReversed) throw new AppError("BUSINESS_RULE", "A transaction can only be reversed once.");
  if (!input.reason.trim()) throw new AppError("VALIDATION", "A reversal reason is required.");
  assertReversalAllowed(input.originalStatus, input.originalType);
  const amount = assertPositiveMoney(input.amount);
  return { transaction: { organizationId: context.organizationId, accountId: input.accountId, amount, type: "REVERSAL" as const, status: "APPROVED" as const, description: `Reversal: ${input.reason}` }, ledgerEntryType: "CREDIT" as const, originalTransactionId: input.originalTransactionId, reason: input.reason, createdBy: context.userId };
}
