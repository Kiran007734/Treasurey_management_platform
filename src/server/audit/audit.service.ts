import { delegate } from "@/server/db/delegate";
import { withDbTransaction, type PrismaClientLike } from "@/server/db/client";
import { assertTenantResource, type TenantContext } from "@/server/tenant/context";
import { createActivityEvent } from "@/server/governance/activity-feed.service";
import { auditEntryHash } from "@/server/security/audit-integrity.service";
import { queueWebhookDeliveries, webhookEventForAudit } from "@/server/webhooks/webhook.service";
import { logger } from "@/server/logger/logger";

export type AuditInput = { resourceType: string; resourceId: string; action: string; metadata?: Record<string, unknown>; ipAddress?: string; userAgent?: string };

export async function writeAuditLog(context: TenantContext, input: AuditInput) {
  return (await withAuditedTransaction(context, async () => ({ input, result: undefined }))).audit;
}

export async function withAuditedTransaction<T>(
  context: TenantContext,
  operation: (db: PrismaClientLike) => Promise<{ input: AuditInput; result: T }>,
) {
  assertTenantResource(context, context.organizationId);
  if (process.env.NODE_ENV === "production" && !process.env.AUDIT_SIGNING_KEY) throw new Error("AUDIT_SIGNING_KEY is required for immutable audit writes.");
  const createdAt = new Date();
  const id = crypto.randomUUID();
  const { input, result, audit } = await withDbTransaction(async (db) => {
    const { input, result } = await operation(db);
    const tx = db as unknown as import("@prisma/client").Prisma.TransactionClient;
    await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${context.organizationId}::uuid FOR NO KEY UPDATE`;
    const logs = delegate(db, "auditLog");
    const previous = await logs.findFirst({ where: { organizationId: context.organizationId }, select: { integritySequence: true, integrityHash: true }, orderBy: { integritySequence: "desc" } }) as { integritySequence?: number; integrityHash?: string } | null;
    const integritySequence = (previous?.integritySequence ?? 0) + 1;
    const previousHash = previous?.integrityHash ?? "";
    const integrityHash = auditEntryHash({ id, organizationId: context.organizationId, action: input.action, resourceId: input.resourceId, metadata: input.metadata, createdAt, previousHash }, previousHash);
    const audit = await logs.create({ data: { id, organizationId: context.organizationId, actorId: context.userId, ...input, createdAt, integritySequence, previousHash, integrityHash } });
    const activity = createActivityEvent(context, { action: input.action, resourceType: input.resourceType, resourceId: input.resourceId, metadata: input.metadata });
    await delegate(db, "activityEvent").create({ data: activity });
    return { input, result, audit };
  });
  const event = webhookEventForAudit(input);
  if (event) {
    try {
      await queueWebhookDeliveries({ organizationId: context.organizationId, event, payload: { organizationId: context.organizationId, resourceType: input.resourceType, resourceId: input.resourceId, action: input.action, occurredAt: createdAt.toISOString(), metadata: input.metadata ?? {} } });
    } catch (error) {
      logger.error("webhook.outbox_failed", { organizationId: context.organizationId, event, error: error instanceof Error ? error.message : "Webhook outbox failed." });
    }
  }
  return { audit, result };
}
