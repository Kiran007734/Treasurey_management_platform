import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { matchBankLine } from "@/server/ai/reconciliation.service";

const lineInput = z.object({ id: z.string().min(1).max(120), amount: z.string().regex(/^\d+(\.\d{1,2})?$/), date: z.string().datetime(), reference: z.string().max(120).optional(), description: z.string().max(300).optional(), merchant: z.string().max(160).optional() });

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:reconcile" });
    const parsed = lineInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Bank line is invalid."), 422);
    const dataset = await loadReportDataset(context);
    const candidates = dataset.transactions.map((transaction) => ({ transactionId: transaction.id, amount: String(transaction.amount), date: transaction.transactionDate, reference: transaction.referenceNumber, description: transaction.description, merchant: transaction.accountName ?? undefined }));
    return ok({ organizationId: context.organizationId, matches: matchBankLine({ ...parsed.data, date: new Date(parsed.data.date) }, candidates) });
  } catch (error) { return fail(error, 400); }
}
