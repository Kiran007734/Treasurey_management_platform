import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { answerTreasuryQuestion } from "@/server/ai/assistant.service";

const queryInput = z.object({ query: z.string().trim().min(3).max(500) });

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const parsed = queryInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Financial question is invalid."), 422);
    const dataset = await loadReportDataset(context);
    return ok(answerTreasuryQuestion({ organizationId: context.organizationId, query: parsed.data.query, transactions: dataset.transactions }));
  } catch (error) { return fail(error, 400); }
}
