import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { assertPositiveMoney, toMinorUnits } from "@/server/treasury/money";
import { writeAuditLog } from "@/server/audit/audit.service";

const installmentInput = z.object({ amount: z.union([z.string(), z.number()]), dueDate: z.coerce.date() });

function decimalFromMinorUnits(minor: bigint) {
  return `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const { id } = await params;
    const installments = await withDb(async (db) => {
      const sponsorship = await delegate(db, "sponsorship").findFirst({ where: { id, organizationId: context.organizationId }, select: { id: true } });
      if (!sponsorship) throw new AppError("NOT_FOUND", "Sponsorship was not found in this workspace.");
      return delegate(db, "sponsorshipInstallment").findMany({ where: { sponsorshipId: id, organizationId: context.organizationId }, orderBy: { dueDate: "asc" } });
    });
    return ok(installments);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parsed = installmentInput.safeParse(await request.json());
    if (!parsed.success) return fail(new AppError("VALIDATION", "Installment details are invalid."), 422);
    const context = await requireApiContext(request, { permission: "sponsorships:manage" });
    const result = await withDbTransaction(async (db) => {
      const sponsorship = await delegate(db, "sponsorship").findFirst({ where: { id, organizationId: context.organizationId }, include: { installments: true } }) as { id: string; committedAmount: unknown; status: string; installments: Array<{ amount: unknown; status: string }> } | null;
      if (!sponsorship) throw new AppError("NOT_FOUND", "Sponsorship was not found in this workspace.");
      if (sponsorship.status === "CLOSED") throw new AppError("BUSINESS_RULE", "Closed sponsorships cannot receive new installments.");
      const amount = assertPositiveMoney(parsed.data.amount);
      const scheduled = sponsorship.installments.reduce((sum, item) => sum + toMinorUnits(String(item.amount)), 0n);
      if (scheduled + amount > toMinorUnits(String(sponsorship.committedAmount))) throw new AppError("BUSINESS_RULE", "Installments cannot exceed the sponsorship commitment.");
      return delegate(db, "sponsorshipInstallment").create({ data: { organizationId: context.organizationId, sponsorshipId: sponsorship.id, amount: decimalFromMinorUnits(amount), dueDate: parsed.data.dueDate } });
    });
    await writeAuditLog(context, { resourceType: "SPONSORSHIP", resourceId: id, action: "SPONSORSHIP_INSTALLMENT_CREATED", metadata: { amount: String(parsed.data.amount), dueDate: parsed.data.dueDate.toISOString() } });
    return ok(result, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
