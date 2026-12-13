import { allowedWebhook } from "@/server/webhooks/destination";
import "server-only";
import { assertDocumentJobReady, scanDisposition } from "@/server/documents/receipt-pipeline.service";

import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { decryptValue } from "@/server/security/encryption.service";
import { emailTemplate, type EmailTemplateKey } from "@/server/notifications/email.service";
import { sendQueuedEmail } from "@/server/notifications/email-transport";
import { signWebhook, webhookRetryDelay } from "@/server/webhooks/webhook.service";
import { logger } from "@/server/logger/logger";
import { jobRetryDelay } from "./job.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { buildExportPayload, renderExport, storeGeneratedExport, type QueuedExportRequest } from "@/server/reports/export-pipeline.service";
import { s3ConfigurationFromEnvironment } from "@/server/storage/s3.service";
import { persistNotification } from "@/server/notifications/persistence.service";
import { nextScheduledRun } from "@/server/reports/scheduled-report.service";
import { integrationEncryptionKey } from "@/server/security/runtime-secrets";
import { applicationBaseUrl } from "@/server/config/env";
import { executeScheduledMaintenance } from "./scheduled-handlers";

type JobStatus = "QUEUED" | "PROCESSING" | "SUCCEEDED" | "FAILED" | "RETRYING" | "DEAD" | "CANCELLED";
type JobRow = { id: string; organizationId?: string | null; type: string; status: JobStatus; payload: unknown; attempts: number; maxAttempts: number };
type RecordValue = Record<string, unknown>;

class DeliveryFailure extends Error {
  constructor(message: string, readonly retryAt: Date | null) {
    super(message);
  }
}

function record(value: unknown): RecordValue {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
}

