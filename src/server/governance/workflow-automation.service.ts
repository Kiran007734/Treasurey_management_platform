export type WorkflowAction = "APPROVAL_REMINDER" | "APPROVAL_ESCALATION" | "BUDGET_ALERT" | "SPONSOR_REMINDER" | "REIMBURSEMENT_REMINDER" | "MONTHLY_REPORT" | "SEMESTER_REPORT" | "HANDOVER_REMINDER";

export function dueWorkflowActions(now = new Date()) {
  return [{ action: "APPROVAL_REMINDER" as const, afterHours: 24 }, { action: "APPROVAL_ESCALATION" as const, afterHours: 48 }, { action: "BUDGET_ALERT" as const, afterHours: 0 }, { action: "SPONSOR_REMINDER" as const, afterHours: 72 }, { action: "REIMBURSEMENT_REMINDER" as const, afterHours: 72 }, { action: "MONTHLY_REPORT" as const, afterHours: 0 }, { action: "SEMESTER_REPORT" as const, afterHours: 0 }, { action: "HANDOVER_REMINDER" as const, afterHours: 168 }].map((workflow) => ({ ...workflow, evaluatedAt: now }));
}

export function isWorkflowDue(createdAt: Date, action: WorkflowAction, now = new Date()) {
  const hours = (now.getTime() - createdAt.getTime()) / 3_600_000;
  return hours >= (action === "APPROVAL_REMINDER" ? 24 : action === "APPROVAL_ESCALATION" ? 48 : action === "HANDOVER_REMINDER" ? 168 : 72);
}
