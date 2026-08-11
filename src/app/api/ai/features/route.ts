import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { buildOrganizationFeatures } from "@/server/ai/feature-store.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const dataset = await loadReportDataset(context);
    const features = buildOrganizationFeatures(dataset.transactions);
    const serialized = { ...features, totalMovementMinor: features.totalMovementMinor.toString(), averageTransactionMinor: features.averageTransactionMinor.toString() };
    const featureDate = new Date();
    featureDate.setUTCHours(0, 0, 0, 0);
    await withDb(async (db) => {
      const snapshots = delegate(db, "featureSnapshot");
      const existing = await snapshots.findFirst({ where: { organizationId: context.organizationId, featureDate, featureVersion: features.featureVersion } });
      if (existing) return snapshots.update({ where: { id: (existing as { id: string }).id }, data: { features: serialized } });
      return snapshots.create({ data: { organizationId: context.organizationId, featureDate, features: serialized, featureVersion: features.featureVersion } });
    });
    return ok({ organizationId: context.organizationId, features: serialized });
  } catch (error) { return fail(error, 400); }
}
