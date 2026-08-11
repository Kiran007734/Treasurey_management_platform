export type TransactionFingerprint = { amountMinor: bigint; transactionDate: Date; referenceNumber?: string; vendor?: string; description?: string };

function normalize(value = "") { return value.toLowerCase().replace(/[^a-z0-9]/g, ""); }

export function duplicateScore(input: TransactionFingerprint, candidate: TransactionFingerprint) {
  let score = 0;
  if (input.amountMinor === candidate.amountMinor) score += 0.45;
  if (input.transactionDate.toISOString().slice(0, 10) === candidate.transactionDate.toISOString().slice(0, 10)) score += 0.2;
  if (input.referenceNumber && normalize(input.referenceNumber) === normalize(candidate.referenceNumber)) score += 0.25;
  if (input.vendor && normalize(input.vendor) === normalize(candidate.vendor)) score += 0.05;
  if (input.description && normalize(input.description) === normalize(candidate.description)) score += 0.05;
  return score;
}

export function findLikelyDuplicates(input: TransactionFingerprint, candidates: TransactionFingerprint[], threshold = 0.65) {
  return candidates.map((candidate) => ({ candidate, score: duplicateScore(input, candidate) })).filter((match) => match.score >= threshold).sort((a, b) => b.score - a.score);
}
