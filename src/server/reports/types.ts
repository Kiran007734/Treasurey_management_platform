import type { MoneyInput } from "@/server/treasury/money";

export type ReportTransaction = {
  contra?: boolean;
  id: string;
  amount: MoneyInput;
  type: string;
  status: string;
  category: string;
  description: string;
  referenceNumber: string;
  transactionDate: Date;
  attachmentCount?: number;
  eventId?: string | null;
  eventName?: string | null;
  accountName?: string | null;
};

export type ReportDateRange = { start: Date; end: Date };
export type DashboardSnapshotInput = { organizationId: string; generatedAt: Date; metrics: Record<string, unknown> };
export type ExportFormat = "csv" | "xlsx" | "pdf";
export type ReportExportPayload = { organizationName: string; title: string; generatedAt: Date; summary: Array<{ label: string; value: string }>; rows: Array<Record<string, string | number | null | undefined>>; narrative?: string; watermarkText?: string };
