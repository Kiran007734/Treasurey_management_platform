import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { modelQuality } from "@/server/ai/model-monitoring.service";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

type InsightRow = { modelVersion: string; acceptedAt?: Date | null; dismissedAt?: Date | null };

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "audit:view" });
    const insights = await withDb((db) => delegate(db, "aIInsight").findMany({ where: { organizationId: context.organizationId }, select: { modelVersion: true, acceptedAt: true, dismissedAt: true }, take: 5_000 })) as InsightRow[];
    const versions = [...new Set(insights.map((item) => item.modelVersion))];
    return ok(versions.map((modelVersion) => {
      const samples = insights.filter((item) => item.modelVersion === modelVersion);
      return modelQuality({ modelVersion, predictionCount: samples.length, acceptedCount: samples.filter((item) => item.acceptedAt).length, correctCount: samples.filter((item) => item.acceptedAt).length + samples.filter((item) => item.dismissedAt).length ? samples.filter((item) => item.acceptedAt).length : undefined });
    }));
  } catch (error) {
    return fail(error, 400);
  }
}
