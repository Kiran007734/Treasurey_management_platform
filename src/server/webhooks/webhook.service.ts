import { jobRetryDelay } from "../jobs/job.service";
import { createHmac, timingSafeEqual } from "node:crypto";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

export const webhookEvents = ["organization.verified", "member.invited", "member.role_changed", "transaction.created", "transaction.approved", "transaction.reversed", "budget.exceeded", "reimbursement.approved", "sponsor.payment_received", "report.generated", "security.login", "security.mfa_enabled"] as const;
export type WebhookEvent = (typeof webhookEvents)[number];

export function signWebhook(secret: string, event: WebhookEvent, timestamp: number, payload: unknown) {
  const body = JSON.stringify(payload);
  return createHmac("sha256", secret).update(String(timestamp) + "." + event + "." + body).digest("hex");
}

export function verifyWebhookSignature(input: { secret: string; event: WebhookEvent; timestamp: number; payload: unknown; signature: string; now?: number; toleranceMs?: number }) {
  const now = input.now ?? Date.now();
  if (Math.abs(now - input.timestamp) > (input.toleranceMs ?? 300_000)) throw new Error("Webhook timestamp is outside the replay window.");
  const expected = signWebhook(input.secret, input.event, input.timestamp, input.payload);
  if (expected.length !== input.signature.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(input.signature))) throw new Error("Webhook signature is invalid.");
  return true;
}

export function webhookRetryDelay(attempt: number, baseMs = 30_000, maxMs = 86_400_000) {
  return jobRetryDelay(attempt, baseMs, maxMs);
}

export function webhookEventForAudit(input: { resourceType: string; action: string }): WebhookEvent | undefined {
  const key = input.resourceType + ":" + input.action;
  const events: Record<string, WebhookEvent> = {
    "ORGANIZATION:ORGANIZATION_VERIFIED": "organization.verified",
    "MEMBER:MEMBER_INVITED": "member.invited",
    "MEMBER:MEMBER_ROLE_CHANGED": "member.role_changed",
    "TRANSACTION:TRANSACTION_CREATED": "transaction.created",
    "TRANSACTION:TRANSACTION_APPROVED": "transaction.approved",
    "TRANSACTION:TRANSACTION_REVERSED": "transaction.reversed",
    "BUDGET:BUDGET_EXCEEDED": "budget.exceeded",
    "REIMBURSEMENT:REIMBURSEMENT_APPROVED": "reimbursement.approved",
    "SPONSORSHIP:SPONSOR_PAYMENT_RECEIVED": "sponsor.payment_received",
    "REPORT:REPORT_GENERATED": "report.generated",
    "SECURITY:SECURITY_LOGIN": "security.login",
    "SECURITY:SECURITY_MFA_ENABLED": "security.mfa_enabled",
  };
  return events[key];
}

export async function queueWebhookDeliveries(input: { organizationId: string; event: WebhookEvent; payload: Record<string, unknown> }) {
  const endpoints = await withDb((db) => delegate(db, "webhookEndpoint").findMany({ where: { organizationId: input.organizationId, active: true, events: { has: input.event } }, select: { id: true } })) as Array<{ id: string }>;
  if (!endpoints.length) return [];
  return withDbTransaction(async (db) => Promise.all(endpoints.map(async (endpoint) => {
    const delivery = await delegate(db, "webhookDelivery").create({ data: { organizationId: input.organizationId, endpointId: endpoint.id, eventType: input.event, payload: input.payload, signature: "PENDING", status: "QUEUED" } }) as { id: string };
    await delegate(db, "job").create({ data: { organizationId: input.organizationId, type: "WEBHOOK", priority: "NORMAL", status: "QUEUED", payload: { deliveryId: delivery.id } } });
    return delivery;
  })));
}
