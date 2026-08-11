export type ModelMetric = { modelVersion: string; predictionCount: number; acceptedCount: number; correctCount?: number; meanAbsoluteError?: number; baselineError?: number };

export function modelQuality(input: ModelMetric) {
  const acceptanceRate = input.predictionCount ? input.acceptedCount / input.predictionCount : 0;
  const accuracy = input.correctCount === undefined || !input.predictionCount ? undefined : input.correctCount / input.predictionCount;
  const drift = input.meanAbsoluteError !== undefined && input.baselineError !== undefined && input.baselineError > 0 ? (input.meanAbsoluteError - input.baselineError) / input.baselineError : undefined;
  return { ...input, acceptanceRate, accuracy, drift, status: drift !== undefined && drift >= 0.25 ? "DEGRADED" as const : accuracy !== undefined && accuracy < 0.65 ? "REVIEW" as const : "HEALTHY" as const };
}
