import type { ReportTransaction } from "@/server/reports/types";
import { answerFinancialQuestion, queryTransactions } from "./query.service";

export function answerTreasuryQuestion(input: { organizationId: string; query: string; transactions: readonly ReportTransaction[] }) {
  const result = queryTransactions(input.query, input.transactions);
  const answer = answerFinancialQuestion(input.query, result.results);
  return { ...answer, organizationId: input.organizationId, query: input.query, explanation: "This answer uses only the active organization's indexed transaction records.", evidence: result.results.slice(0, 5).map((transaction) => ({ sourceType: "TRANSACTION", sourceId: transaction.id, label: transaction.description })) };
}
