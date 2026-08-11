import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { detectTransactionAnomalies } from "@/server/ai/anomaly.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "reports:view" });
    const dataset = await loadReportDataset(context);
    return ok({ organizationId: context.organizationId, generatedAt: new Date().toISOString(), insights: detectTransactionAnomalies(dataset.transactions) });
  } catch (error) { return fail(error, 400); }
}
