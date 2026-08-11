import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const actionInput = z.object({ id: z.string().uuid().optional(), action: z.enum(["READ", "UNREAD", "ARCHIVE", "UNARCHIVE", "MARK_ALL_READ", "ARCHIVE_ALL"]) });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const includeArchived = request.nextUrl.searchParams.get("archived") === "true";
    const category = request.nextUrl.searchParams.get("category");
    const notifications = await withDb((db) => delegate(db, "notification").findMany({ where: { organizationId: context.organizationId, userId: context.userId, deletedAt: null, ...(includeArchived ? {} : { archivedAt: null }), ...(category ? { type: category } : {}) }, orderBy: { createdAt: "desc" }, take: 100 }));
    const items = notifications as Array<{ readAt?: Date | null; archivedAt?: Date | null; [key: string]: unknown }>;
    return ok({ items, unreadCount: items.filter((item) => !item.readAt && !item.archivedAt).length });
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const parsed = actionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Notification action is invalid."), 422);
    const action = parsed.data.action;
    const where = { organizationId: context.organizationId, userId: context.userId, deletedAt: null };
    if (action === "MARK_ALL_READ" || action === "ARCHIVE_ALL") {
      if (!delegate(await withDb((db) => Promise.resolve(db)), "notification").updateMany) throw new Error("Notification bulk actions are unavailable.");
      await withDb((db) => delegate(db, "notification").updateMany!({ where, data: action === "MARK_ALL_READ" ? { readAt: new Date() } : { archivedAt: new Date() } }));
      return ok({ updated: true });
    }
    if (!parsed.data.id) return fail(new Error("Notification id is required."), 422);
    const update = action === "READ" ? { readAt: new Date() } : action === "UNREAD" ? { readAt: null } : action === "ARCHIVE" ? { archivedAt: new Date() } : { archivedAt: null };
    const notification = await withDb(async (db) => {
      const notifications = delegate(db, "notification");
      const existing = await notifications.findFirst({ where: { ...where, id: parsed.data.id } });
      if (!existing) throw new Error("Notification not found.");
      return notifications.update({ where: { id: parsed.data.id }, data: update });
    });
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: parsed.data.id, action: "NOTIFICATION_" + action });
    return ok(notification);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const parsed = z.object({ id: z.string().uuid() }).safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Notification id is invalid."), 422);
    await withDb(async (db) => {
      const notifications = delegate(db, "notification");
      const existing = await notifications.findFirst({ where: { organizationId: context.organizationId, userId: context.userId, id: parsed.data.id, deletedAt: null } });
      if (!existing) throw new Error("Notification not found.");
      return notifications.update({ where: { id: parsed.data.id }, data: { deletedAt: new Date() } });
    });
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: parsed.data.id, action: "NOTIFICATION_DELETE" });
    return ok({ deleted: true });
  } catch (error) {
    return fail(error, 400);
  }
}
