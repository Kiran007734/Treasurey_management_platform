import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { contentHash, createSignedStorageToken, validateFile, verifySignedStorageToken } from "@/server/storage/storage.service";
import { createPresignedS3Request } from "@/server/storage/s3.service";
import { buildNotification, nextDigestAt } from "@/server/notifications/notification.service";
import { renderNotificationTemplate } from "@/server/notifications/templates";
import { createJob, markJobFailed, markJobProcessing, markJobSucceeded } from "@/server/jobs/job.service";
import { signWebhook, verifyWebhookSignature, webhookEventForAudit } from "@/server/webhooks/webhook.service";
import { decryptValue, encryptValue, rotateValue } from "@/server/security/encryption.service";
import { chainAuditEntries, verifyAuditChain, auditEntryHash } from "@/server/security/audit-integrity.service";
import { detectThreats } from "@/server/security/threat-detection.service";
import { backupChecksum, backupPlans, verifyBackup } from "@/server/security/backup.service";
import { suggestCategories } from "@/server/ai/categorization.service";
import { matchBankLine } from "@/server/ai/reconciliation.service";
import { buildForecastCurve, forecastBudgetRisk } from "@/server/ai/forecasting.service";
import { modelQuality } from "@/server/ai/model-monitoring.service";
import { tenantSafeVectorSearch } from "@/server/ai/vector-search.service";
import { dueTasks, taskScheduledFor } from "@/server/jobs/scheduler.service";
import { authorizeWorkerHeaders } from "@/server/jobs/worker-auth.service";
import { hasSensitiveIntegrationConfiguration, pendingIntegrationConnectionState, redactIntegrationConfig } from "@/server/integrations/integration.service";
import { resolveRuntimeSecret } from "@/server/security/runtime-secrets";
import { applicationBaseUrl } from "@/server/config/env";
import { complianceControls } from "@/server/security/compliance.service";

const require = createRequire(import.meta.url);

const context = { organizationId: "11111111-1111-1111-1111-111111111111", userId: "22222222-2222-2222-2222-222222222222", role: "TREASURER" };

test("storage validates files, hashes content, and signs tenant-bound downloads", () => {
  assert.equal(validateFile({ fileName: "receipt.pdf", mimeType: "application/pdf", fileSize: 100 }).fileName, "receipt.pdf");
  assert.equal(contentHash("flow"), "3b21278178ed3463f3bde3a35f088caf6d99ff1b2f647d9a0c2b8de599ec3dc6");
  const key = "organizations/11111111-1111-1111-1111-111111111111/documents/22222222-2222-2222-2222-222222222222/v1/receipt.pdf";
  const token = createSignedStorageToken({ storageKey: key, organizationId: context.organizationId, userId: context.userId, expiresAt: 2000 }, "secret");
  assert.equal(verifySignedStorageToken({ token, storageKey: key, organizationId: context.organizationId, userId: context.userId, secret: "secret", now: 1000 }), true);
  assert.throws(() => verifySignedStorageToken({ token, storageKey: key, organizationId: "33333333-3333-3333-3333-333333333333", userId: context.userId, secret: "secret", now: 1000 }), /invalid/);
});

test("S3-compatible upload signatures bind the object key and content type", () => {
  const input = { configuration: { endpoint: "https://storage.example.test", region: "ap-south-1", bucket: "flow-documents", accessKeyId: "FLOWACCESS", secretAccessKey: "secret" }, method: "PUT" as const, storageKey: "organizations/org/documents/doc/v1/receipt.pdf", contentType: "application/pdf", now: new Date("2026-08-11T00:00:00.000Z") };
  const first = createPresignedS3Request(input);
  const second = createPresignedS3Request(input);
  assert.equal(first.url, second.url);
  assert.match(first.url, /flow-documents\/organizations\/org\/documents\/doc\/v1\/receipt\.pdf/);
  assert.match(first.url, /X-Amz-Algorithm=AWS4-HMAC-SHA256/);
  assert.deepEqual(first.headers, { "content-type": "application/pdf" });
  const checksummed = createPresignedS3Request({ ...input, checksumSha256: "a".repeat(64) });
  assert.equal(checksummed.headers["x-amz-meta-sha256"], "a".repeat(64));
  assert.match(checksummed.url, /X-Amz-SignedHeaders=content-type%3Bhost%3Bx-amz-meta-sha256/);
});

test("ExcelJS uses the supported UUID API for extended conditional formatting", () => {
  const uuid = require("uuid") as { v4?: () => string };
  assert.equal(typeof uuid.v4, "function");
  const CfRuleExtXform = require("exceljs/lib/xlsx/xform/sheet/cf-ext/cf-rule-ext-xform");
  const model: { type: string; custom: boolean; x14Id?: string } = { type: "iconSet", custom: true };
  new CfRuleExtXform().prepare(model);
  assert.ok(model.x14Id);
  assert.match(model.x14Id, /^\{[0-9A-F-]{36}\}$/);
});

