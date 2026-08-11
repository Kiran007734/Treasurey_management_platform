import { aggregateTransactions, buildCashFlowSeries, toDisplayCurrency } from "./analytics.service";
import { calculateFinancialHealth, type HealthScoreInput } from "./health-score.service";
import type { ReportDateRange, ReportTransaction } from "./types";

export function buildExecutiveInsights(transactions: readonly ReportTransaction[], healthInput: HealthScoreInput, range?: ReportDateRange) {
  const aggregate = aggregateTransactions(transactions, range);
  const cashFlow = buildCashFlowSeries(transactions, range);
  const health = calculateFinancialHealth(healthInput);
  const topCategory = aggregate.categorySpending[0];
  const narrative = `During this reporting period, the organization generated ${toDisplayCurrency(aggregate.incomeMinor)} and spent ${toDisplayCurrency(aggregate.expenseMinor)}, resulting in a ${aggregate.netMinor >= 0n ? "surplus" : "deficit"} of ${toDisplayCurrency(aggregate.netMinor < 0n ? -aggregate.netMinor : aggregate.netMinor)}. ${topCategory ? `${topCategory.category} is the largest spending category at ${toDisplayCurrency(topCategory.amountMinor)}.` : "No settled expense categories were recorded."} Financial health is ${health.direction.toLowerCase()} at ${health.score}/100.`;
  return { aggregate, cashFlow, health, narrative };
}

export function buildFinancialStatement(transactions: readonly ReportTransaction[], openingBalance: bigint, range?: ReportDateRange) {
  const aggregate = aggregateTransactions(transactions, range);
  const closingBalance = openingBalance + aggregate.netMinor;
  return { openingBalance: aggregate.netMinor === 0n ? openingBalance : openingBalance, income: aggregate.income, expense: aggregate.expense, netCashFlow: aggregate.net, closingBalance: (closingBalance / 100n).toString() + "." + String(closingBalance % 100n).padStart(2, "0"), categorySpending: aggregate.categorySpending };
}
