import {storageFetch} from "@/server/monitoring/signals";
import "server-only";
import { toMinorUnits } from "@/server/treasury/money";
import {
  aggregateTransactions,
  minorToDecimal,
  toDisplayCurrency,
} from "@/server/reports/analytics.service";
import {
  createCsvExport,
  createExcelExport,
  createPdfExport,
} from "@/server/reports/export.service";
import type { ReportExportPayload } from "@/server/reports/types";
import { createPresignedS3Request, type S3Configuration } from "@/server/storage/s3.service";
import type { AwaitedReportDataset } from "./export-pipeline.types";

export type QueuedExportRequest = {
  from?: string;
  to?: string;
  format: "csv" | "xlsx" | "pdf";
  title: string;
  reason: string;
  requestedBy: string;
  reportType:
    | "CASH_FLOW"
    | "BUDGET_UTILIZATION"
    | "TRANSACTION_REGISTER"
    | "AUDIT_TRAIL"
    | "EVENT_SETTLEMENT"
    | "MONTHLY_CLOSE";
};

export function buildExportPayload(
  dataset: AwaitedReportDataset,
  organizationName: string,
  input: Pick<QueuedExportRequest, "title" | "from" | "to"> & { watermarkText?: string },
): ReportExportPayload {
  const rows = dataset.transactions.filter((t) => {
    const day = t.transactionDate.toISOString().slice(0, 10);
    return (!input.from || day >= input.from) && (!input.to || day <= input.to);
  });
  const aggregate = aggregateTransactions(rows);
  return {
    organizationName,
    title: input.title,
    generatedAt: new Date(),
    watermarkText: input.watermarkText,
    narrative: `This tenant-scoped export includes ${aggregate.settledCount} settled transactions and a net cash flow of ${toDisplayCurrency(aggregate.netMinor)}.`,
    summary: [
      { label: "Income", value: toDisplayCurrency(aggregate.incomeMinor) },
      { label: "Expenses", value: toDisplayCurrency(aggregate.expenseMinor) },
      { label: "Net cash flow", value: toDisplayCurrency(aggregate.netMinor) },
      { label: "Transactions", value: String(aggregate.settledCount) },
    ],
    rows: rows.map((transaction) => ({
      Date: transaction.transactionDate.toISOString().slice(0, 10),
      Reference: transaction.referenceNumber,
      Description: transaction.description,
      Category: transaction.category,
      Type: transaction.type,
      Status: transaction.status,
      Amount: (transaction.contra ? "-" : "") + minorToDecimal(toMinorUnits(transaction.amount)),
      Event: transaction.eventName ?? "",
    })),
  };
}

export async function renderExport(
  format: QueuedExportRequest["format"],
  payload: ReportExportPayload,
) {
  if (format === "csv")
    return {
      bytes: new TextEncoder().encode(createCsvExport(payload)),
      contentType: "text/csv; charset=utf-8",
      extension: "csv",
    };
  if (format === "xlsx")
    return {
      bytes: await createExcelExport(payload),
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
    };
  return {
    bytes: await createPdfExport(payload),
    contentType: "application/pdf",
    extension: "pdf",
  };
}

export async function storeGeneratedExport(
  configuration: S3Configuration,
  input: {
    organizationId: string;
    reportId: string;
    format: QueuedExportRequest["format"];
    bytes: Uint8Array;
    contentType: string;
    extension: string;
  },
) {
  const storageKey = `organizations/${input.organizationId}/exports/${input.reportId}/report.${input.extension}`;
  const request = createPresignedS3Request({
    configuration,
    method: "PUT",
    storageKey,
    contentType: input.contentType,
    checksumSha256: undefined,
    expiresInSeconds: 900,
  });
  const body = input.bytes.buffer.slice(
    input.bytes.byteOffset,
    input.bytes.byteOffset + input.bytes.byteLength,
  ) as ArrayBuffer;
  const response = await storageFetch(request.url, { method: "PUT", redirect: "error", signal: AbortSignal.timeout(20_000), headers: request.headers, body });
  if (!response.ok) throw new Error("Object storage rejected the generated export.");
  return { storageKey, fileUrl: `s3://${configuration.bucket}/${storageKey}` };
}
