export type EmailTemplateKey = "INVITATION" | "APPROVAL_REQUEST" | "APPROVAL_REMINDER" | "APPROVAL_COMPLETED" | "REIMBURSEMENT_APPROVED" | "REIMBURSEMENT_PAID" | "BUDGET_ALERT" | "SPONSOR_REMINDER" | "REPORT_READY" | "SECURITY_ALERT" | "ORGANIZATION_VERIFIED" | "EMAIL_VERIFICATION" | "PASSWORD_RESET" | "MFA_ENROLLMENT" | "NEW_DEVICE_LOGIN" | "MONTHLY_SUMMARY" | "SEMESTER_SUMMARY" | "ANNUAL_SUMMARY";
export type EmailStatus = "QUEUED" | "PROCESSING" | "SENT" | "DELIVERED" | "FAILED" | "RETRYING" | "DEAD";

export function emailRetryDelay(attempt: number, baseMs = 30_000, maxMs = 3_600_000) {
  return Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt - 1)));
}

export function emailTemplate(key: EmailTemplateKey, input: { organizationName: string; recipientName?: string; title: string; body: string; actionUrl?: string }, baseUrl?: string) {
  const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  const greeting = input.recipientName ? "Hi " + escapeHtml(input.recipientName) + "," : "Hello,";
  const target = input.actionUrl ? URL.parse(input.actionUrl, baseUrl) : null;
  const safeActionUrl = target && ["https:", "http:"].includes(target.protocol) && (!baseUrl || target.origin === new URL(baseUrl).origin) ? target.href : undefined;
  const action = safeActionUrl ? '<p><a href="' + escapeHtml(safeActionUrl) + '">' + escapeHtml(input.title) + "</a></p>" : "";
  const html = '<!doctype html><html><body style="font-family:Arial,sans-serif;color:#101a38"><p>' + greeting + "</p><h1>" + escapeHtml(input.title) + "</h1><p>" + escapeHtml(input.body) + "</p>" + action + '<p style="color:#7a849d;font-size:12px">FLOW - Secure financial operations for student organizations.</p></body></html>';
  return { subject: input.title + " - " + input.organizationName, html, template: key };
}

export async function sendWithResend(input: { to: string; subject: string; html: string; from?: string; queueId: string }, apiKey = process.env.RESEND_API_KEY, transport = fetch) {
  if (!apiKey || !input.from?.trim()) throw new Error("Resend requires a configured key and sender.");
  const response = await transport("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: { authorization: "Bearer " + apiKey, "content-type": "application/json", "idempotency-key": "flow-email/" + input.queueId },
    body: JSON.stringify({ from: input.from, to: [input.to], subject: input.subject, html: input.html }),
  });
  if (!response.ok) throw new Error("Resend rejected the email with status " + response.status + ".");
  const result: { id?: unknown } = await response.json();
  if (typeof result.id !== "string" || !result.id.trim()) throw new Error("Resend returned no message ID.");
  return { providerId: result.id };
}
