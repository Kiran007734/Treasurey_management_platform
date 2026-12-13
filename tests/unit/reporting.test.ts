import assert from "node:assert/strict";
import test from "node:test";
import { aggregateTransactions, buildCashFlowSeries } from "@/server/reports/analytics.service";
import { forecastCashPosition, modelScenario } from "@/server/reports/forecasting.service";
import { calculateFinancialHealth, deriveFinancialHealthInput } from "@/server/reports/health-score.service";
import { buildExecutiveInsights } from "@/server/reports/reporting.service";
import { nextScheduledRun, createScheduledReportPlan } from "@/server/reports/scheduled-report.service";
import { buildDashboardSnapshot } from "@/server/reports/snapshot.service";
import type { ReportTransaction } from "@/server/reports/types";

const transactions: ReportTransaction[] = [
  { id: "income-1", amount: "100.00", type: "INCOME", status: "PAID", category: "Sponsorship", description: "Sponsor receipt", referenceNumber: "INC-1", transactionDate: new Date("2026-08-01T00:00:00Z") },
  { id: "expense-1", amount: "25.50", type: "EXPENSE", status: "RECONCILED", category: "Events", description: "Event supplies", referenceNumber: "EXP-1", transactionDate: new Date("2026-08-02T00:00:00Z") },
  { id: "pending-1", amount: "90.00", type: "EXPENSE", status: "SUBMITTED", category: "Events", description: "Pending supplies", referenceNumber: "EXP-2", transactionDate: new Date("2026-08-03T00:00:00Z") },
  { id: "transfer-1", amount: "15.00", type: "TRANSFER", status: "PAID", category: "Internal", description: "Reserve transfer", referenceNumber: "TR-1", transactionDate: new Date("2026-08-04T00:00:00Z") },
];

test("report aggregation includes settled financial movement only", () => {
  const aggregate = aggregateTransactions(transactions);
  assert.equal(aggregate.income, "100.00");
  assert.equal(aggregate.expense, "25.50");
  assert.equal(aggregate.net, "74.50");
  assert.deepEqual(aggregate.categorySpending[0], { category: "Events", amountMinor: 2550n, amount: "25.50" });
  assert.equal(aggregate.monthlyTrend[0].net, "74.50");
});

test("cash flow series preserves cumulative net movement", () => {
  const series = buildCashFlowSeries(transactions);
  assert.equal(series.length, 3);
  assert.equal(series[0].net, "100.00");
  assert.equal(series[1].net, "-25.50");
  assert.equal(series[1].cumulative, "74.50");
});

test("financial health score produces explainable recommendations", () => {
  const strong = calculateFinancialHealth({ liquidityRatio: 2.4, budgetUtilization: 58, approvalHours: 5, reimbursementBacklog: 0, sponsorCollectionRate: 96, cashFlowStability: 90, auditCompliance: 100, documentationCompleteness: 98 });
  assert.equal(strong.direction, "Strong");
  assert.ok(strong.score !== null && strong.score >= 85);

  const needsAttention = calculateFinancialHealth({ liquidityRatio: 0.4, budgetUtilization: 98, approvalHours: 72, reimbursementBacklog: 6, sponsorCollectionRate: 45, cashFlowStability: 38, auditCompliance: 62, documentationCompleteness: 55 });
  assert.equal(needsAttention.direction, "Needs attention");
  assert.ok(needsAttention.recommendations.length >= 3);
});

test("financial health omits unsupported indicators and declines to score sparse data", () => {
  const input = deriveFinancialHealthInput({
    ledgerBalanceMinor: 0n,
    settledExpenseMinor: 0n,
    allocatedBudgetMinor: 0n,
    completedApprovalCount: 0,
    averageApprovalHours: 0,
    reimbursementBacklog: 0,
    sponsorCommittedMinor: 0n,
    sponsorReceivedMinor: 0n,
    settledExpenseCount: 0,
    documentedExpenseCount: 0,
  });
  assert.deepEqual(input, { reimbursementBacklog: 0 });
  const health = calculateFinancialHealth(input);
  assert.equal(health.score, null);
  assert.equal(health.direction, "Insufficient data");
  assert.equal(health.availableIndicators, 1);
});

test("forecast and scenario modelling expose bounded risk signals", () => {
  const forecast = forecastCashPosition({
    currentBalance: "100.00",
    cashFlow: [{ date: "2026-08-01", net: "10.00", netMinor: 1000n }, { date: "2026-08-02", net: "-4.00", netMinor: -400n }],
    days: 10,
    asOf: new Date("2026-08-02T12:00:00Z"),
  });
  assert.equal(forecast.projectedBalance, "108.50");
  assert.equal(forecast.risk, "LOW");
  assert.equal(forecast.observedDays, 2);
  assert.equal(forecast.forecastAvailable, false);

  const scenario = modelScenario({ currentBalance: "100.00", emergencyExpense: "90.00" });
  assert.equal(scenario.projectedBalance, "10.00");
  assert.equal(scenario.liquidityRisk, "Elevated");
});

test("executive insights and daily snapshots are deterministic", () => {
  const insight = buildExecutiveInsights(transactions, { liquidityRatio: 2, budgetUtilization: 60, approvalHours: 4, reimbursementBacklog: 0, sponsorCollectionRate: 100, cashFlowStability: 85, auditCompliance: 100, documentationCompleteness: 90 });
  assert.match(insight.narrative, /surplus/);
  assert.equal(insight.health.direction, "Strong");

  const generatedAt = new Date("2026-08-11T15:42:00Z");
  const snapshot = buildDashboardSnapshot({ organizationId: "org-1", generatedAt, metrics: { healthScore: 94 } });
  assert.equal(snapshot.organizationId, "org-1");
  assert.equal(snapshot.snapshotDate.toISOString(), "2026-08-11T00:00:00.000Z");
  assert.deepEqual(snapshot.metrics, { healthScore: 94 });
});

test("scheduled reports normalize recipients and calculate next delivery", () => {
  const from = new Date("2026-08-11T12:00:00Z");
  const next = nextScheduledRun("MONTHLY", from);
  assert.equal(next.getFullYear(), 2026);
  assert.equal(next.getMonth(), 8);
  assert.equal(next.getDate(), 11);
  assert.equal(next.getHours(), 8);
  const plan = createScheduledReportPlan({ name: "  Monthly close  ", frequency: "MONTHLY", recipients: ["Treasurer@Example.org", "treasurer@example.org", " president@example.org"] });
  assert.equal(plan.name, "Monthly close");
  assert.deepEqual(plan.recipients, ["treasurer@example.org", "president@example.org"]);
  assert.equal(plan.isActive, true);
});
