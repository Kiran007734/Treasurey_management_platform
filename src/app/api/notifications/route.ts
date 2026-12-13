import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { withAuditedTransaction } from "@/server/audit/audit.service";

const actionInput = z.object({
  id: z.string().uuid().optional(),
  action: z.enum(["READ", "UNREAD", "ARCHIVE", "UNARCHIVE", "MARK_ALL_READ", "ARCHIVE_ALL"]),
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "notifications:view" });
    const includeArchived = request.nextUrl.searchParams.get("archived") === "true";
    const category = request.nextUrl.searchParams.get("category");
    const notifications = await withDb((db) =>
      delegate(db, "notification").findMany({
        where: {
          organizationId: context.organizationId,
          userId: context.userId,
          deletedAt: null,
          ...(includeArchived ? {} : { archivedAt: null }),
          ...(category ? { type: category } : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: Math.min(
          2147483647,
          Math.max(0, Number.parseInt(request.nextUrl.searchParams.get("offset") ?? "0", 10) || 0),
        ),
        take: 101,
      }),
    );
    const unreadCount = await withDb((db) =>
      delegate(db, "notification").count!({
        where: {
          organizationId: context.organizationId,
          userId: context.userId,
          deletedAt: null,
          archivedAt: null,
          readAt: null,
          ...(category ? { type: category } : {}),
        },
      }),
    );
    if (!Array.isArray(notifications)) throw Error("Notifications unavailable");
    return ok({
      items: notifications.slice(0, 100),
      more: notifications.length > 100,
      unreadCount,
    });
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "notifications:view" });
    const parsed = actionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Notification action is invalid."), 422);
    const action = parsed.data.action;
    const where = {
      organizationId: context.organizationId,
      userId: context.userId,
      deletedAt: null,
    };
    if (action === "MARK_ALL_READ" || action === "ARCHIVE_ALL") {
      const { result } = await withAuditedTransaction(context, async (db) => {
        const change = await delegate(db, "notification").updateMany!({
          where: {
            ...where,
            archivedAt: null,
            ...(action === "MARK_ALL_READ" ? { readAt: null } : {}),
          },
          data: action === "MARK_ALL_READ" ? { readAt: new Date() } : { archivedAt: new Date() },
        });
        return {
          result: change,
          input: {
            resourceType: "SYSTEM",
            resourceId: context.userId,
            action: "NOTIFICATION_" + action,
            metadata: { count: change.count },
          },
        };
      });
      return ok({ updated: true, count: result.count });
    }
    if (!parsed.data.id) return fail(new Error("Notification id is required."), 422);
    const id = parsed.data.id;
    const update =
      action === "READ"
        ? { readAt: new Date() }
        : action === "UNREAD"
          ? { readAt: null }
          : action === "ARCHIVE"
            ? { archivedAt: new Date() }
            : { archivedAt: null };
    const { result } = await withAuditedTransaction(context, async (db) => {
      const notifications = delegate(db, "notification");
      const result = await notifications.update({ where: { id, ...where }, data: update });
      return {
        result,
        input: { resourceType: "SYSTEM", resourceId: id, action: "NOTIFICATION_" + action },
      };
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "notifications:view" });
    const parsed = z.object({ id: z.string().uuid() }).safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Notification id is invalid."), 422);
    const id = parsed.data.id;
    await withAuditedTransaction(context, async (db) => {
      const result = await delegate(db, "notification").update({
        where: {
          id,
          organizationId: context.organizationId,
          userId: context.userId,
          deletedAt: null,
        },
        data: { deletedAt: new Date() },
      });
      return {
        result,
        input: { resourceType: "SYSTEM", resourceId: id, action: "NOTIFICATION_DELETE" },
      };
    });
    return ok({ deleted: true });
  } catch (error) {
    return fail(error, 400);
  }
}
