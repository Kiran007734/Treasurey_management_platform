import { AppError } from "@/server/errors/AppError";

export type TransactionStatus = "DRAFT" | "SUBMITTED" | "UNDER_REVIEW" | "APPROVED" | "PAID" | "RECONCILED" | "REJECTED" | "CANCELLED" | "REVERSED";
export type TransactionAction = "EDIT" | "SUBMIT" | "WITHDRAW" | "MOVE_TO_REVIEW" | "APPROVE" | "REJECT" | "REQUEST_CHANGES" | "MARK_PAID" | "RECONCILE" | "REVERSE" | "CANCEL";

const transitions: Record<TransactionStatus, Partial<Record<TransactionAction, TransactionStatus>>> = {
  DRAFT: { EDIT: "DRAFT", SUBMIT: "SUBMITTED", CANCEL: "CANCELLED" },
  SUBMITTED: { WITHDRAW: "DRAFT", MOVE_TO_REVIEW: "UNDER_REVIEW", CANCEL: "CANCELLED" },
  UNDER_REVIEW: { APPROVE: "APPROVED", REJECT: "REJECTED", REQUEST_CHANGES: "DRAFT" },
  APPROVED: { MARK_PAID: "PAID", REVERSE: "REVERSED" },
  PAID: { RECONCILE: "RECONCILED", REVERSE: "REVERSED" },
  RECONCILED: { REVERSE: "REVERSED" },
  REJECTED: { EDIT: "DRAFT" },
  CANCELLED: {},
  REVERSED: {},
};

export function canTransition(status: TransactionStatus, action: TransactionAction) {
  return Boolean(transitions[status]?.[action]);
}

export function assertTransition(status: TransactionStatus, action: TransactionAction) {
  const next = transitions[status]?.[action];
  if (!next) throw new AppError("BUSINESS_RULE", `Cannot ${action.toLowerCase()} a ${status.toLowerCase()} transaction.`);
  return next;
}

export function allowedActions(status: TransactionStatus) {
  return Object.keys(transitions[status] ?? {}) as TransactionAction[];
}

export function isPosted(status: TransactionStatus) {
  return ["APPROVED", "PAID", "RECONCILED", "REVERSED"].includes(status);
}

export function isImmutable(status: TransactionStatus) {
  return isPosted(status) || ["SUBMITTED", "UNDER_REVIEW"].includes(status);
}
