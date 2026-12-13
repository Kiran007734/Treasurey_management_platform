import { type NextRequest, NextResponse } from "next/server";
import { toMinorUnits } from "@/server/treasury/money";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail } from "@/server/api/response";
import { writeAuditLog } from "@/server/audit/audit.service";
import { aggregateTransactions, minorToDecimal, toDisplayCurrency } from "@/server/reports/analytics.service";
import {
  createCsvExport,
  createExcelExport,
  createPdfExport,
} from "@/server/reports/export.service";
import { loadReportDataset } from "@/server/reports/report-data.service";

const exportInput = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  format: z.enum(["csv", "xlsx", "pdf"]),
  title: z.string().trim().min(3).max(120).default("FLOW financial report"),
  reason: z.string().trim().min(3).max(500),
});

function responseBody(bytes: Uint8Array) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, {
      permission: "reports:export",
      stepUpAction: "reports:export",
    });
    const parsed = exportInput.safeParse(await request.json());
    if (
      !parsed.success ||
      (parsed.data.from && parsed.data.to && parsed.data.from > parsed.data.to)
    )
      return fail(new Error("Export details are invalid."), 422);
    const dataset = await loadReportDataset(context);
    const { from, to } = parsed.data;
    const rows = dataset.transactions.filter((t) => {
      const day = t.transactionDate.toISOString().slice(0, 10);
      return (!from || day >= from) && (!to || day <= to);
    });
    const aggregate = aggregateTransactions(rows);
    const payload = {
      organizationName: context.organizationName,
      title: parsed.data.title,
      generatedAt: new Date(),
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
        Amount:
          (transaction.contra ? "-" : "") +
          minorToDecimal(toMinorUnits(transaction.amount)),
        Event: transaction.eventName ?? "",
      })),
    };
    await writeAuditLog(context, {
      resourceType: "SYSTEM",
      resourceId: `export:${parsed.data.format}`,
      action: "REPORT_EXPORTED",
      metadata: {
        from,
        to,
        format: parsed.data.format,
        reason: parsed.data.reason,
        transactionCount: payload.rows.length,
      },
    });
    const filename = `flow-report-${new Date().toISOString().slice(0, 10)}`;
    if (parsed.data.format === "csv")
      return new NextResponse(createCsvExport(payload), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="${filename}.csv"`,
        },
      });
    if (parsed.data.format === "xlsx")
      return new NextResponse(responseBody(await createExcelExport(payload)), {
        headers: {
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition": `attachment; filename="${filename}.xlsx"`,
        },
      });
    return new NextResponse(responseBody(await createPdfExport(payload)), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${filename}.pdf"`,
      },
    });
  } catch (error) {
    return fail(error, 400);
  }
}
