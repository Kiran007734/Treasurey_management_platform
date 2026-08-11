import { toMinorUnits } from "@/server/treasury/money";

export type BankLine = { id: string; amount: string; date: Date; reference?: string; description?: string; merchant?: string };
export type ReconciliationCandidate = { transactionId: string; amount: string; date: Date; reference?: string; description?: string; merchant?: string };

function normalized(value = "") { return value.toLowerCase().replace(/[^a-z0-9]/g, ""); }

export function matchBankLine(line: BankLine, candidates: readonly ReconciliationCandidate[], toleranceDays = 2) {
  return candidates.map((candidate) => {
    let score = 0;
    if (toMinorUnits(line.amount) === toMinorUnits(candidate.amount)) score += 0.5;
    const days = Math.abs(line.date.getTime() - candidate.date.getTime()) / 86_400_000;
    if (days <= toleranceDays) score += 0.2;
    if (line.reference && candidate.reference && normalized(line.reference) === normalized(candidate.reference)) score += 0.2;
    if (line.merchant && candidate.merchant && normalized(line.merchant) === normalized(candidate.merchant)) score += 0.05;
    if (line.description && candidate.description && normalized(line.description).includes(normalized(candidate.description))) score += 0.05;
    return { candidate, score, matchType: score >= 0.95 ? "EXACT" as const : score >= 0.7 ? "FUZZY" as const : score >= 0.5 ? "PARTIAL" as const : "NONE" as const };
  }).filter((match) => match.matchType !== "NONE").sort((a, b) => b.score - a.score);
}
