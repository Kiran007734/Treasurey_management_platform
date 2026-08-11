export type EmailTemplateKey = "INVITATION" | "APPROVAL_REQUEST" | "APPROVAL_REMINDER" | "APPROVAL_COMPLETED" | "REIMBURSEMENT_APPROVED" | "REIMBURSEMENT_PAID" | "BUDGET_ALERT" | "SPONSOR_REMINDER" | "REPORT_READY" | "SECURITY_ALERT" | "ORGANIZATION_VERIFIED" | "PASSWORD_RESET" | "MFA_ENROLLMENT" | "NEW_DEVICE_LOGIN" | "MONTHLY_SUMMARY" | "SEMESTER_SUMMARY" | "ANNUAL_SUMMARY";
export type EmailStatus = "QUEUED" | "PROCESSING" | "SENT" | "DELIVERED" | "FAILED" | "RETRYING" | "DEAD";

export function emailRetryDelay(attempt: number, baseMs = 30_000, maxMs = 3_600_000) {
  return Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt - 1)));
}

export function emailTemplate(key: EmailTemplateKey, input: { organizationName: string; recipientName?: string; title: string; body: string; actionUrl?: string }) {
  const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  const greeting = input.recipientName ? "Hi " + escapeHtml(input.recipientName) + "," : "Hello,";
  const safeActionUrl = input.actionUrl && /^https?:\/\//i.test(input.actionUrl) ? input.actionUrl : undefined;
  const action = safeActionUrl ? '<p><a href="' + escapeHtml(safeActionUrl) + '">' + escapeHtml(input.title) + "</a></p>" : "";
  const html = '<!doctype html><html><body style="font-family:Arial,sans-serif;color:#101a38"><p>' + greeting + "</p><h1>" + escapeHtml(input.title) + "</h1><p>" + escapeHtml(input.body) + "</p>" + action + '<p style="color:#7a849d;font-size:12px">FLOW - Secure financial operations for student organizations.</p></body></html>';
  return { subject: input.title + " - " + input.organizationName, html, template: key };
}

export async function sendWithResend(input: { to: string; subject: string; html: string; from?: string }, apiKey = process.env.RESEND_API_KEY) {
  if (!apiKey) return { delivered: false, provider: "resend", reason: "RESEND_API_KEY is not configured." };
  const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + apiKey, "content-type": "application/json" }, body: JSON.stringify({ from: input.from ?? "FLOW <notifications@flow.example>", to: [input.to], subject: input.subject, html: input.html }) });
  if (!response.ok) throw new Error("Resend rejected the email with status " + response.status + ".");
  return { delivered: true, provider: "resend", providerId: (await response.json() as { id?: string }).id };
}
