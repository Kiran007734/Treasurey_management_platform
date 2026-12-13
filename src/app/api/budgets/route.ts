import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createBudget } from "@/server/governance/budget-governance.service";
import { toMinorUnits } from "@/server/treasury/money";
import { writeAuditLog } from "@/server/audit/audit.service";

const budgetInput = z.object({
  name: z.string().trim().min(2).max(120),
  scope: z.enum(["ANNUAL", "SEMESTER", "EVENT", "CUSTOM"]).default("CUSTOM"),
  totalAllocated: z.union([z.string(), z.number()]),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  categories: z.array(z.object({ category: z.string().trim().min(1).max(80), allocatedAmount: z.union([z.string(), z.number()]) })).min(1).max(50),
});

function decimalFromMoney(value: string | number | bigint) {
  const minor = toMinorUnits(value);
  return `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
}

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const budgets = await withDb((db) => delegate(db, "budget").findMany({
      where: { organizationId: context.organizationId, deletedAt: null },
      orderBy: { startDate: "desc" },
      include: { categories: true, alerts: { where: { resolvedAt: null } } },
    }));
    return ok(budgets);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "budgets:create" });
    const parsed = budgetInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Budget details are invalid."), 422);
    const {categories,totalAllocated}=parsed.data;
    if(new Set(categories.map(c=>c.category.toLowerCase())).size!==categories.length ||
      categories.reduce((sum,c)=>sum+toMinorUnits(c.allocatedAmount),0n)!==toMinorUnits(totalAllocated))
      return fail(new Error("Category names must be unique and allocations must equal the budget."),422);
    const plan = createBudget(context, parsed.data);
    const budget = await withDbTransaction(async (db) => delegate(db, "budget").create({ data: {
      organizationId: plan.organizationId,
      name: plan.name,
      scope: plan.scope,
      status: plan.status,
      totalAllocated: decimalFromMoney(parsed.data.totalAllocated),
      startDate: plan.startDate,
      endDate: plan.endDate,
      createdBy: plan.createdBy,
      categories: { create: plan.categories.map((category) => {
        const allocatedAmount = decimalFromMoney(category.allocatedAmount);
        return { organizationId: plan.organizationId, category: category.category.trim(), allocatedAmount, remainingAmount: allocatedAmount };
      }) },
    } }));
    await writeAuditLog(context, { resourceType: "BUDGET", resourceId: (budget as { id: string }).id, action: "BUDGET_CREATED", metadata: { name: plan.name, totalAllocated: String(parsed.data.totalAllocated) } });
    return ok(budget, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
