import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createReimbursement } from "@/server/governance/reimbursement.service";

const reimbursementInput = z.object({
  memberId: z.string().uuid(),
  amount: z.union([z.string(), z.number()]),
  category: z.string().trim().min(1).max(80),
  description: z.string().trim().min(5).max(500),
  expenseDate: z.coerce.date(),
  eventId: z.string().uuid().optional(),
  receipts: z.number().int().min(0).max(20).default(0),
});

function decimalFromMinorUnits(minor: bigint) {
  const absolute = minor < 0n ? -minor : minor;
  const major = absolute / 100n;
  const cents = String(absolute % 100n).padStart(2, "0");
  return `${minor < 0n ? "-" : ""}${major}.${cents}`;
}

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const reimbursements = await withDb((db) => delegate(db, "reimbursement").findMany({
      where: { organizationId: context.organizationId },
      orderBy: { submittedAt: "desc" },
      include: { receipts: true, event: { select: { id: true, name: true } } },
    }));
    return ok(reimbursements);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reimbursements:create" });
    const parsed = reimbursementInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Reimbursement details are invalid."), 422);
    const plan = createReimbursement(context, parsed.data);
    const reimbursement = await withDb(async (db) => delegate(db, "reimbursement").create({ data: {
      organizationId: plan.organizationId,
      memberId: plan.memberId,
      amount: decimalFromMinorUnits(plan.amount),
      category: plan.category,
      description: plan.description,
      status: plan.status,
      expenseDate: parsed.data.expenseDate,
      eventId: parsed.data.eventId,
    } }));
    return ok({ reimbursement, approvalPlan: plan.approvalPlan }, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