test("ExcelJS archive overrides produce a valid workbook", async () => {
  const ExcelJS = require("exceljs") as { Workbook: new () => { addWorksheet: (name: string) => { addRow: (values: string[]) => void }; xlsx: { writeBuffer: () => Promise<ArrayBuffer> } } };
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("Probe").addRow(["FLOW", "archive chain"]);
  const buffer = await workbook.xlsx.writeBuffer();
  assert.ok(buffer.byteLength > 1_000);
});

test("notification templates and digest scheduling are deterministic", () => {
  const notification = buildNotification(context, { organizationId: context.organizationId, userId: context.userId, category: "DOCUMENT", title: "Receipt scanned", message: "Receipt is ready", priority: "MEDIUM" });
  assert.equal(notification.organizationId, context.organizationId);
  assert.match(renderNotificationTemplate("DOCUMENT_SCANNED", { fileName: "receipt.pdf" }).title, /Document/);
  const digest = nextDigestAt("DAILY", new Date("2026-08-11T10:00:00Z"));
  assert.equal(digest.getUTCHours(), 9);
  assert.equal(digest.getUTCMinutes(), 0);
  assert.ok(digest > new Date("2026-08-11T10:00:00Z"));
});

test("jobs transition through retry and success states", () => {
  const queued = createJob({ type: "OCR", organizationId: context.organizationId, payload: { documentId: "doc-1" }, maxAttempts: 2 }, "job-1");
  const processing = markJobProcessing(queued, new Date(1000));
  const retrying = markJobFailed(processing, "temporary", new Date(1000));
  assert.equal(retrying.status, "RETRYING");
  const succeeded = markJobSucceeded(markJobProcessing(retrying, new Date(2000)), { extracted: true }, new Date(3000));
  assert.equal(succeeded.status, "SUCCEEDED");
});

test("webhooks reject replay and tampering", () => {
  const payload = { id: "tx-1", amount: "100.00" };
  const signature = signWebhook("secret", "transaction.created", 1000, payload);
  assert.equal(verifyWebhookSignature({ secret: "secret", event: "transaction.created", timestamp: 1000, payload, signature, now: 1000 }), true);
  assert.throws(() => verifyWebhookSignature({ secret: "secret", event: "transaction.created", timestamp: 1000, payload, signature, now: 400_001 }), /replay/);
  assert.equal(webhookEventForAudit({ resourceType: "TRANSACTION", action: "TRANSACTION_APPROVED" }), "transaction.approved");
});

test("encryption supports authenticated decryption and key rotation", () => {
  const encrypted = encryptValue("private-value", "old-key");
  assert.equal(decryptValue(encrypted, "old-key"), "private-value");
  const rotated = rotateValue(encrypted, "old-key", "new-key", 2);
  assert.equal(rotated.version, 2);
  assert.equal(decryptValue(rotated, "new-key"), "private-value");
  assert.throws(() => decryptValue(rotated, "wrong-key"));
});

test("audit chains, threat signals, and backup checks are verifiable", () => {
  const entries = chainAuditEntries([{ id: "1", organizationId: context.organizationId, action: "CREATE", resourceId: "doc-1", createdAt: new Date("2026-08-11T00:00:00.000Z") }, { id: "2", organizationId: context.organizationId, action: "VIEW", resourceId: "doc-1", createdAt: new Date("2026-08-11T00:01:00.000Z") }]);
  assert.equal(verifyAuditChain(entries), true);
  const base = { id: "test", organizationId: context.organizationId, action: "CREATE", resourceId: "doc", createdAt: new Date() };
  assert.equal(auditEntryHash({ ...base, metadata: { z: 1, a: { b: 2, a: 1 } } }),
    auditEntryHash({ ...base, metadata: { a: { a: 1, b: 2 }, z: 1 } }));
  assert.equal(verifyAuditChain([entries[0], { ...entries[1], previousHash: "changed" }]), false);
  assert.equal(detectThreats({ failedMfa: 5 })[0]?.severity, "CRITICAL");
  const checksum = backupChecksum("backup");
  assert.equal(verifyBackup({ content: "backup", expectedChecksum: checksum, encrypted: true }), true);
  assert.equal(backupPlans.every((plan) => plan.verificationStatus === "NOT_VERIFIED"), true);
  const controls = complianceControls({ mfaCoverage: null, auditCoverage: null, encryptedBackups: false, tenantIsolation: true, retentionDays: null });
  assert.equal(controls.find((control) => control.id === "access-mfa")?.status, "REVIEW");
  assert.equal(controls.find((control) => control.id === "backup-encryption")?.status, "MISSING");
});

