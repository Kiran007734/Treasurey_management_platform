import { toMinorUnits } from "@/server/treasury/money";
import type { ReportTransaction } from "@/server/reports/types";

export type FinancialQuery = { category?: string; minAmountMinor?: bigint; maxAmountMinor?: bigint; status?: string; keyword?: string };

export function parseFinancialQuery(query: string): FinancialQuery {
  const lower = query.toLowerCase();
  const category = ["travel", "events", "marketing", "operations", "sponsorship"].find((candidate) => lower.includes(candidate));
  const amountMatch = lower.match(/(?:above|over|greater than|more than)\s*(?:₹|inr)?\s*([0-9,]+)/);
  const status = lower.includes("unreconciled") ? "SUBMITTED" : lower.includes("approved") ? "APPROVED" : undefined;
  return { category: category ? category[0].toUpperCase() + category.slice(1) : undefined, minAmountMinor: amountMatch ? toMinorUnits(amountMatch[1].replaceAll(",", "")) : undefined, status, keyword: category ? undefined : query.trim() };
}

export function queryTransactions(query: string, transactions: readonly ReportTransaction[]) {
  const filters = parseFinancialQuery(query);
  return { filters, results: transactions.filter((transaction) => (!filters.category || transaction.category.toLowerCase() === filters.category.toLowerCase()) && (!filters.minAmountMinor || toMinorUnits(String(transaction.amount)) >= filters.minAmountMinor) && (!filters.status || transaction.status === filters.status) && (!filters.keyword || (transaction.description + " " + transaction.referenceNumber).toLowerCase().includes(filters.keyword.toLowerCase()))).slice(0, 50) };
}

export function answerFinancialQuestion(query: string, results: readonly ReportTransaction[]) {
  const amount = results.reduce((sum, transaction) => sum + toMinorUnits(String(transaction.amount)), 0n);
  return { answer: results.length ? "I found " + results.length + " tenant-scoped records totaling " + String(amount / 100n) + "." + String(amount % 100n).padStart(2, "0") + " INR." : "I could not find a matching tenant-scoped record.", confidence: results.length ? 0.82 : 0.38, resultIds: results.map((result) => result.id) };
}
