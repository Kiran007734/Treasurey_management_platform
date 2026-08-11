import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const input = z.object({
  category: z.enum(["APPROVAL", "REIMBURSEMENT", "BUDGET", "SPONSORSHIP", "EVENT", "SECURITY", "SYSTEM", "REPORT", "INVITATION", "MEMBER", "DOCUMENT"]),
  channel: z.enum(["IN_APP", "EMAIL", "PUSH"]),
  enabled: z.boolean().default(true),
  frequency: z.enum(["IMMEDIATE", "HOURLY", "DAILY", "WEEKLY"]).default("IMMEDIATE"),
  digestHour: z.number().int().min(0).max(23).nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const preferences = await withDb((db) => delegate(db, "notificationPreference").findMany({ where: { organizationId: context.organizationId, userId: context.userId }, orderBy: [{ category: "asc" }, { channel: "asc" }] }));
    return ok(preferences);
  } catch (error) { return fail(error, 400); }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Notification preference is invalid."), 422);
    const data = { ...parsed.data, userId: context.userId, organizationId: context.organizationId };
    const preference = await withDb(async (db) => {
      const preferences = delegate(db, "notificationPreference");
      const existing = await preferences.findFirst({ where: { userId: context.userId, organizationId: context.organizationId, category: parsed.data.category, channel: parsed.data.channel } });
      if (existing) return preferences.update({ where: { id: (existing as { id: string }).id }, data: parsed.data });
      return preferences.create({ data });
    });
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: (preference as { id: string }).id, action: "NOTIFICATION_PREFERENCE_UPDATED", metadata: { category: parsed.data.category, channel: parsed.data.channel } });
    return ok(preference);
  } catch (error) { return fail(error, 400); }
}
