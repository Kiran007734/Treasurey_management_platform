import { AppError } from "@/server/errors/AppError";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { requireApprovalAuthority, type RoleName } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { assertPositiveMoney, toMinorUnits, type MoneyInput } from "@/server/treasury/money";

export type ApprovalDecision = "APPROVED" | "REJECTED" | "REQUEST_CHANGES";
export type ApprovalKind = "TRANSACTION" | "REIMBURSEMENT" | "BUDGET_EXCEPTION" | "SPONSORSHIP";
export type ApprovalPlan = { requiredApprovals: number; sequential: boolean; roles: RoleName[]; facultyRequired: boolean };
export type ApprovalRecord = { approverId: string; role: RoleName; decision: ApprovalDecision; actedAt: Date; comment?: string };

export function approvalPlanForAmount(amount: MoneyInput, requiresFaculty = false): ApprovalPlan {
  const minor = assertPositiveMoney(amount);
  if (minor <= 500_000n) return { requiredApprovals: 1, sequential: true, roles: ["TREASURER"], facultyRequired: false };
  if (minor <= 2_500_000n) return { requiredApprovals: 2, sequential: true, roles: ["TREASURER", "PRESIDENT"], facultyRequired: false };
  return { requiredApprovals: requiresFaculty ? 3 : 3, sequential: true, roles: ["TREASURER", "PRESIDENT", "FACULTY_COORDINATOR"], facultyRequired: true };
}

export function approvalAgePriority(submittedAt: Date, now = new Date()) {
  const hours = Math.max(0, now.getTime() - submittedAt.getTime()) / 3_600_000;
  return hours >= 48 ? "OVERDUE" : hours >= 24 ? "HIGH" : "NORMAL";
}

export function createApprovalPlan(input: { amount: MoneyInput; requiresFaculty?: boolean; kind?: ApprovalKind }) {
  const plan = approvalPlanForAmount(input.amount, input.requiresFaculty);
  return { ...plan, kind: input.kind ?? "TRANSACTION", amountMinor: toMinorUnits(input.amount), createdAt: new Date() };
}

export function authorizeApproval(context: TenantContext, input: { organizationId: string; plan: ApprovalPlan; approvals: ApprovalRecord[]; decision: ApprovalDecision; entityStatus: string; comment?: string }) {
  requireApprovalAuthority(context);
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Approval belongs to another workspace.");
  if (!["SUBMITTED", "UNDER_REVIEW", "APPROVED"].includes(input.entityStatus)) throw new AppError("BUSINESS_RULE", "This item is no longer awaiting approval.");
  if (input.approvals.some((approval) => approval.approverId === context.userId)) throw new AppError("BUSINESS_RULE", "You have already acted on this approval.");
  const nextRole = input.plan.roles[input.approvals.length];
  if (input.plan.sequential && nextRole && context.role !== nextRole && context.role !== "CLUB_ADMIN" && context.role !== "PLATFORM_ADMIN") throw new AppError("FORBIDDEN", `The next approval must be completed by a ${nextRole.replaceAll("_", " ").toLowerCase()}.`);
  if (input.decision === "REJECTED" && !input.comment?.trim()) throw new AppError("VALIDATION", "A rejection must include a reason.");
  const record: ApprovalRecord = { approverId: context.userId, role: context.role as RoleName, decision: input.decision, comment: input.comment, actedAt: new Date() };
  const approvals = [...input.approvals, record];
  const complete = input.decision === "APPROVED" && approvals.length >= input.plan.requiredApprovals;
  return { record, approvals, complete, nextStatus: input.decision === "REJECTED" ? "REJECTED" : input.decision === "REQUEST_CHANGES" ? "DRAFT" : complete ? "APPROVED" : "UNDER_REVIEW" } as const;
}

export function preventDuplicateApproval(approvals: ApprovalRecord[], userId: string) {
  if (approvals.some((approval) => approval.approverId === userId)) throw new AppError("BUSINESS_RULE", "Duplicate approval is not allowed.");
}

export async function recordTransactionApproval(context: TenantContext, input: { transactionId: string; decision: ApprovalDecision; comment?: string }) {
  requireApprovalAuthority(context);
  return withDbTransaction(async (db) => {
    const transactions = delegate(db, "transaction");
    const approvalsDelegate = delegate(db, "transactionApproval");
    const transaction = await transactions.findFirst({
      where: { id: input.transactionId, organizationId: context.organizationId },
      include: { approvals: { orderBy: { approvalLevel: "asc" } } },
    }) as { id: string; amount: unknown; status: string; approvals?: Array<{ approverId: string; approvalLevel: number; action: ApprovalDecision; actedAt: Date; comment?: string | null }> } | null;
    if (!transaction) throw new AppError("NOT_FOUND", "Transaction not found in this workspace.");

    const plan = approvalPlanForAmount(String(transaction.amount));
    const previousApprovals = (transaction.approvals ?? []).map((approval) => ({
      approverId: approval.approverId,
      role: plan.roles[Math.max(0, approval.approvalLevel - 1)] ?? "TREASURER",
      decision: approval.action,
      actedAt: approval.actedAt,
      comment: approval.comment ?? undefined,
    }));
    const decision = authorizeApproval(context, {
      organizationId: context.organizationId,
      plan,
      approvals: previousApprovals,
      decision: input.decision,
      entityStatus: transaction.status,
      comment: input.comment,
    });
    await approvalsDelegate.create({ data: {
      transactionId: transaction.id,
      organizationId: context.organizationId,
      approverId: context.userId,
      approvalLevel: decision.approvals.length,
      action: input.decision,
      comment: input.comment?.trim() || undefined,
    } });
    const nextData: Record<string, unknown> = { status: decision.nextStatus, version: { increment: 1 } };
    if (decision.complete) {
      nextData.approvedBy = context.userId;
      nextData.approvedAt = new Date();
    }
    const updated = await transactions.update({ where: { id: transaction.id }, data: nextData });
    return { transaction: updated, approval: decision.record, complete: decision.complete };
  });
}