test("AI suggestions and reconciliation remain explainable", () => {
  assert.equal(suggestCategories({ description: "Uber travel to event" }).suggestedCategory, "Travel");
  const matches = matchBankLine({ id: "bank-1", amount: "100.00", date: new Date("2026-08-10"), reference: "REF-1", merchant: "FLOW", description: "Campus supplies" }, [{ transactionId: "tx-1", amount: "100.00", date: new Date("2026-08-10"), reference: "REF-1", merchant: "FLOW", description: "Campus supplies" }]);
  assert.equal(matches[0]?.matchType, "EXACT");
});

test("forecasting, model monitoring, and vector retrieval remain tenant safe", () => {
  const forecast = buildForecastCurve({ currentBalance: "100.00", cashFlow: [{ date: "2026-08-10", net: "-2.00", netMinor: -200n }, { date: "2026-08-11", net: "4.00", netMinor: 400n }], days: 7 });
  assert.equal(forecast.points.length, 7);
  assert.equal(forecast.scenarios[1]?.scenario, "EXPECTED");
  assert.equal(forecastBudgetRisk({ allocatedMinor: 10_000n, spentMinor: 9_500n, dailySpendMinor: 100n, daysRemaining: 10 }).risk, "HIGH");
  assert.equal(modelQuality({ modelVersion: "v1", predictionCount: 10, acceptedCount: 8, correctCount: 8 }).status, "HEALTHY");
  const records = tenantSafeVectorSearch({ organizationId: context.organizationId, queryEmbedding: [1, 0], records: [{ id: "same", organizationId: context.organizationId, embedding: [1, 0], metadata: {} }, { id: "other", organizationId: "33333333-3333-3333-3333-333333333333", embedding: [1, 0], metadata: {} }] });
  assert.deepEqual(records.map((record) => record.id), ["same"]);
});

test("scheduler windows and worker authentication are deterministic", () => {
  const now = new Date("2026-08-11T03:00:00.000Z");
  assert.ok(dueTasks(now).some((task) => task.task === "DAILY_SNAPSHOT"));
  assert.equal(taskScheduledFor("DAILY_SNAPSHOT", now).toISOString(), "2026-08-11T02:00:00.000Z");
  const original = process.env.FLOW_WORKER_SECRET;
  process.env.FLOW_WORKER_SECRET = "worker-secret";
  assert.equal(authorizeWorkerHeaders(new Headers({ "x-flow-worker-secret": "worker-secret" })), true);
  assert.equal(authorizeWorkerHeaders(new Headers({ "x-flow-worker-secret": "wrong" })), false);
  if (original === undefined) delete process.env.FLOW_WORKER_SECRET;
  else process.env.FLOW_WORKER_SECRET = original;
});

test("unverified integrations stay pending and configuration never exposes secret-shaped fields", () => {
  const configuration = { endpoint: "https://provider.example.test", nested: { apiKey: "private", publicLabel: "FLOW" }, callbacks: [{ webhookSecret: "private" }] };
  assert.equal(hasSensitiveIntegrationConfiguration(configuration), true);
  assert.deepEqual(redactIntegrationConfig(configuration), { endpoint: "https://provider.example.test", nested: { apiKey: "[redacted]", publicLabel: "FLOW" }, callbacks: [{ webhookSecret: "[redacted]" }] });
  assert.equal(pendingIntegrationConnectionState(true).status, "CONNECTING");
  assert.match(pendingIntegrationConnectionState(true).lastError, /not validated/);
  assert.match(pendingIntegrationConnectionState(false).lastError, /required/);
});

test("production runtime configuration never uses development fallbacks", () => {
  assert.equal(resolveRuntimeSecret({ name: "TEST_SECRET", value: "configured", developmentFallback: "development", environment: "production" }), "configured");
  assert.equal(resolveRuntimeSecret({ name: "TEST_SECRET", developmentFallback: "development", environment: "development" }), "development");
  assert.throws(() => resolveRuntimeSecret({ name: "TEST_SECRET", developmentFallback: "development", environment: "production" }), /TEST_SECRET must be configured/);
  assert.equal(applicationBaseUrl({ NEXT_PUBLIC_APP_URL: "https://flow.example.test/" }, "production"), "https://flow.example.test");
  assert.equal(applicationBaseUrl({}, "development"), "http://localhost:3000");
  assert.throws(() => applicationBaseUrl({}, "production"), /NEXT_PUBLIC_APP_URL must be configured/);
});
