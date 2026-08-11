import type { DashboardSnapshotInput } from "./types";

export function buildDashboardSnapshot(input: DashboardSnapshotInput) {
  return { organizationId: input.organizationId, snapshotDate: new Date(Date.UTC(input.generatedAt.getUTCFullYear(), input.generatedAt.getUTCMonth(), input.generatedAt.getUTCDate())), metrics: input.metrics, createdAt: input.generatedAt };
}
