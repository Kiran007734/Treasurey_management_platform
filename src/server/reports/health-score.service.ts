export type HealthScoreInput = Partial<{
  liquidityRatio: number;
  budgetUtilization: number;
  approvalHours: number;
  reimbursementBacklog: number;
  sponsorCollectionRate: number;
  cashFlowStability: number;
  auditCompliance: number;
  documentationCompleteness: number;
}>;

export type FinancialHealthFacts = {
  ledgerBalanceMinor: bigint;
  settledExpenseMinor: bigint;
  allocatedBudgetMinor: bigint;
  completedApprovalCount: number;
  averageApprovalHours: number;
  reimbursementBacklog: number;
  sponsorCommittedMinor: bigint;
  sponsorReceivedMinor: bigint;
  settledExpenseCount: number;
  documentedExpenseCount: number;
};

/** Build only the indicators supported by persisted organization records. */
export function deriveFinancialHealthInput(facts: FinancialHealthFacts): HealthScoreInput {
  const input: HealthScoreInput = { reimbursementBacklog: facts.reimbursementBacklog };
  if (facts.settledExpenseMinor > 0n) {
    input.liquidityRatio = Number(facts.ledgerBalanceMinor) / Number(facts.settledExpenseMinor);
  }
  if (facts.allocatedBudgetMinor > 0n) {
    input.budgetUtilization = Number((facts.settledExpenseMinor * 10_000n) / facts.allocatedBudgetMinor) / 100;
  }
  if (facts.completedApprovalCount > 0) input.approvalHours = facts.averageApprovalHours;
  if (facts.sponsorCommittedMinor > 0n) {
    input.sponsorCollectionRate = Number((facts.sponsorReceivedMinor * 10_000n) / facts.sponsorCommittedMinor) / 100;
  }
  if (facts.settledExpenseCount > 0) {
    input.documentationCompleteness = Math.round((facts.documentedExpenseCount / facts.settledExpenseCount) * 100);
  }
  return input;
}

function clamp(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

const indicators = [
  { key: "liquidityRatio", category: "liquidity", weight: .18, score: (value: number) => value >= 2 ? 100 : value * 50 },
  { key: "budgetUtilization", category: "budgetDiscipline", weight: .17, score: (value: number) => 100 - Math.max(0, value - 80) * 3 },
  { key: "approvalHours", category: "approvalEfficiency", weight: .12, score: (value: number) => 100 - Math.max(0, value - 12) * 2.5 },
  { key: "reimbursementBacklog", category: "reimbursementFlow", weight: .1, score: (value: number) => 100 - value * 6 },
  { key: "sponsorCollectionRate", category: "sponsorCollections", weight: .13, score: (value: number) => value },
  { key: "cashFlowStability", category: "cashFlowStability", weight: .1, score: (value: number) => value },
  { key: "auditCompliance", category: "auditCompliance", weight: .1, score: (value: number) => value },
  { key: "documentationCompleteness", category: "documentation", weight: .1, score: (value: number) => value },
] as const;

export function calculateFinancialHealth(input: HealthScoreInput) {
  const categories: Record<string, number> = {};
  let weightedScore = 0;
  let availableWeight = 0;
  for (const indicator of indicators) {
    const value = input[indicator.key];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    const categoryScore = clamp(indicator.score(value));
    categories[indicator.category] = categoryScore;
    weightedScore += categoryScore * indicator.weight;
    availableWeight += indicator.weight;
  }

  const availableIndicators = Object.keys(categories).length;
  const minimumIndicators = 4;
  const score = availableIndicators >= minimumIndicators && availableWeight > 0
    ? clamp(weightedScore / availableWeight)
    : null;
  const recommendations = [
    categories.budgetDiscipline !== undefined && categories.budgetDiscipline < 75 ? "Review categories approaching their approved limit." : null,
    categories.sponsorCollections !== undefined && categories.sponsorCollections < 75 ? "Follow up on outstanding sponsor installments." : null,
    categories.approvalEfficiency !== undefined && categories.approvalEfficiency < 75 ? "Escalate aging approval requests." : null,
    categories.documentation !== undefined && categories.documentation < 80 ? "Complete missing receipts before monthly close." : null,
  ].filter((item): item is string => Boolean(item));

  return {
    score,
    categories,
    availableIndicators,
    totalIndicators: indicators.length,
    minimumIndicators,
    direction: score === null ? "Insufficient data" : score >= 85 ? "Strong" : score >= 65 ? "Stable" : "Needs attention",
    recommendations,
  };
}
