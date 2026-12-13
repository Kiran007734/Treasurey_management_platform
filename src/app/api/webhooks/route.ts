import { allowedWebhook } from "@/server/webhooks/destination";
import { randomBytes } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { hashSecret, encryptValue } from "@/server/security/encryption.service";
import { webhookEvents } from "@/server/webhooks/webhook.service";
import { writeAuditLog } from "@/server/audit/audit.service";
import { integrationEncryptionKey } from "@/server/security/runtime-secrets";

const endpointInput = z.object({ url: z.string().url().max(500), events: z.array(z.enum(webhookEvents)).min(1).max(20) });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage" });
    const endpoints = await withDb((db) => delegate(db, "webhookEndpoint").findMany({ where: { organizationId: context.organizationId }, select: { id: true, url: true, events: true, active: true, createdAt: true, updatedAt: true } }));
    return ok(endpoints);
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage", stepUpAction: "webhook:create" });
    const parsed = endpointInput.safeParse(await request.json());
    if (!parsed.success || !allowedWebhook(parsed.data.url)) return fail(new Error("Webhook endpoint details are invalid."), 422);
    const secret = randomBytes(32).toString("base64url");
    const encryptionKey = integrationEncryptionKey();
    const endpoint = await withDb((db) => delegate(db, "webhookEndpoint").create({ data: { organizationId: context.organizationId, url: parsed.data.url, events: parsed.data.events, active: true, secretHash: hashSecret(secret), secretCiphertext: JSON.stringify(encryptValue(secret, encryptionKey)) }, select: {id:true,url:true,events:true,active:true} }));
    await writeAuditLog(context, { resourceType: "SECURITY", resourceId: (endpoint as { id: string }).id, action: "WEBHOOK_ENDPOINT_CREATED", metadata: { host: new URL(parsed.data.url).hostname, events: parsed.data.events } });
    return ok({ endpoint, secret }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) { return fail(error, 400); }
}