function text(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function workerEncryptionKey() {
  return integrationEncryptionKey();
}

async function updateScheduledRun(job: JobRow, status: JobStatus) {
  const schedulerRunId = text(record(job.payload).schedulerRunId);
  if (!schedulerRunId) return;
  await withDb((db) => delegate(db, "schedulerRun").updateMany!({ where: { id: schedulerRunId, jobId: job.id, organizationId: job.organizationId }, data: { status } }));
}

export async function claimNextJob(now = new Date()): Promise<JobRow | null> {
  return withDbTransaction(async (db) => {
    const jobs = delegate(db, "job");
    const candidate = await jobs.findFirst({ where: { status: { in: ["QUEUED", "RETRYING"] }, availableAt: { lte: now } }, orderBy: [{ priority: "desc" }, { availableAt: "asc" }, { createdAt: "asc" }] });
    if (!candidate || !jobs.updateMany) return null;
    const row = candidate as JobRow;
    const claimed = await jobs.updateMany({ where: { id: row.id, status: row.status, attempts: row.attempts, availableAt: { lte: now } }, data: { status: "PROCESSING", attempts: { increment: 1 }, startedAt: now, lastError: null } });
    if (!claimed.count) return null;
    return { ...row, status: "PROCESSING", attempts: row.attempts + 1 };
  });
}

async function processEmail(job: JobRow) {
  const payload = record(job.payload);
  const id = text(payload.emailQueueId);
  if (!id) throw new Error("Email job is missing emailQueueId.");
  const row = await withDb((db) => delegate(db, "emailQueue").findFirst({ where: { id, organizationId: job.organizationId ?? null } })) as { id: string; email: string; template: string; payload: unknown; attempts: number; maxAttempts: number; status: string } | null;
  if (!row) throw new Error("Queued email was not found.");
  if (row.status === "SENT" || row.status === "DELIVERED") return { emailQueueId: id, status: row.status };
  if (!["QUEUED", "RETRYING"].includes(row.status) || row.attempts >= row.maxAttempts) throw new Error("Queued email is unavailable for delivery.");
  const claimed = await withDb(db => delegate(db, "emailQueue").updateMany!({
    where: { id, attempts: row.attempts, status: row.status, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }] },
    data: { status: "PROCESSING", attempts: { increment: 1 } },
  }));
  if (!claimed.count) throw new Error("Queued email is already claimed or scheduled for a later retry.");
  try {
    const input = record(row.payload);
    const rendered = emailTemplate(row.template as EmailTemplateKey, { organizationName: text(input.organizationName) ?? "FLOW", recipientName: text(input.recipientName), title: text(input.title) ?? "FLOW notification", body: text(input.body) ?? "You have a new FLOW update.", actionUrl: text(input.actionUrl) }, applicationBaseUrl());
    const { providerId } = await sendQueuedEmail({ queueId: id, to: row.email, subject: rendered.subject, html: rendered.html, from: process.env.RESEND_FROM_EMAIL });
    await withDb((db) => delegate(db, "emailQueue").update({ where: { id }, data: { status: "SENT", sentAt: new Date(), providerId, lastError: null } }));
    return { emailQueueId: id, status: "SENT", providerId };
  } catch {
    const message = "Email delivery failed.";
    const terminal = row.attempts + 1 >= row.maxAttempts || job.attempts >= job.maxAttempts;
    const retryAt = terminal ? null : new Date(Date.now() + jobRetryDelay(row.attempts + 1));
    await withDb((db) => delegate(db, "emailQueue").update({ where: { id }, data: { status: terminal ? "DEAD" : "RETRYING", lastError: message, failedAt: terminal ? new Date() : null, nextAttemptAt: retryAt } }));
    throw new DeliveryFailure(message, retryAt);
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
  const storageKey = text(payload.storageKey);
  if (!documentId || !job.organizationId || !storageKey) throw new Error("Incomplete document reference.");
  const scope = { id: documentId, organizationId: job.organizationId, storageKey, deletedAt: null };
  const document = await withDb(db => delegate(db, "document").findFirst({
    where: scope, select: { status: true },
  })) as { status: string } | null;
  if (!document) throw new Error("Document unavailable for processing.");
  assertDocumentJobReady(job.type, document.status);
  if (job.type === "VIRUS_SCAN") {
    const scanner = process.env.CLAMAV_URL;
    if (!scanner) {
      await updateDocumentMetadata(documentId, { scanner: "not_configured", status: "AWAITING_SCANNER", processedAt: new Date().toISOString() });
      return { documentId, status: "AWAITING_SCANNER" };
    }
    const response = await fetch(scanner.replace(/\/$/, "") + "/scan", { method: "POST", signal: AbortSignal.timeout(15_000), redirect: "error", headers: { "content-type": "application/json" }, body: JSON.stringify({ organizationId: job.organizationId, documentId, storageKey: payload.storageKey }) });
    if (!response.ok) throw new Error("Virus scanner rejected the document.");
    const result = record(await response.json().catch(() => ({})));
    const status = scanDisposition(result);
    await withDb(db => delegate(db, "document").update({
      where: { ...scope, status: "SCANNING" }, data: { status },
    }));
    await updateDocumentMetadata(documentId, { scanner: "clamav", status });
    return { documentId, status };
  }
  if (job.type === "OCR") {
    const provider = process.env.OCR_PROVIDER_URL;
    if (!provider) return updateDocumentMetadata(documentId, { ocr: "not_configured", status: "OCR_QUEUED" });
    const response = await fetch(provider, { method: "POST", signal: AbortSignal.timeout(15_000), redirect: "error", headers: { "content-type": "application/json", ...(process.env.OCR_PROVIDER_TOKEN ? { authorization: "Bearer " + process.env.OCR_PROVIDER_TOKEN } : {}) }, body: JSON.stringify({ organizationId: job.organizationId, documentId, storageKey: payload.storageKey }) });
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
  if (!delivery || !job.organizationId || delivery.organizationId !== job.organizationId) throw new Error("Webhook delivery was not found.");
  if (delivery.status === "DELIVERED") return { deliveryId, status: "DELIVERED" };
  const endpoint = await withDb((db) => delegate(db, "webhookEndpoint").findFirst({ where: { id: delivery.endpointId, organizationId: job.organizationId } })) as { url: string; secretCiphertext?: string | null; active: boolean } | null;
  if (!endpoint || !endpoint.active || !allowedWebhook(endpoint.url) || !endpoint.secretCiphertext) throw new Error("Webhook endpoint is unavailable.");
  const secret = decryptValue(JSON.parse(endpoint.secretCiphertext), workerEncryptionKey());
  const timestamp = Date.now();
  const signature = signWebhook(secret, delivery.eventType as never, timestamp, delivery.payload);
  try {
    const response = await fetch(endpoint.url, { method: "POST", signal: AbortSignal.timeout(15_000), redirect: "error", headers: { "content-type": "application/json", "x-flow-event": delivery.eventType, "x-flow-timestamp": String(timestamp), "x-flow-signature": signature }, body: JSON.stringify(delivery.payload) });
    await response.body?.cancel().catch(() => {});
    if (!response.ok) throw new Error("Webhook endpoint returned status " + response.status + ".");
    await withDb((db) => delegate(db, "webhookDelivery").update({ where: { id: deliveryId }, data: { signature, status: "DELIVERED", attempts: { increment: 1 }, deliveredAt: new Date(), lastError: null } }));
    return { deliveryId, status: "DELIVERED" };
  } catch {
    const message = "Webhook delivery failed.";
    const terminal = job.attempts >= job.maxAttempts;
    const retryAt = terminal ? null : new Date(Date.now() + webhookRetryDelay(job.attempts));
    await withDb((db) => delegate(db, "webhookDelivery").update({ where: { id: deliveryId }, data: { signature, status: terminal ? "FAILED" : "RETRYING", attempts: { increment: 1 }, nextAttemptAt: retryAt, lastError: message } }));
    throw new DeliveryFailure(message, retryAt);
  }
}

function exportRequest(payload: RecordValue): QueuedExportRequest & { recipients?: string[] } {
  const format = text(payload.format);
  const reportType = text(payload.reportType);
  const requestedBy = text(payload.requestedBy);
  const title = text(payload.title);
  const reason = text(payload.reason);
  if (!format || !["csv", "xlsx", "pdf"].includes(format) || !reportType || !requestedBy || !title || !reason) throw new Error("Export job payload is incomplete.");
  return { from:text(payload.from),to:text(payload.to), format: format as QueuedExportRequest["format"], reportType: reportType as QueuedExportRequest["reportType"], requestedBy, title, reason, recipients: Array.isArray(payload.recipients) ? payload.recipients.filter((item): item is string => typeof item === "string") : undefined };
}

async function processExportJob(job: JobRow) {
  if (!job.organizationId) throw new Error("Export jobs must be tenant-scoped.");
  const input = exportRequest(record(job.payload));
  const appUrl = input.recipients?.length ? applicationBaseUrl() : undefined;
  const configuration = s3ConfigurationFromEnvironment();
  if (!configuration) throw new Error("S3-compatible object storage is required for asynchronous exports.");
  const organization = await withDb((db) => delegate(db, "organization").findUnique({ where: { id: job.organizationId }, select: { name: true } })) as { name: string } | null;
  if (!organization) throw new Error("Organization was not found for export generation.");
  const reportId = input.recipients?.length ? crypto.randomUUID() : job.id;
  const previous=await withDb(db=>delegate(db,"reportExport").findFirst({where:{organizationId:job.organizationId,reportId,exportedBy:input.requestedBy},select:{id:true}})) as {id:string}|null;
  if(previous)return {reportId,reportExportId:previous.id,format:input.format,storageKey:"organizations/"+job.organizationId+"/exports/"+reportId+"/report."+input.format};
  const generatedAt = new Date();
  const watermarkText = `FLOW · ${organization.name} · ${input.requestedBy} · ${reportId} · ${generatedAt.toISOString()}`;
  const dataset = await loadReportDataset({ organizationId: job.organizationId, userId: input.requestedBy, role: "SYSTEM" });
  const payload = buildExportPayload(dataset, organization.name, { title: input.title, from:input.from,to:input.to,watermarkText });
  const rendered = await renderExport(input.format, payload);
  const storage = await storeGeneratedExport(configuration, { organizationId: job.organizationId, reportId, format: input.format, ...rendered });
  const reportExport = await withDbTransaction(async (db) => {
    await delegate(db, "report").create({ data: { id: reportId, organizationId: job.organizationId, name: input.title, reportType: input.reportType, generatedBy: input.requestedBy, parameters: { from:input.from,to:input.to,format: input.format, reason: input.reason, generatedByWorker: true } } });
    return delegate(db, "reportExport").create({ data: { organizationId: job.organizationId!, reportId, exportedBy: input.requestedBy, fileUrl: storage.fileUrl, reason: input.reason, watermarkId: reportId } });
  });
  await persistNotification({ organizationId: job.organizationId, userId: input.requestedBy }, { organizationId: job.organizationId, userId: input.requestedBy, category: "REPORT", title: "Export completed", message: `${input.title} is ready for secure download.`, channels: ["IN_APP", "EMAIL"], priority: "LOW", resourceId: reportId, href: "/dashboard/reports" });
  if (input.recipients?.length) {
    await withDbTransaction(async (db) => Promise.all(input.recipients!.map(async (email) => {
      const queued = await delegate(db, "emailQueue").create({ data: { organizationId: job.organizationId, email, template: "REPORT_READY", payload: { organizationName: organization.name, title: "Scheduled report ready", body: `${input.title} is ready in the secure FLOW workspace.`, actionUrl: `${appUrl}/dashboard/reports` }, status: "QUEUED", priority: "NORMAL" } }) as { id: string };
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
    const claimed = await delegate(db, "scheduledReport").updateMany!({ where: { id: schedule.id, isActive: true, nextRunAt: { lte: now } }, data: { lastRunAt: now, nextRunAt: nextScheduledRun(schedule.frequency, now) } });
    if (!claimed.count) return null;
    const exportJob = await delegate(db, "job").create({ data: { organizationId: job.organizationId, type: format === "pdf" ? "PDF" : format === "xlsx" ? "EXCEL" : "REPORT", status: "QUEUED", priority: "NORMAL", payload: { exportRequest: true, format, title: schedule.name, reason: "Scheduled report delivery", reportType: schedule.reportType, requestedBy: schedule.createdBy, recipients: schedule.recipients } } }) as { id: string };
    return exportJob.id;
  })));
  const exportJobs = jobs.filter((id) => id !== null);
  return { scheduledReports: exportJobs.length, exportJobs };
}

async function executeJob(job: JobRow) {
  const schedulerRunId = text(record(job.payload).schedulerRunId);
  if (schedulerRunId) {
    const run = await withDb(db => delegate(db, "schedulerRun").findFirst({ where: { id: schedulerRunId, jobId: job.id, organizationId: job.organizationId } })) as { task: string; scheduledFor: Date; organizationId: string } | null;
    if (!run) throw new Error("Invalid scheduler job assignment.");
    if (job.type !== "SCHEDULED_REPORT") return executeScheduledMaintenance(run.task, run.organizationId, run.scheduledFor);
  }
  if (["REPORT", "PDF", "EXCEL"].includes(job.type) && record(job.payload).exportRequest === true) return processExportJob(job);
  if (job.type === "EMAIL") return processEmail(job);
  if (job.type === "SCHEDULED_REPORT") return processScheduledReports(job);
  if (["VIRUS_SCAN", "OCR"].includes(job.type) || (job.type === "AI_ANALYSIS" && text(record(job.payload).documentId))) return processDocumentJob(job);
  if (job.type === "WEBHOOK") return processWebhook(job);
  throw new Error("No worker handler is configured for job type " + job.type + ".");
}

// Only repeat scheduled dispatches guarded by the persisted next-run timestamp.
async function recoverExpiredJobs() {
  const cutoff = new Date(Date.now() - 10 * 60_000);
  await withDbTransaction(async db => {
    const jobs = delegate(db, "job");
    const expired = await jobs.findMany({
      where: { status: "PROCESSING", updatedAt: { lt: cutoff } },
      orderBy: { updatedAt: "asc" }, take: 25,
    }) as JobRow[];
    for (const job of expired) {
      const retry = job.type === "SCHEDULED_REPORT" && job.attempts < job.maxAttempts;
      const status = retry ? "RETRYING" : "DEAD";
      const result = await jobs.updateMany!({
        where: { id: job.id, status: "PROCESSING", attempts: job.attempts, updatedAt: { lt: cutoff } },
        data: { status, availableAt: new Date(), completedAt: retry ? null : new Date(),
          lastError: retry ? "Executor lease expired" : "Executor interrupted. Review side effects before retrying." },
      });
      if (!result.count) continue;
      await delegate(db,"schedulerRun").updateMany!({where:{jobId:job.id,organizationId:job.organizationId},data:{status}});
      const emailId = text(record(job.payload).emailQueueId);
      if(job.type==="EMAIL" && emailId) {
        await delegate(db,"emailQueue").updateMany!({
          where:{id:emailId,organizationId:job.organizationId ?? null,status:"PROCESSING"},
          data:{status:"DEAD",failedAt:new Date(),lastError:"Delivery outcome unknown after interruption."}
        });
      }
    }
  });
}

export async function processNextJob(now = new Date()) {
  const job = await claimNextJob(now);
  if (!job) return null;
  const owner = {id:job.id, status:"PROCESSING", attempts:job.attempts};
  const renewal = setInterval(() => {
    void withDb(db => delegate(db,"job").updateMany!({where:owner,data:{updatedAt:new Date()}}))
      .catch(() => logger.error("job.renewal_failed",{jobId:job.id}));
  }, 60_000);
  try {
    await updateScheduledRun(job, "PROCESSING");
    const result = await executeJob(job);
    const stored = await withDb((db) => delegate(db, "job").update({ where: owner, data: { status: "SUCCEEDED", result, completedAt: new Date(), lastError: null } }));
    await updateScheduledRun(job, "SUCCEEDED");
    return { job: stored, result };
  } catch (error) {
    const message = error instanceof DeliveryFailure ? error.message : "Job failed.";
    const terminal = job.attempts >= job.maxAttempts || (error instanceof DeliveryFailure && error.retryAt === null);
    const retryAt = error instanceof DeliveryFailure ? error.retryAt : null;
    const stored = await withDb((db) => delegate(db, "job").update({ where: owner, data: { status: terminal ? "DEAD" : "RETRYING", lastError: message, availableAt: terminal ? now : retryAt ?? new Date(Date.now() + jobRetryDelay(job.attempts)), completedAt: terminal ? new Date() : null } }));
    await updateScheduledRun(job, terminal ? "DEAD" : "RETRYING");
    logger.error("job.failed", { jobId: job.id, organizationId: job.organizationId ?? undefined, jobType: job.type, attempts: job.attempts, terminal, error: message });
    return { job: stored, error: message };
  } finally {
    clearInterval(renewal);
  }
}

export async function processJobBatch(limit = 10) {
  await recoverExpiredJobs();
  const results = [];
  for (let index = 0; index < Math.max(1, Math.min(50, limit)); index += 1) {
    const result = await processNextJob();
    if (!result) break;
    results.push(result);
  }
  return results;
}
