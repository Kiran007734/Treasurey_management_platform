export type VectorRecord = { id: string; organizationId: string; embedding: readonly number[]; metadata: Record<string, unknown> };

function cosine(left: readonly number[], right: readonly number[]) {
  if (left.length !== right.length || !left.length) return 0;
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftMagnitude += left[index] * left[index];
    rightMagnitude += right[index] * right[index];
  }
  return leftMagnitude && rightMagnitude ? dot / Math.sqrt(leftMagnitude * rightMagnitude) : 0;
}

/** Provider-neutral retrieval primitive. Callers must always provide the active tenant id. */
export function tenantSafeVectorSearch(input: { organizationId: string; queryEmbedding: readonly number[]; records: readonly VectorRecord[]; limit?: number }) {
  return input.records.filter((record) => record.organizationId === input.organizationId).map((record) => ({ ...record, score: cosine(input.queryEmbedding, record.embedding) })).filter((record) => record.score > 0).sort((left, right) => right.score - left.score).slice(0, Math.max(1, Math.min(50, input.limit ?? 10)));
}
