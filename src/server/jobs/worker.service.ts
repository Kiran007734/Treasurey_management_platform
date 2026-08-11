import "server-only";

import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { decryptValue } from "@/server/security/encryption.service";
import { emailTemplate, sendWithResend, type EmailTemplateKey } from "@/server/notifications/email.service";
import { signWebhook, webhookRetryDelay } from "@/server/webhooks/webhook.service";
import { logger } from "@/server/logger/logger";
import { jobRetryDelay } from "./job.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { buildExportPayload, renderExport, storeGeneratedExport, type QueuedExportRequest } from "@/server/reports/export-pipeline.service";
import { s3ConfigurationFromEnvironment } from "@/server/storage/s3.service";
import { persistNotification } from "@/server/notifications/persistence.service";
import { nextScheduledRun } from "@/server/reports/scheduled-report.service";

type JobStatus = "QUEUED" | "PROCESSING" | "SUCCEEDED" | "FAILED" | "RETRYING" | "DEAD" | "CANCELLED";
type JobRow = { id: string; organizationId?: string | null; type: string; status: JobStatus; payload: unknown; attempts: number; maxAttempts: number };
type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
}

function text(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function workerEncryptionKey() {
  const key = process.env.INTEGRATION_ENCRYPTION_KEY ?? process.env.NEXTAUTH_SECRET;
  if (!key && process.env.NODE_ENV === "production") throw new Error("INTEGRATION_ENCRYPTION_KEY is required for worker secret access.");
  return key ?? "development-integration-key";
}

async function updateScheduledRun(job: JobRow, status: JobStatus) {
  const schedulerRunId = text(record(job.payload).schedulerRunId);
  if (!schedulerRunId) return;
  await withDb((db) => delegate(db, "schedulerRun").update({ where: { id: schedulerRunId }, data: { status } }));
}

export async function claimNextJob(now = new Date()): Promise<JobRow | null> {
  return withDbTransaction(async (db) => {
    const jobs = delegate(db, "job");
    const candidate = await jobs.findFirst({ where: { status: { in: ["QUEUED", "RETRYING"] }, availableAt: { lte: now } }, orderBy: [{ priority: "desc" }, { availableAt: "asc" }, { createdAt: "asc" }] });
    if (!candidate || !jobs.updateMany) return null;
    const row = candidate as JobRow;
    const claimed = await jobs.updateMany({ where: { id: row.id, status: row.status }, data: { status: "PROCESSING", attempts: { increment: 1 }, startedAt: now, lastError: null } });
    if (!claimed.count) return null;
    return { ...row, status: "PROCESSING", attempts: row.attempts + 1 };
  });
}

async function processEmail(job: JobRow) {
  const payload = record(job.payload);
  const id = text(payload.emailQueueId);
  if (!id) throw new Error("Email job is missing emailQueueId.");
  const row = await withDb((db) => delegate(db, "emailQueue").findUnique({ where: { id } })) as { id: string; email: string; template: string; payload: unknown; attempts: number; maxAttempts: number; status: string } | null;
  if (!row) throw new Error("Queued email was not found.");
  if (row.status === "SENT" || row.status === "DELIVERED") return { emailQueueId: id, status: row.status };
  await withDb((db) => delegate(db, "emailQueue").update({ where: { id }, data: { status: "PROCESSING", attempts: { increment: 1 } } }));
  try {
    const input = record(row.payload);
    const rendered = emailTemplate(row.template as EmailTemplateKey, { organizationName: text(input.organizationName) ?? "FLOW", recipientName: text(input.recipientName), title: text(input.title) ?? "FLOW notification", body: text(input.body) ?? "You have a new FLOW update.", actionUrl: text(input.actionUrl) });
    const delivered = await sendWithResend({ to: row.email, subject: rendered.subject, html: rendered.html, from: process.env.RESEND_FROM_EMAIL });
    if (!delivered.delivered) throw new Error(delivered.reason ?? "Email provider is not configured.");
    await withDb((db) => delegate(db, "emailQueue").update({ where: { id }, data: { status: "SENT", sentAt: new Date(), deliveredAt: new Date(), providerId: delivered.providerId ?? null, lastError: null } }));
    return { emailQueueId: id, status: "SENT", providerId: delivered.providerId };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email delivery failed.";
    const terminal = row.attempts + 1 >= row.maxAttempts;
    await withDb((db) => delegate(db, "emailQueue").update({ where: { id }, data: { status: terminal ? "DEAD" : "RETRYING", lastError: message, failedAt: terminal ? new Date() : null, nextAttemptAt: terminal ? null : new Date(Date.now() + jobRetryDelay(row.attempts + 1)) } }));
    throw error;
  }
}

async function updateDocumentMetadata(documentId: string, patch: RecordValue) {
  const row = await withDb((db) => delegate(db, "document").findUnique({ where: { id: documentId } })) as { metadata?: unknown } | null;
  if (!row) throw new Error("Document was not found for processing.");
  return withDb((db) => delegate(db, "document").update({ where: { id: documentId }, data: { metadata: { ...record(row.metadata), processing: { ...record(record(row.metadata).processing), ...patch } } } }));
}

async function processDocumentJob(job: JobRow) {
  const payload = record(job.payload);
  const documentId = text(payload.documentId);
  if (!documentId) throw new Error("Document job is missing documentId.");
  if (job.type === "VIRUS_SCAN") {
    const scanner = process.env.CLAMAV_URL;
    if (!scanner) {
      await updateDocumentMetadata(documentId, { scanner: "not_configured", status: "AWAITING_SCANNER", processedAt: new Date().toISOString() });
      return { documentId, status: "AWAITING_SCANNER" };
    }
    const response = await fetch(scanner.replace(/\/$/, "") + "/scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ organizationId: job.organizationId, documentId, storageKey: payload.storageKey }) });
    if (!response.ok) throw new Error("Virus scanner rejected the document.");
    const result = record(await response.json().catch(() => ({})));
    if (result.infected === true) {
      await withDb((db) => delegate(db, "document").update({ where: { id: documentId }, data: { status: "QUARANTINED" } }));
      await updateDocumentMetadata(documentId, { scanner: "clamav", status: "QUARANTINED", result });
      return { documentId, status: "QUARANTINED" };
    }
    await withDb((db) => delegate(db, "document").update({ where: { id: documentId }, data: { status: "APPROVED" } }));
    await updateDocumentMetadata(documentId, { scanner: "clamav", status: "APPROVED", result });
    return { documentId, status: "APPROVED" };
  }
  if (job.type === "OCR") {
    const provider = process.env.OCR_PROVIDER_URL;
    if (!provider) return updateDocumentMetadata(documentId, { ocr: "not_configured", status: "OCR_QUEUED" });
    const response = await fetch(provider, { method: "POST", headers: { "content-type": "application/json", ...(process.env.OCR_PROVIDER_TOKEN ? { authorization: "Bearer " + process.env.OCR_PROVIDER_TOKEN } : {}) }, body: JSON.stringify({ organizationId: job.organizationId, documentId, storageKey: payload.storageKey }) });
    if (!response.ok) throw new Error("OCR provider rejected the document.");
    const extraction = await response.json();
    await updateDocumentMetadata(documentId, { ocr: "EXTRACTED", extraction, modelVersion: text(record(extraction).modelVersion) ?? "external" });
    return { documentId, status: "EXTRACTED" };
  }
  return updateDocumentMetadata(documentId, { ai: "QUEUED", queuedAt: new Date().toISOString() }).then(() => ({ documentId, status: "AI_QUEUED" }));
}

async function processWebhook(job: JobRow) {
  const payload = record(job.payload);
  const deliveryId = text(payload.deliveryId);
  if (!deliveryId) throw new Error("Webhook job is missing deliveryId.");
  const delivery = await withDb((db) => delegate(db, "webhookDelivery").findUnique({ where: { id: deliveryId } })) as { id: string; organizationId: string; endpointId: string; eventType: string; payload: unknown; attempts: number; status: string } | null;
  if (!delivery) throw new Error("Webhook delivery was not found.");
  const endpoint = await withDb((db) => delegate(db, "webhookEndpoint").findUnique({ where: { id: delivery.endpointId } })) as { url: string; secretCiphertext?: string | null; active: boolean } | null;
  if (!endpoint || !endpoint.active || !endpoint.secretCiphertext) throw new Error("Webhook endpoint is unavailable.");
  const secret = decryptValue(JSON.parse(endpoint.secretCiphertext), workerEncryptionKey());
  const timestamp = Date.now();
  const signature = signWebhook(secret, delivery.eventType as never, timestamp, delivery.payload);
  try {
    const response = await fetch(endpoint.url, { method: "POST", headers: { "content-type": "application/json", "x-flow-event": delivery.eventType, "x-flow-timestamp": String(timestamp), "x-flow-signature": signature }, body: JSON.stringify(delivery.payload) });
    if (!response.ok) throw new Error("Webhook endpoint returned status " + response.status + ".");
    await withDb((db) => delegate(db, "webhookDelivery").update({ where: { id: deliveryId }, data: { signature, status: "DELIVERED", attempts: { increment: 1 }, deliveredAt: new Date(), lastError: null } }));
    return { deliveryId, status: "DELIVERED" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook delivery failed.";
    const terminal = job.attempts >= job.maxAttempts;
    await withDb((db) => delegate(db, "webhookDelivery").update({ where: { id: deliveryId }, data: { signature, status: terminal ? "FAILED" : "RETRYING", attempts: { increment: 1 }, nextAttemptAt: terminal ? null : new Date(Date.now() + webhookRetryDelay(job.attempts)), lastError: message } }));
    throw error;
  }
}

function exportRequest(payload: RecordValue): QueuedExportRequest & { recipients?: string[] } {
  const format = text(payload.format);
  const reportType = text(payload.reportType);
  const requestedBy = text(payload.requestedBy);
  const title = text(payload.title);
  const reason = text(payload.reason);
  if (!format || !["csv", "xlsx", "pdf"].includes(format) || !reportType || !requestedBy || !title || !reason) throw new Error("Export job payload is incomplete.");
  return { format: format as QueuedExportRequest["format"], reportType: reportType as QueuedExportRequest["reportType"], requestedBy, title, reason, recipients: Array.isArray(payload.recipients) ? payload.recipients.filter((item): item is string => typeof item === "string") : undefined };
}

async function processExportJob(job: JobRow) {
  if (!job.organizationId) throw new Error("Export jobs must be tenant-scoped.");
  const input = exportRequest(record(job.payload));
  const configuration = s3ConfigurationFromEnvironment();
  if (!configuration) throw new Error("S3-compatible object storage is required for asynchronous exports.");
  const organization = await withDb((db) => delegate(db, "organization").findUnique({ where: { id: job.organizationId }, select: { name: true } })) as { name: string } | null;
  if (!organization) throw new Error("Organization was not found for export generation.");
  const reportId = crypto.randomUUID();
  const generatedAt = new Date();
  const watermarkText = `FLOW · ${organization.name} · ${input.requestedBy} · ${reportId} · ${generatedAt.toISOString()}`;
  const dataset = await loadReportDataset({ organizationId: job.organizationId, userId: input.requestedBy, role: "SYSTEM" });
  const payload = buildExportPayload(dataset, organization.name, { title: input.title, watermarkText });
  const rendered = await renderExport(input.format, payload);
  const storage = await storeGeneratedExport(configuration, { organizationId: job.organizationId, reportId, format: input.format, ...rendered });
  const reportExport = await withDbTransaction(async (db) => {
    await delegate(db, "report").create({ data: { id: reportId, organizationId: job.organizationId, name: input.title, reportType: input.reportType, generatedBy: input.requestedBy, parameters: { format: input.format, reason: input.reason, generatedByWorker: true } } });
    return delegate(db, "reportExport").create({ data: { organizationId: job.organizationId!, reportId, exportedBy: input.requestedBy, fileUrl: storage.fileUrl, reason: input.reason, watermarkId: reportId } });
  });
  await persistNotification({ organizationId: job.organizationId, userId: input.requestedBy }, { organizationId: job.organizationId, userId: input.requestedBy, category: "REPORT", title: "Export completed", message: `${input.title} is ready for secure download.`, channels: ["IN_APP", "EMAIL"], priority: "LOW", resourceId: reportId, href: "/reports" });
  if (input.recipients?.length) {
    await withDbTransaction(async (db) => Promise.all(input.recipients!.map(async (email) => {
      const queued = await delegate(db, "emailQueue").create({ data: { organizationId: job.organizationId, email, template: "REPORT_READY", payload: { organizationName: organization.name, title: "Scheduled report ready", body: `${input.title} is ready in the secure FLOW workspace.`, actionUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000") + "/reports" }, status: "QUEUED", priority: "NORMAL" } }) as { id: string };
      return delegate(db, "job").create({ data: { organizationId: job.organizationId, type: "EMAIL", status: "QUEUED", priority: "NORMAL", payload: { emailQueueId: queued.id } } });
    })));
  }
  return { reportId, reportExportId: (reportExport as { id: string }).id, storageKey: storage.storageKey, format: input.format };
}

async function processScheduledReports(job: JobRow) {
  if (!job.organizationId) throw new Error("Scheduled report jobs must be tenant-scoped.");
  const now = new Date();
  const schedules = await withDb((db) => delegate(db, "scheduledReport").findMany({ where: { organizationId: job.organizationId, isActive: true, nextRunAt: { lte: now } } })) as Array<{ id: string; name: string; reportType: QueuedExportRequest["reportType"]; format: "PDF" | "CSV" | "XLSX"; recipients: string[]; createdBy: string; frequency: "DAILY" | "WEEKLY" | "MONTHLY" | "SEMESTER" | "ANNUAL" }>;
  const jobs = await withDbTransaction(async (db) => Promise.all(schedules.map(async (schedule) => {
    const format = schedule.format === "PDF" ? "pdf" : schedule.format === "XLSX" ? "xlsx" : "csv";
    const exportJob = await delegate(db, "job").create({ data: { organizationId: job.organizationId, type: format === "pdf" ? "PDF" : format === "xlsx" ? "EXCEL" : "REPORT", status: "QUEUED", priority: "NORMAL", payload: { exportRequest: true, format, title: schedule.name, reason: "Scheduled report delivery", reportType: schedule.reportType, requestedBy: schedule.createdBy, recipients: schedule.recipients } } }) as { id: string };
    await delegate(db, "scheduledReport").update({ where: { id: schedule.id }, data: { lastRunAt: now, nextRunAt: nextScheduledRun(schedule.frequency, now) } });
    return exportJob.id;
  })));
  return { scheduledReports: schedules.length, exportJobs: jobs };
}

async function executeJob(job: JobRow) {
  if (["REPORT", "PDF", "EXCEL"].includes(job.type) && record(job.payload).exportRequest === true) return processExportJob(job);
  if (job.type === "EMAIL") return processEmail(job);
  if (job.type === "SCHEDULED_REPORT") return processScheduledReports(job);
  if (["VIRUS_SCAN", "OCR"].includes(job.type) || (job.type === "AI_ANALYSIS" && text(record(job.payload).documentId))) return processDocumentJob(job);
  if (job.type === "WEBHOOK") return processWebhook(job);
  return { handled: true, type: job.type, organizationId: job.organizationId ?? null };
}

export async function processNextJob(now = new Date()) {
  const job = await claimNextJob(now);
  if (!job) return null;
  await updateScheduledRun(job, "PROCESSING");
  try {
    const result = await executeJob(job);
    const stored = await withDb((db) => delegate(db, "job").update({ where: { id: job.id }, data: { status: "SUCCEEDED", result, completedAt: new Date(), lastError: null } }));
    await updateScheduledRun(job, "SUCCEEDED");
    return { job: stored, result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Job failed.";
    const terminal = job.attempts >= job.maxAttempts;
    const stored = await withDb((db) => delegate(db, "job").update({ where: { id: job.id }, data: { status: terminal ? "DEAD" : "RETRYING", lastError: message, availableAt: terminal ? now : new Date(now.getTime() + jobRetryDelay(job.attempts)), completedAt: terminal ? now : null } }));
    await updateScheduledRun(job, terminal ? "DEAD" : "RETRYING");
    logger.error("job.failed", { jobId: job.id, organizationId: job.organizationId ?? undefined, jobType: job.type, attempts: job.attempts, terminal, error: message });
    return { job: stored, error: message };
  }
}

export async function processJobBatch(limit = 10) {
  const results = [];
  for (let index = 0; index < Math.max(1, Math.min(50, limit)); index += 1) {
    const result = await processNextJob();
    if (!result) break;
    results.push(result);
  }
  return results;
}
