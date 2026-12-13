import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { assertPositiveMoney, type MoneyInput } from "@/server/treasury/money";
import { approvalPlanForAmount, authorizeApproval, createApprovalPlan, type ApprovalDecision, type ApprovalRecord } from "@/server/governance/approval.service";

export const reimbursementStatuses = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "PAID", "RECONCILED"] as const;
export type ReimbursementStatus = (typeof reimbursementStatuses)[number];

export function createReimbursement(context: TenantContext, input: { organizationId?: string; memberId: string; amount: MoneyInput; category: string; description: string; expenseDate: Date; eventId?: string; receipts: number }) {
  requirePermission(context, "reimbursements:create");
  if (input.organizationId && input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Reimbursement belongs to another workspace.");
  if (context.role === "MEMBER" && context.membershipId !== input.memberId) throw new AppError("FORBIDDEN", "Members can only submit their own reimbursements.");
  const amount = assertPositiveMoney(input.amount);
  if (input.expenseDate > new Date()) throw new AppError("VALIDATION", "Expense date cannot be in the future.");
  if (!input.category.trim() || input.description.trim().length < 5) throw new AppError("VALIDATION", "Category and description are required.");
  return { organizationId: context.organizationId, memberId: input.memberId, amount, category: input.category.trim(), description: input.description.trim(), status: "SUBMITTED" as const, receipts: input.receipts, approvalPlan: createApprovalPlan({ amount, kind: "REIMBURSEMENT" }), submittedAt: new Date() };
}

export function markReimbursementPaid(context: TenantContext, input: { organizationId: string; status: ReimbursementStatus; transactionId: string }) {
  requirePermission(context, "reimbursements:approve");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Reimbursement belongs to another workspace.");
  if (input.status !== "APPROVED") throw new AppError("BUSINESS_RULE", "Only approved reimbursements can be paid.");
  return { status: "PAID" as const, paidAt: new Date(), transactionId: input.transactionId, paidBy: context.userId };
}

/** Apply the same sequential, amount-based approval policy to reimbursements. */
export function authorizeReimbursementDecision(context: TenantContext, input: {
  organizationId: string;
  memberId: string;
  amount: MoneyInput;
  status: ReimbursementStatus;
  approvals: ApprovalRecord[];
  decision: ApprovalDecision;
  comment?: string;
}) {
  requirePermission(context, "reimbursements:approve");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Reimbursement belongs to another workspace.");
  if (input.memberId === context.membershipId) throw new AppError("BUSINESS_RULE", "You cannot approve your own reimbursement.");
  if (!["SUBMITTED", "UNDER_REVIEW"].includes(input.status)) throw new AppError("BUSINESS_RULE", "This reimbursement is no longer awaiting approval.");
  const decision = authorizeApproval(context, {
    organizationId: input.organizationId,
    plan: approvalPlanForAmount(input.amount),
    approvals: input.approvals,
    decision: input.decision,
    entityStatus: input.status,
    comment: input.comment,
  });
  return { ...decision, nextStatus: decision.nextStatus === "DRAFT" ? "SUBMITTED" as const : decision.nextStatus };
}
