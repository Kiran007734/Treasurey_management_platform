import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { calculateEventSummary, updateEventFinance } from "@/server/governance/event-finance.service";
import { toMinorUnits } from "@/server/treasury/money";

const financeInput = z.object({
  budget: z.union([z.string(), z.number()]),
  income: z.union([z.string(), z.number()]),
  expense: z.union([z.string(), z.number()]),
  status: z.string().default("ACTIVE"),
});

function decimalFromMinorUnits(minor: bigint) {
  return `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
}

function jsonSummary(summary: ReturnType<typeof calculateEventSummary>) {
  return Object.fromEntries(Object.entries(summary).map(([key, value]) => [key, typeof value === "bigint" ? decimalFromMinorUnits(value) : value]));
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(_request, { permission: "transactions:view" });
    const { id } = await params;
    const result = await withDbTransaction(async (db) => {
      const event = await delegate(db, "event").findFirst({
        where: { id, organizationId: context.organizationId },
        include: { budget: { select: { totalAllocated: true } }, transactions: { select: { amount: true, type: true, status: true } }, summary: true },
      }) as { id: string; budget?: { totalAllocated: unknown } | null; transactions: Array<{ amount: unknown; type: string; status: string }>; summary?: unknown } | null;
      if (!event) throw new Error("Event not found.");
      const posted = event.transactions.filter((transaction) => ["APPROVED", "PAID", "RECONCILED"].includes(transaction.status));
      const income = posted.filter((transaction) => transaction.type === "INCOME").reduce((sum, transaction) => sum + toMinorUnits(String(transaction.amount)), 0n);
      const expense = posted.filter((transaction) => transaction.type !== "INCOME").reduce((sum, transaction) => sum + toMinorUnits(String(transaction.amount)), 0n);
      const summary = calculateEventSummary({ budget: String(event.budget?.totalAllocated ?? "0"), income: decimalFromMinorUnits(income), expense: decimalFromMinorUnits(expense) });
      return { eventId: event.id, summary: jsonSummary(summary), persistedSummary: event.summary };
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { permission: "events:manage" });
    const parsed = financeInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Event finance details are invalid."), 422);
    const { id } = await params;
    const result = await withDbTransaction(async (db) => {
      const event = await delegate(db, "event").findFirst({ where: { id, organizationId: context.organizationId }, select: { id: true, status: true } }) as { id: string; status: string } | null;
      if (!event) throw new Error("Event not found.");
      const plan = updateEventFinance(context, { organizationId: context.organizationId, ...parsed.data, status: event.status });
      const summaryDelegate = delegate(db, "eventFinancialSummary");
      const existing = await summaryDelegate.findFirst({ where: { eventId: event.id, organizationId: context.organizationId } }) as { id: string } | null;
      const data = { organizationId: context.organizationId, eventId: event.id, budget: decimalFromMinorUnits(plan.budget), income: decimalFromMinorUnits(plan.income), expense: decimalFromMinorUnits(plan.expense), profitLoss: decimalFromMinorUnits(plan.profitLoss), variance: decimalFromMinorUnits(plan.variance) };
      const summary = existing ? await summaryDelegate.update({ where: { id: existing.id }, data }) : await summaryDelegate.create({ data });
      return { summary };
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}
