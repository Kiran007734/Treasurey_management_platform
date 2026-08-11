import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const eventInput = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2_000).optional(),
  location: z.string().trim().max(240).optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  status: z.enum(["PLANNING", "APPROVED", "ACTIVE", "COMPLETED", "CANCELLED"]).default("PLANNING"),
  budgetId: z.string().uuid().optional(),
}).superRefine((value, ctx) => {
  if (value.endDate <= value.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date must be after the start date." });
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const events = await withDb((db) => delegate(db, "event").findMany({
      where: { organizationId: context.organizationId, deletedAt: null, ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { location: { contains: search, mode: "insensitive" } }] } : {}) },
      orderBy: { startDate: "desc" },
      take: 200,
      include: { budget: { select: { id: true, name: true, totalAllocated: true } }, summary: true },
    }));
    return ok(events);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "events:manage" });
    const parsed = eventInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Event details are invalid."), 422);
    if (parsed.data.budgetId) {
      const budget = await withDb((db) => delegate(db, "budget").findFirst({ where: { id: parsed.data.budgetId, organizationId: context.organizationId, deletedAt: null }, select: { id: true } }));
      if (!budget) return fail(new Error("The selected budget is not in this workspace."), 404);
    }
    const event = await withDb((db) => delegate(db, "event").create({ data: { organizationId: context.organizationId, createdBy: context.userId, ...parsed.data } }));
    await writeAuditLog(context, { resourceType: "EVENT", resourceId: (event as { id: string }).id, action: "EVENT_CREATED", metadata: { name: parsed.data.name } });
    return ok(event, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
