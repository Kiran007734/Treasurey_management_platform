import "server-only";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import type { EmailTemplateKey } from "./email.service";

export async function enqueueEmail(input: { organizationId?: string; userId?: string; email: string; template: EmailTemplateKey; payload: Record<string, unknown>; priority?: "LOW" | "NORMAL" | "HIGH" | "CRITICAL"; maxAttempts?: number }) {
  return withDbTransaction(async (db) => {
    const email = await delegate(db, "emailQueue").create({ data: { organizationId: input.organizationId, userId: input.userId, email: input.email, template: input.template, payload: input.payload, priority: input.priority ?? "NORMAL", maxAttempts: input.maxAttempts ?? 5, status: "QUEUED" } });
    await delegate(db, "job").create({ data: { organizationId: input.organizationId, type: "EMAIL", priority: input.priority ?? "NORMAL", maxAttempts: input.maxAttempts ?? 5, payload: { emailQueueId: (email as { id: string }).id }, status: "QUEUED" } });
    return email;
  });
}
