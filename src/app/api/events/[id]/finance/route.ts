import {books} from "@/server/accounting/posting";
import {minorToDecimal} from "@/server/reports/analytics.service";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { calculateEventSummary, updateEventFinance } from "@/server/governance/event-finance.service";
import { toMinorUnits } from "@/server/treasury/money";
import { withAuditedTransaction } from "@/server/audit/audit.service";

const financeInput = z.object({
  budget: z.union([z.string(), z.number()]),
  income: z.union([z.string(), z.number()]),
  expense: z.union([z.string(), z.number()]),
  status: z.string().default("ACTIVE"),
});

function decimalFromMinorUnits(minor: bigint) {
  return minorToDecimal(minor);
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
      if (!event) throw new AppError("NOT_FOUND", "Event was not found in this workspace.");
      const rows=await books(db).journalLine.findMany({where:{organizationId:context.organizationId,journal:{eventId:id,status:"POSTED"}},include:{account:true}});
      let income=0n,expense=0n;
      for(const row of rows){
        const net=toMinorUnits(row.debit.toString())-toMinorUnits(row.credit.toString());
        if(row.account.classification==="INCOME") income-=net;
        if(row.account.classification==="EXPENSE") expense+=net;
      }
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
    if (!parsed.success) return fail(new AppError("VALIDATION", "Event finance details are invalid."), 422);
    const { id } = await params;
    const {result} = await withAuditedTransaction(context,async (db) => {
      const event = await delegate(db, "event").findFirst({ where: { id, organizationId: context.organizationId,deletedAt:null }, select: { id: true, status: true } }) as { id: string; status: string } | null;
      if (!event) throw new AppError("NOT_FOUND", "Event was not found in this workspace.");
      const plan = updateEventFinance(context, { organizationId: context.organizationId, ...parsed.data, status: event.status });
      const summaryDelegate = delegate(db, "eventFinancialSummary");
      const existing = await summaryDelegate.findFirst({ where: { eventId: event.id, organizationId: context.organizationId } }) as { id: string } | null;
      const data = { organizationId: context.organizationId, eventId: event.id, budget: decimalFromMinorUnits(plan.budget), income: decimalFromMinorUnits(plan.income), expense: decimalFromMinorUnits(plan.expense), profitLoss: decimalFromMinorUnits(plan.profitLoss), variance: decimalFromMinorUnits(plan.variance) };
      const summary = existing ? await summaryDelegate.update({ where: { id: existing.id }, data }) : await summaryDelegate.create({ data });
      return {result:{summary},input:{resourceType:"EVENT",resourceId:id,action:"EVENT_FINANCE_UPDATED",metadata:{status:event.status}}};
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}
