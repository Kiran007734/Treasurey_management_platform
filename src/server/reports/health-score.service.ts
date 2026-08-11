export type HealthScoreInput = { liquidityRatio: number; budgetUtilization: number; approvalHours: number; reimbursementBacklog: number; sponsorCollectionRate: number; cashFlowStability: number; auditCompliance: number; documentationCompleteness: number };

function clamp(value: number) { return Math.max(0, Math.min(100, Math.round(value))); }

export function calculateFinancialHealth(input: HealthScoreInput) {
  const categories = {
    liquidity: clamp(input.liquidityRatio >= 2 ? 100 : input.liquidityRatio * 50),
    budgetDiscipline: clamp(100 - Math.max(0, input.budgetUtilization - 80) * 3),
    approvalEfficiency: clamp(100 - Math.max(0, input.approvalHours - 12) * 2.5),
    reimbursementFlow: clamp(100 - input.reimbursementBacklog * 6),
    sponsorCollections: clamp(input.sponsorCollectionRate),
    cashFlowStability: clamp(input.cashFlowStability),
    auditCompliance: clamp(input.auditCompliance),
    documentation: clamp(input.documentationCompleteness),
  };
  const score = clamp(categories.liquidity * .18 + categories.budgetDiscipline * .17 + categories.approvalEfficiency * .12 + categories.reimbursementFlow * .1 + categories.sponsorCollections * .13 + categories.cashFlowStability * .1 + categories.auditCompliance * .1 + categories.documentation * .1);
  const recommendations = [categories.budgetDiscipline < 75 ? "Review categories approaching their approved limit." : null, categories.sponsorCollections < 75 ? "Follow up on outstanding sponsor installments." : null, categories.approvalEfficiency < 75 ? "Escalate aging approval requests." : null, categories.documentation < 80 ? "Complete missing receipts before monthly close." : null].filter((item): item is string => Boolean(item));
  return { score, categories, direction: score >= 85 ? "Strong" : score >= 65 ? "Stable" : "Needs attention", recommendations };
}
