import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createSponsorship } from "@/server/governance/sponsorship.service";
import { toMinorUnits } from "@/server/treasury/money";
import { writeAuditLog } from "@/server/audit/audit.service";
import { AppError } from "@/server/errors/AppError";

const sponsorshipInput = z.object({
  sponsorId: z.string().uuid(),
  eventId: z.string().uuid().optional(),
  committedAmount: z.union([z.string(), z.number()]),
  expectedDate: z.coerce.date().optional(),
});

function decimalFromMoney(value: string | number) {
  const minor = toMinorUnits(value);
  return `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
}

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const sponsorships = await withDb((db) => delegate(db, "sponsorship").findMany({
      where: { organizationId: context.organizationId },
      orderBy: { createdAt: "desc" },
      include: { sponsor: true, event: { select: { id: true, name: true } }, installments: true },
    }));
    return ok(sponsorships);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "sponsorships:manage" });
    const parsed = sponsorshipInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Sponsorship details are invalid."), 422);
    const plan = createSponsorship(context, parsed.data);
    const sponsorship = await withDbTransaction(async (db) => {
      const sponsor = await delegate(db, "sponsor").findFirst({ where: { id: plan.sponsorId, organizationId: context.organizationId, deletedAt: null }, select: { id: true } });
      if (!sponsor) throw new AppError("NOT_FOUND", "The selected sponsor is not in this workspace.");
      if (plan.eventId) {
        const event = await delegate(db, "event").findFirst({ where: { id: plan.eventId, organizationId: context.organizationId, deletedAt: null }, select: { id: true } });
        if (!event) throw new AppError("NOT_FOUND", "The selected event is not in this workspace.");
      }
      return delegate(db, "sponsorship").create({ data: {
        organizationId: plan.organizationId,
        sponsorId: plan.sponsorId,
        eventId: plan.eventId,
        committedAmount: decimalFromMoney(parsed.data.committedAmount),
        receivedAmount: "0.00",
        pendingAmount: decimalFromMoney(parsed.data.committedAmount),
        status: plan.status,
        expectedDate: plan.expectedDate,
      } });
    });
    await writeAuditLog(context, { resourceType: "SPONSORSHIP", resourceId: (sponsorship as { id: string }).id, action: "SPONSORSHIP_CREATED", metadata: { committedAmount: String(parsed.data.committedAmount) } });
    return ok(sponsorship, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
