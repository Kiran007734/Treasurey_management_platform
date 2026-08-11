import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { scoreFraudSignals } from "@/server/ai/fraud.service";
import { loadReportDataset } from "@/server/reports/report-data.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "audit:view" });
    const dataset = await loadReportDataset(context);
    const signals = dataset.transactions.map((transaction) => {
      const related = dataset.transactions.filter((candidate) => candidate.id !== transaction.id);
      const receiptReused = related.some((candidate) => candidate.referenceNumber === transaction.referenceNumber && candidate.referenceNumber.length > 3);
      return { transactionId: transaction.id, description: transaction.description, ...scoreFraudSignals({ transaction, related, receiptReused }) };
    }).filter((signal) => signal.score > 0).sort((left, right) => right.score - left.score);
    return ok({ organizationId: context.organizationId, generatedAt: new Date().toISOString(), signals, automatedAction: "NONE" });
  } catch (error) {
    return fail(error, 400);
  }
}
