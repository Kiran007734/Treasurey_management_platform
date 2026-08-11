import { toMinorUnits } from "@/server/treasury/money";
import type { ReportTransaction } from "@/server/reports/types";
import type { Evidence, ExplainableInsight } from "./types";

function median(values: bigint[]) {
  const sorted = [...values].sort((a, b) => Number(a - b));
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0n;
}

export function detectTransactionAnomalies(transactions: readonly ReportTransaction[], modelVersion = "anomaly-rules-v1"): ExplainableInsight[] {
  const amounts = transactions.map((transaction) => toMinorUnits(String(transaction.amount)));
  const typical = median(amounts);
  return transactions.flatMap((transaction, index) => {
    const amount = amounts[index];
    const evidence: Evidence[] = [{ sourceType: "TRANSACTION", sourceId: transaction.id, label: transaction.description, value: String(transaction.amount) }];
    const insights: ExplainableInsight[] = [];
    if (typical > 0n && amount >= typical * 4n) insights.push({ id: "amount-" + transaction.id, type: "UNUSUAL_AMOUNT", title: "Unusual transaction amount", narrative: transaction.description + " is materially larger than the workspace's typical settled transaction.", confidence: 0.86, severity: "HIGH", evidence, recommendedAction: "Ask the owner to confirm the business purpose and supporting receipt.", modelVersion });
    const sameDay = transactions.filter((candidate) => candidate.id !== transaction.id && candidate.transactionDate.toISOString().slice(0, 10) === transaction.transactionDate.toISOString().slice(0, 10) && candidate.category === transaction.category && toMinorUnits(String(candidate.amount)) === amount);
    if (sameDay.length) insights.push({ id: "duplicate-" + transaction.id, type: "POSSIBLE_DUPLICATE", title: "Possible duplicate expense", narrative: "A same-day transaction with the same amount and category was found.", confidence: 0.79, severity: "MEDIUM", evidence: evidence.concat(sameDay.slice(0, 2).map((candidate) => ({ sourceType: "TRANSACTION", sourceId: candidate.id, label: candidate.description }))), recommendedAction: "Compare the receipts before approving or reconciling.", modelVersion });
    return insights;
  });
}
