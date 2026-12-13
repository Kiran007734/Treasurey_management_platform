import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { withAuditedTransaction } from "@/server/audit/audit.service";

const input = z.object({
  category: z.enum([
    "APPROVAL",
    "REIMBURSEMENT",
    "BUDGET",
    "SPONSORSHIP",
    "EVENT",
    "SECURITY",
    "SYSTEM",
    "REPORT",
    "INVITATION",
    "MEMBER",
    "DOCUMENT",
  ]),
  channel: z.enum(["IN_APP", "EMAIL", "PUSH"]),
  enabled: z.boolean().default(true),
  frequency: z.enum(["IMMEDIATE", "HOURLY", "DAILY", "WEEKLY"]).default("IMMEDIATE"),
  digestHour: z.number().int().min(0).max(23).nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "notifications:view" });
    const preferences = await withDb((db) =>
      delegate(db, "notificationPreference").findMany({
        where: { organizationId: context.organizationId, userId: context.userId },
        orderBy: [{ category: "asc" }, { channel: "asc" }],
      }),
    );
    return ok(preferences);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "notifications:view" });
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Notification preference is invalid."), 422);
    const data = { ...parsed.data, userId: context.userId, organizationId: context.organizationId };
    const { result } = await withAuditedTransaction(context, async (db) => {
      const { userId, organizationId, category, channel } = data;
      const result = (await delegate(db, "notificationPreference").upsert!({
        where: {
          userId_organizationId_category_channel: { userId, organizationId, category, channel },
        },
        create: data,
        update: parsed.data,
      })) as { id: string };
      return {
        result,
        input: {
          resourceType: "SYSTEM",
          resourceId: result.id,
          action: "NOTIFICATION_PREFERENCE_UPDATED",
          metadata: { category, channel },
        },
      };
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}
