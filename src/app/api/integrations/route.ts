import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { encryptValue } from "@/server/security/encryption.service";
import { hasSensitiveIntegrationConfiguration, pendingIntegrationConnectionState, redactIntegrationConfig } from "@/server/integrations/integration.service";
import { writeAuditLog } from "@/server/audit/audit.service";
import { integrationEncryptionKey } from "@/server/security/runtime-secrets";

const integrationInput = z.object({
  provider: z.enum(["GOOGLE_DRIVE", "GOOGLE_SHEETS", "SLACK", "DISCORD", "MICROSOFT_TEAMS", "RESEND", "BANK_API", "ACCOUNTING_API", "PAYMENT_GATEWAY"]),
  credentials: z.record(z.string(), z.string()).default({}),
  configuration: z.record(z.string(), z.unknown()).default({}).superRefine((configuration, issue) => {
    if (hasSensitiveIntegrationConfiguration(configuration)) issue.addIssue({ code: "custom", message: "Place provider secrets in credentials, not configuration." });
  }),
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "settings:update" });
    const integrations = await withDb((db) => delegate(db, "integrationConnection").findMany({ where: { organizationId: context.organizationId }, select: { id: true, provider: true, status: true, configuration: true, lastSyncedAt: true, lastError: true, createdAt: true, updatedAt: true } }));
    return ok((integrations as Array<Record<string, unknown>>).map((integration) => ({ ...integration, configuration: redactIntegrationConfig((integration.configuration as Record<string, unknown>) ?? {}) })));
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "settings:update", stepUpAction: "integration:connect" });
    const parsed = integrationInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Integration details are invalid."), 422);
    const key = integrationEncryptionKey();
    const credentialsCiphertext = JSON.stringify(encryptValue(JSON.stringify(parsed.data.credentials), key));
    const connectionState = pendingIntegrationConnectionState(Object.keys(parsed.data.credentials).length > 0);
    const integration = await withDb(async (db) => {
      const integrations = delegate(db, "integrationConnection");
      const existing = await integrations.findFirst({ where: { organizationId: context.organizationId, provider: parsed.data.provider } });
      const data = { organizationId: context.organizationId, provider: parsed.data.provider, credentialsCiphertext, configuration: parsed.data.configuration, ...connectionState };
      if (existing) return integrations.update({ where: { id: (existing as { id: string }).id }, data });
      return integrations.create({ data });
    });
    await writeAuditLog(context, { resourceType: "SECURITY", resourceId: (integration as { id: string }).id, action: "INTEGRATION_CONFIGURATION_SAVED", metadata: { provider: parsed.data.provider, validationPending: true } });
    return ok({ id: (integration as { id: string }).id, provider: parsed.data.provider, status: connectionState.status, lastError: connectionState.lastError, configuration: redactIntegrationConfig(parsed.data.configuration) });
  } catch (error) { return fail(error, 400); }
}
