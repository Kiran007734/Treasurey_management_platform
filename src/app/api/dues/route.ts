import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { ok, fail } from "@/server/api/response";
import { hasPermission } from "@/server/permissions/rbac";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import { books, lockBooks } from "@/server/accounting/posting";
import { getDb } from "@/server/db/client";
import { balances } from "@/server/club/dues";
import { invalid } from "@/server/accounting/rules";
import { assertPositiveMoney } from "@/server/treasury/money";
import { AppError } from "@/server/errors/AppError";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireApiContext(request, {
      anyPermissions: ["transactions:view", "transactions:view:own"],
    });
    const { organizationId, role } = ctx;
    const own = role === "MEMBER";
    if ((own && !ctx.membershipId) || role === "SECRETARY")
      throw new AppError("FORBIDDEN", "Contribution access unavailable.");
    const manage = hasPermission(ctx, "transactions:create");
    const data = await getDb().$transaction(async (client) => {
      const db = books(client);
      const rows = await balances(db, organizationId, own ? { memberId: ctx.membershipId } : {});
      const members = await db.membership.findMany({
        where: {
          organizationId,
          ...(own ? { id: ctx.membershipId } : {}),
          OR: [{ status: "ACTIVE", deletedAt: null }, { id: { in: rows.map((r) => r.memberId) } }],
        },
        select: { id: true, status: true, user: { select: { name: true } } },
      });
      const events = await db.event.findMany({
        where: {
          organizationId,
          deletedAt: null,
          ...(own ? { id: { in: rows.flatMap((r) => (r.eventId ? [r.eventId] : [])) } } : {}),
        },
        select: { id: true, name: true },
      });
      const accounts = manage
        ? await db.treasuryAccount.findMany({
            where: { organizationId, isActive: true },
            select: { id: true, name: true },
          })
        : [];
      return {
        rows,
        members,
        events,
        accounts,
        manage,
        own,
        reverse: hasPermission(ctx, "transactions:reverse"),
      };
    });
    return ok(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return fail(e);
  }
}
const schema = z
  .object({
    memberId: z.string().uuid(),
    eventId: z.string().uuid().optional(),
    expected: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
    title: z.string().trim().min(2).max(100),
    dueDate: z.string().date(),
  })
  .strict();
export async function POST(request: NextRequest) {
  try {
    const ctx = await requireApiContext(request, { permission: "transactions:create" });
    const { organizationId } = ctx;
    const data = schema.parse(await request.json());
    assertPositiveMoney(data.expected);
    const { result } = await withAuditedTransaction(ctx, async (client) => {
      const db = books(client);
      await lockBooks(db, organizationId);
      if (
        !(await db.membership.findFirst({
          where: { organizationId, id: data.memberId, status: "ACTIVE", deletedAt: null },
        }))
      )
        invalid("Select an active club member.");
      if (
        data.eventId &&
        !(await db.event.findFirst({
          where: { organizationId, id: data.eventId, deletedAt: null },
        }))
      )
        invalid("Select a club event.");
      const due = await db.clubDue.create({
        data: { ...data, dueDate: new Date(data.dueDate), organizationId, createdBy: ctx.userId },
      });
      return {
        result: due,
        input: {
          action: "DUES_REQUESTED",
          resourceType: "MEMBER",
          resourceId: data.memberId,
          metadata: { dueId: due.id, ...data },
        },
      };
    });
    return ok(result, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
