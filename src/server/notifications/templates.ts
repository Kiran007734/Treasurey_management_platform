import type { NotificationCategory, NotificationPriority } from "./types";

export const notificationTemplates = {
  APPROVAL_REQUESTED: { category: "APPROVAL", priority: "HIGH", title: "Approval needed for {subject}", message: "{requester} submitted {subject} for your review." },
  APPROVAL_COMPLETED: { category: "APPROVAL", priority: "LOW", title: "Approval completed", message: "{subject} was approved by {actor}." },
  APPROVAL_REJECTED: { category: "APPROVAL", priority: "HIGH", title: "Approval rejected", message: "{subject} was rejected. Review the decision note before resubmitting." },
  BUDGET_THRESHOLD: { category: "BUDGET", priority: "MEDIUM", title: "{budget} is nearing its limit", message: "{budget} is at {utilization}% utilization." },
  BUDGET_EXCEEDED: { category: "BUDGET", priority: "CRITICAL", title: "{budget} exceeded", message: "{budget} has crossed its approved allocation." },
  REIMBURSEMENT_NEW: { category: "REIMBURSEMENT", priority: "MEDIUM", title: "New reimbursement request", message: "{requester} submitted a reimbursement for {amount}." },
  REIMBURSEMENT_PAID: { category: "REIMBURSEMENT", priority: "LOW", title: "Reimbursement paid", message: "The reimbursement for {requester} has been paid." },
  SPONSOR_PAYMENT_DUE: { category: "SPONSORSHIP", priority: "MEDIUM", title: "Sponsor payment due", message: "{sponsor} has an installment due on {dueDate}." },
  SECURITY_ALERT: { category: "SECURITY", priority: "CRITICAL", title: "Security alert", message: "{summary}" },
  NEW_DEVICE: { category: "SECURITY", priority: "HIGH", title: "New device signed in", message: "{device} signed in from {location}." },
  REPORT_READY: { category: "REPORT", priority: "LOW", title: "Your report is ready", message: "{reportName} has finished generating." },
  DOCUMENT_SCANNED: { category: "DOCUMENT", priority: "LOW", title: "Document scan completed", message: "{fileName} is ready for review." },
  MEMBER_INVITED: { category: "MEMBER", priority: "LOW", title: "Member invitation sent", message: "{email} has been invited to the workspace." },
  APPROVAL_REMINDER: { category: "APPROVAL", priority: "MEDIUM", title: "Approval waiting for {subject}", message: "{subject} has been waiting for {age}." },
  REIMBURSEMENT_APPROVED: { category: "REIMBURSEMENT", priority: "LOW", title: "Reimbursement approved", message: "The reimbursement for {requester} was approved." },
  SPONSOR_PAYMENT_RECEIVED: { category: "SPONSORSHIP", priority: "LOW", title: "Sponsor payment received", message: "{sponsor} payment has been recorded." },
  EVENT_CREATED: { category: "EVENT", priority: "LOW", title: "Event created", message: "{event} is ready for financial planning." },
  REPORT_GENERATED: { category: "REPORT", priority: "LOW", title: "Report generated", message: "{reportName} is ready to review." },
  EXPORT_COMPLETED: { category: "REPORT", priority: "LOW", title: "Export completed", message: "Your {format} export is ready." },
  SECURITY_LOGIN: { category: "SECURITY", priority: "HIGH", title: "New login detected", message: "A new login was recorded for your FLOW account." },
  MFA_ENABLED: { category: "SECURITY", priority: "LOW", title: "MFA enabled", message: "Multi-factor authentication is now protecting your account." },
  MFA_DISABLED: { category: "SECURITY", priority: "CRITICAL", title: "MFA disabled", message: "Multi-factor authentication was disabled. Review this change immediately." },
  SESSION_REVOKED: { category: "SECURITY", priority: "HIGH", title: "Session revoked", message: "A FLOW session was revoked by a security action." },
  SYSTEM_MAINTENANCE: { category: "SYSTEM", priority: "MEDIUM", title: "Scheduled maintenance", message: "FLOW maintenance is planned for {window}." },
  DOCUMENT_UPLOAD: { category: "DOCUMENT", priority: "LOW", title: "Document upload received", message: "{fileName} is being validated and scanned." },
} as const;

export type NotificationTemplateKey = keyof typeof notificationTemplates;

export function renderNotificationTemplate(key: NotificationTemplateKey, variables: Record<string, string | number>) {
  const template = notificationTemplates[key];
  const replace = (value: string) => value.replace(/{([a-zA-Z]+)}/g, (_match, name: string) => String(variables[name] ?? ""));
  return { category: template.category as NotificationCategory, priority: template.priority as NotificationPriority, title: replace(template.title), message: replace(template.message) };
}
