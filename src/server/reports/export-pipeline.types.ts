import type { loadReportDataset } from "./report-data.service";

export type AwaitedReportDataset = Awaited<ReturnType<typeof loadReportDataset>>;
