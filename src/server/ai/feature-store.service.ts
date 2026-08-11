import { toMinorUnits } from "@/server/treasury/money";
import type { ReportTransaction } from "@/server/reports/types";

export function buildOrganizationFeatures(transactions: readonly ReportTransaction[]) {
  const amounts = transactions.map((transaction) => toMinorUnits(String(transaction.amount)));
  const expenseCount = transactions.filter((transaction) => !["INCOME", "TRANSFER"].includes(transaction.type)).length;
  const total = amounts.reduce((sum, amount) => sum + amount, 0n);
  const categories = new Set(transactions.map((transaction) => transaction.category));
  return { transactionCount: transactions.length, expenseCount, categoryCount: categories.size, totalMovementMinor: total, averageTransactionMinor: amounts.length ? total / BigInt(amounts.length) : 0n, featureVersion: "features-v1" };
}
