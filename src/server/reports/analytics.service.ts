import { toMinorUnits } from "@/server/treasury/money";
import type { ReportDateRange, ReportTransaction } from "./types";

const settledStatuses = new Set(["APPROVED", "PAID", "RECONCILED"]);
const incomeTypes = new Set(["INCOME", "SPONSORSHIP_RECEIPT", "MEMBERSHIP_COLLECTION"]);

export function minorToDecimal(value: bigint) {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

export function toDisplayCurrency(value: bigint) {
  const abs = value<0n?-value:value;
  return (value<0n?"-":"")+"\u20b9"+(abs/100n).toLocaleString("en-IN")+"."+String(abs%100n).padStart(2,"0");
}

export function isSettled(transaction: Pick<ReportTransaction, "status">) {
  return settledStatuses.has(transaction.status);
}

export function isIncome(transaction: Pick<ReportTransaction, "type">) {
  return incomeTypes.has(transaction.type);
}

function inRange(transaction: ReportTransaction, range?: ReportDateRange) {
  return !range || (transaction.transactionDate >= range.start && transaction.transactionDate <= range.end);
}

function monthKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function labelForMonth(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function aggregateTransactions(transactions: readonly ReportTransaction[], range?: ReportDateRange) {
  const settled = transactions.filter((transaction) => isSettled(transaction) && inRange(transaction, range));
  let income = 0n;
  let expense = 0n;
  const categoryTotals = new Map<string, bigint>();
  const monthly = new Map<string, { income: bigint; expense: bigint }>();
  for (const transaction of settled) {
    const amount = toMinorUnits(transaction.amount) * (transaction.contra ? -1n : 1n);
    const incomeTransaction = isIncome(transaction);
    if (incomeTransaction) income += amount;
    else if (transaction.type !== "TRANSFER") expense += amount;
    if (!incomeTransaction && transaction.type !== "TRANSFER") categoryTotals.set(transaction.category, (categoryTotals.get(transaction.category) ?? 0n) + amount);
    const key = monthKey(transaction.transactionDate);
    const current = monthly.get(key) ?? { income: 0n, expense: 0n };
    if (incomeTransaction) current.income += amount;
    else if (transaction.type !== "TRANSFER") current.expense += amount;
    monthly.set(key, current);
  }
  const categorySpending = [...categoryTotals.entries()].sort((left, right) => right[1]===left[1]?0:right[1]>left[1]?1:-1).map(([category, amount]) => ({ category, amountMinor: amount, amount: minorToDecimal(amount) }));
  const monthlyTrend = [...monthly.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => ({ label: labelForMonth(key), incomeMinor: value.income, expenseMinor: value.expense, income: minorToDecimal(value.income), expense: minorToDecimal(value.expense), net: minorToDecimal(value.income - value.expense) }));
  const largestTransactions = [...settled].sort((left, right) => toMinorUnits(right.amount)===toMinorUnits(left.amount)?0:toMinorUnits(right.amount)>toMinorUnits(left.amount)?1:-1).slice(0, 5).map((transaction) => ({ id: transaction.id, description: transaction.description, category: transaction.category, type: transaction.type, amount: minorToDecimal(toMinorUnits(transaction.amount)), date: transaction.transactionDate }));
  return { settledCount: settled.length, incomeMinor: income, expenseMinor: expense, netMinor: income - expense, income: minorToDecimal(income), expense: minorToDecimal(expense), net: minorToDecimal(income - expense), categorySpending, monthlyTrend, largestTransactions };
}

export function buildCashFlowSeries(transactions: readonly ReportTransaction[], range?: ReportDateRange) {
  const daily = new Map<string, { income: bigint; expense: bigint }>();
  for (const transaction of transactions.filter((item) => isSettled(item) && inRange(item, range))) {
    const key = transaction.transactionDate.toISOString().slice(0, 10);
    const current = daily.get(key) ?? { income: 0n, expense: 0n };
    const amount = toMinorUnits(transaction.amount) * (transaction.contra ? -1n : 1n);
    if (isIncome(transaction)) current.income += amount;
    else if (transaction.type !== "TRANSFER") current.expense += amount;
    daily.set(key, current);
  }
  let cumulative = 0n;
  return [...daily.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([date, value]) => {
    const net = value.income - value.expense;
    cumulative += net;
    return { date, income: minorToDecimal(value.income), expense: minorToDecimal(value.expense), net: minorToDecimal(net), cumulative: minorToDecimal(cumulative), netMinor: net };
  });
}

export function calculateApprovalAnalytics(approvals: Array<{ createdAt: Date; actedAt?: Date | null; action: string }>, now = new Date()) {
  const completed = approvals.filter((approval) => approval.actedAt);
  const durations = completed.map((approval) => (approval.actedAt!.getTime() - approval.createdAt.getTime()) / 3_600_000).sort((left, right) => left - right);
  const mean = durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : 0;
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : 0;
  const overdue = approvals.filter((approval) => !approval.actedAt && now.getTime() - approval.createdAt.getTime() > 48 * 3_600_000).length;
  const rejected = approvals.filter((approval) => approval.action === "REJECTED").length;
  return { averageHours: Number(mean.toFixed(1)), medianHours: Number(median.toFixed(1)), completedCount: completed.length, totalCount: approvals.length, backlog: approvals.length - completed.length, overdue, rejectionRate: approvals.length ? Number(((rejected / approvals.length) * 100).toFixed(1)) : 0 };
}
