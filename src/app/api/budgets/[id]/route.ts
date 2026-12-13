import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { adjustBudget } from "@/server/governance/budget-governance.service";
import {books,lockBooks} from "@/server/accounting/posting";
import {invalid} from "@/server/accounting/rules";
import { hasPermission,requirePermission } from "@/server/permissions/rbac";
import { toMinorUnits } from "@/server/treasury/money";
import { withAuditedTransaction } from "@/server/audit/audit.service";

const name=z.string().trim().min(1).max(80);
const budgetActionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ADJUST"), categoryId: z.string().uuid(), newAmount: z.union([z.string(), z.number()]), reason: z.string().trim().min(3).max(1_000) }),
  z.object({action:z.literal("ADD"),category:name,amount:z.string().regex(/^\d{1,12}(\.\d{1,2})?$/)}),
  z.object({action:z.literal("EDIT"),categoryId:z.string().uuid(),category:name,active:z.boolean()}),
  z.object({ action: z.literal("CLOSE") }),
  z.object({ action: z.literal("ARCHIVE") }),
]);

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const { id } = await params;
    const budget = await withDb((db) => delegate(db, "budget").findFirst({
      where: { id, organizationId: context.organizationId, deletedAt: null },
      include: { categories: true, alerts: { orderBy: { triggeredAt: "desc" }, take: 50 }, adjustments: { orderBy: { createdAt: "desc" } } },
    }));
    if (!budget) return fail({ code: "NOT_FOUND", message: "Budget was not found in this workspace." }, 404);
    return ok({...budget as object,canManage:hasPermission(context,"budgets:update"),canAdjust:hasPermission(context,"budgets:update")&&hasPermission(context,"budgets:approve"),canAdd:hasPermission(context,"budgets:create")});
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parsed = budgetActionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new AppError("VALIDATION", "Budget action is invalid."), 422);
    const context = await requireApiContext(request, { anyPermissions: ["budgets:update", "budgets:approve"] });
    const action = parsed.data;
    const {result}=await withAuditedTransaction(context,async db=>{
      const client=books(db);
      const {organizationId}=context;
      await lockBooks(client,organizationId);
      requirePermission(context,"budgets:update");
      const change=async()=>{
      const budgets = delegate(db, "budget");
      const budget = await budgets.findFirst({ where: { id, organizationId: context.organizationId, deletedAt: null }, include: { categories: true } }) as { id: string; organizationId: string; status: "ACTIVE" | "CLOSED" | "ARCHIVED"; totalAllocated: unknown; categories: Array<{ id: string; allocatedAmount: unknown; spentAmount: unknown }> } | null;
      if (!budget) throw new AppError("NOT_FOUND", "Budget was not found in this workspace.");

      if (action.action === "CLOSE" || action.action === "ARCHIVE") {
        requirePermission(context, "budgets:update");
        const expected = action.action === "CLOSE" ? "ACTIVE" : "CLOSED";
        if (budget.status !== expected) throw new AppError("BUSINESS_RULE", `Only ${expected.toLowerCase()} budgets can be ${action.action.toLowerCase()}d.`);
        const updated = await budgets.update({ where: { id: budget.id, status:expected, organizationId:context.organizationId }, data: { status: action.action === "CLOSE" ? "CLOSED" : "ARCHIVED" } });
        return { updated, auditAction: "BUDGET_" + action.action, metadata: { status: action.action === "CLOSE" ? "CLOSED" : "ARCHIVED" } };
      }

      if(action.action==="ADD"||action.action==="EDIT"){
        if(budget.status!=="ACTIVE")invalid("Select an active budget.");
        const current=await client.budgetCategory.findMany({where:{budgetId:id,organizationId}});
        if(current.some(c=>c.category.toLowerCase()===action.category.toLowerCase()&&(action.action==="ADD"||c.id!==action.categoryId)))invalid("Category already exists.");
        if(action.action==="ADD"){requirePermission(context,"budgets:create");
          if(toMinorUnits(action.amount)<=0n||current.length>=50)invalid("Use a positive allocation and at most 50 categories.");
          const updated=await client.budgetCategory.create({data:{organizationId,budgetId:id,category:action.category,allocatedAmount:action.amount,remainingAmount:action.amount}});
          await client.budget.update({where:{id,organizationId},data:{totalAllocated:{increment:action.amount}}});
          return {updated,auditAction:"CATEGORY_ADDED",metadata:{...action,categoryId:updated.id}};
        }
        const prior=current.find(c=>c.id===action.categoryId);
        if(!prior)invalid("Select a category in this budget.");
        if(prior.category!==action.category&&(!prior.spentAmount.isZero()||await client.transaction.count({where:{organizationId,linkedBudgetId:id,category:prior.category}})))invalid("Used categories keep their original name. Deactivate instead.");
        const updated=await client.budgetCategory.update({where:{id:prior.id,organizationId},data:{active:action.active,category:action.category}});
        return {updated,auditAction:"CATEGORY_UPDATED",metadata:{...action,previous:prior.category,previousActive:prior.active}};
      }
      const category = budget.categories.find((item) => item.id === action.categoryId);
      if (!category) throw new AppError("NOT_FOUND", "Budget category was not found in this workspace.");
      if (budget.status !== "ACTIVE") throw new AppError("BUSINESS_RULE", "Only active budgets can be adjusted.");
      const oldAmount = toMinorUnits(String(category.allocatedAmount));
      const spentAmount = toMinorUnits(String(category.spentAmount));
      const plan = adjustBudget(context, { organizationId: context.organizationId, oldAmount: String(category.allocatedAmount), newAmount: action.newAmount, reason: action.reason, approved: true });
      if (plan.newAmount < spentAmount) throw new AppError("BUSINESS_RULE", "A category allocation cannot be reduced below its settled spend.");
      const nextTotal = toMinorUnits(String(budget.totalAllocated)) - oldAmount + plan.newAmount;
      const updatedCategory = await delegate(db, "budgetCategory").update({ where: { id: category.id }, data: { allocatedAmount: `${plan.newAmount / 100n}.${String(plan.newAmount % 100n).padStart(2, "0")}`, remainingAmount: `${(plan.newAmount - spentAmount) / 100n}.${String((plan.newAmount - spentAmount) % 100n).padStart(2, "0")}` } });
      const updated = await budgets.update({ where: { id: budget.id }, data: { totalAllocated: `${nextTotal / 100n}.${String(nextTotal % 100n).padStart(2, "0")}` } });
      await delegate(db, "budgetAdjustment").create({ data: { organizationId: context.organizationId, budgetId: budget.id, categoryId: category.id, oldAmount: `${oldAmount / 100n}.${String(oldAmount % 100n).padStart(2, "0")}`, newAmount: `${plan.newAmount / 100n}.${String(plan.newAmount % 100n).padStart(2, "0")}`, reason: action.reason, approvedBy: context.userId } });
      return { updated: { budget: updated, category: updatedCategory }, auditAction: "BUDGET_ADJUSTED", metadata: { categoryId: category.id, oldAmount: String(category.allocatedAmount), newAmount: String(action.newAmount) } };
      };
      const changed=await change();
      return {result:changed.updated,input:{resourceType:"BUDGET",resourceId:id,action:changed.auditAction,metadata:changed.metadata}};
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}
