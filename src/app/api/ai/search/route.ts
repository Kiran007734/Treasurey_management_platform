import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { answerFinancialQuestion, queryTransactions } from "@/server/ai/query.service";
import { loadReportDataset } from "@/server/reports/report-data.service";

const input = z.object({ query: z.string().trim().min(3).max(500), limit: z.number().int().min(1).max(50).default(20) });

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Semantic financial search input is invalid."), 422);
    const dataset = await loadReportDataset(context);
    const search = queryTransactions(parsed.data.query, dataset.transactions);
    const results = search.results.slice(0, parsed.data.limit);
    return ok({ organizationId: context.organizationId, filters: search.filters, summary: answerFinancialQuestion(parsed.data.query, results), results: results.map((transaction) => ({ id: transaction.id, type: "TRANSACTION", title: transaction.description, href: "/transactions/" + transaction.id, amount: transaction.amount, date: transaction.transactionDate, category: transaction.category })) });
  } catch (error) {
    return fail(error, 400);
  }
}
