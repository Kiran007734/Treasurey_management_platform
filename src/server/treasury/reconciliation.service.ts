import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { assertTransition, type TransactionStatus } from "@/server/treasury/transaction-state";

export function reconcileTransaction(context: TenantContext, input: { organizationId: string; status: TransactionStatus; bankReference: string; statementReference?: string; notes?: string }) {
  requirePermission(context, "transactions:reconcile");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "This transaction belongs to another workspace.");
  if (!input.bankReference.trim()) throw new AppError("VALIDATION", "A bank reference is required for reconciliation.");
  assertTransition(input.status, "RECONCILE");
  return { status: "RECONCILED" as const, reconciledBy: context.userId, reconciledAt: new Date(), bankReference: input.bankReference, statementReference: input.statementReference, reconciliationNotes: input.notes };
}
