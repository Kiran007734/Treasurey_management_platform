import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { toMinorUnits } from "@/server/treasury/money";

type OrganizationRow = { id: string; name: string; institution: string; status: string };
type TransactionRow = { amount: unknown; type: string; status: string };
const settled = new Set(["APPROVED", "PAID", "RECONCILED"]);
const income = new Set(["INCOME", "SPONSORSHIP_RECEIPT", "MEMBERSHIP_COLLECTION"]);

export async function GET(request: NextRequest) {
  try {
    await requireApiContext(request, { permission: "audit:view", roles: ["PLATFORM_ADMIN"] });
    const institution = request.nextUrl.searchParams.get("institution")?.trim();
    const organizations = await withDb((db) => delegate(db, "organization").findMany({ where: { deletedAt: null, ...(institution ? { institution } : {}) }, select: { id: true, name: true, institution: true, status: true }, orderBy: { name: "asc" }, take: 500 })) as OrganizationRow[];
    const summaries = await Promise.all(organizations.map(async (organization) => {
      const transactions = await withDb((db) => delegate(db, "transaction").findMany({ where: { organizationId: organization.id }, select: { amount: true, type: true, status: true } })) as TransactionRow[];
      let revenue = 0n;
      let expense = 0n;
      for (const transaction of transactions) {
        if (!settled.has(transaction.status)) continue;
        if (income.has(transaction.type)) revenue += toMinorUnits(String(transaction.amount));
        else if (transaction.type !== "TRANSFER") expense += toMinorUnits(String(transaction.amount));
      }
      return { ...organization, revenueMinor: revenue.toString(), expenseMinor: expense.toString(), netMinor: (revenue - expense).toString(), transactionCount: transactions.length, financialHealth: revenue >= expense ? "HEALTHY" : "AT_RISK" };
    }));
    const totals = summaries.reduce((result, organization) => ({ organizations: result.organizations + 1, revenueMinor: (BigInt(result.revenueMinor) + BigInt(organization.revenueMinor)).toString(), expenseMinor: (BigInt(result.expenseMinor) + BigInt(organization.expenseMinor)).toString(), netMinor: (BigInt(result.netMinor) + BigInt(organization.netMinor)).toString(), atRisk: result.atRisk + (organization.financialHealth === "AT_RISK" ? 1 : 0) }), { organizations: 0, revenueMinor: "0", expenseMinor: "0", netMinor: "0", atRisk: 0 });
    return ok({ generatedAt: new Date().toISOString(), scope: institution ?? "all institutions", totals, organizations: summaries });
  } catch (error) {
    return fail(error, 400);
  }
}
