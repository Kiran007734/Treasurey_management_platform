import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { validateTransactionInput } from "@/server/treasury/financial-validation";
import { assertTransition, type TransactionAction, type TransactionStatus } from "@/server/treasury/transaction-state";

export function createTransactionDraft(context: TenantContext, rawInput: unknown) {
  requirePermission(context, "transactions:create");
  const input = validateTransactionInput(rawInput);
  return { ...input, organizationId: context.organizationId, createdBy: context.userId, status: "DRAFT" as const, auditAction: "TRANSACTION_CREATED" as const };
}

export function transitionTransaction(context: TenantContext, input: { organizationId: string; id: string; status: TransactionStatus; action: TransactionAction }) {
  requirePermission(context, input.action === "SUBMIT" ? "transactions:create" : input.action === "REVERSE" ? "transactions:reverse" : "transactions:approve");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "This transaction belongs to another workspace.");
  const nextStatus = assertTransition(input.status, input.action);
  return { id: input.id, status: nextStatus, actedBy: context.userId, actedAt: new Date() };
}
