import type { ReportTransaction } from "@/server/reports/types";
import { toMinorUnits } from "@/server/treasury/money";

export function scoreFraudSignals(input: { transaction: ReportTransaction; related: readonly ReportTransaction[]; receiptReused?: boolean; approvalCount?: number }) {
  const amount = toMinorUnits(String(input.transaction.amount));
  let score = 0;
  const reasons: string[] = [];
  if (input.receiptReused) { score += 45; reasons.push("Receipt hash appears on another claim."); }
  if (amount > 100_000n && amount % 10_000n === 0n) { score += 15; reasons.push("Large round-number payment requires context."); }
  if ((input.approvalCount ?? 0) > 3) { score += 15; reasons.push("Approval velocity is unusual for this record."); }
  if (input.related.some((item) => item.category === input.transaction.category && toMinorUnits(String(item.amount)) === amount)) { score += 25; reasons.push("Matching amount and category were found in related activity."); }
  return { score: Math.min(100, score), severity: score >= 75 ? "HIGH" as const : score >= 40 ? "MEDIUM" as const : "LOW" as const, reasons, autoBlocked: false };
}
