import "server-only";
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db/client";
import { approvalPlanForAmount } from "@/server/governance/approval.service";
import { budgetAlert } from "@/server/governance/budget-governance.service";
import { buildOrganizationFeatures } from "@/server/ai/feature-store.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { aggregateTransactions, minorToDecimal } from "@/server/reports/analytics.service";
import {
  createPresignedS3Request,
  s3ConfigurationFromEnvironment,
} from "@/server/storage/s3.service";

const day = 86_400_000;

async function verifyDatabaseBackup(db: PrismaClient, window: Date) {
  const snapshot = await db.backupSnapshot.findFirst({
    where: { scope: "DATABASE", status: { in: ["COMPLETED", "VERIFIED", "RESTORED"] } },
    orderBy: { createdAt: "desc" },
  });
  if (!snapshot || !snapshot.encrypted || snapshot.createdAt.getTime() < window.getTime() - day)
    throw new Error("A recent encrypted database backup is required.");
  if (snapshot.verifiedAt && snapshot.verifiedAt >= window && snapshot.status === "VERIFIED")
    return { verified: true };
  const configuration = s3ConfigurationFromEnvironment();
  if (!configuration) throw new Error("Backup verification requires configured object storage.");
  const request = createPresignedS3Request({
    configuration,
    method: "GET",
    storageKey: snapshot.storageKey,
  });
  const response = await fetch(request.url, {
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) throw new Error("Backup object is unavailable.");
  const hash = createHash("sha256");
  let bytes = 0;
  const reader = response.body.getReader();
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.length;
    hash.update(chunk.value);
  }
  if (!bytes || bytes !== snapshot.sizeBytes || hash.digest("hex") !== snapshot.checksum)
    throw new Error("Backup object failed integrity verification.");
  await db.backupSnapshot.update({
    where: { id: snapshot.id },
    data: { status: "VERIFIED", verifiedAt: new Date() },
  });
  return { verified: true };
}

// Expired signed links can be removed while retaining the object locator and export audit trail.
async function cleanExportLinks(db: PrismaClient, organizationId: string, now: Date) {
  const rows = await db.reportExport.findMany({
    where: { organizationId, fileUrl: { contains: "X-Amz-Signature=" } },
    select: { id: true, fileUrl: true },
  });
  let cleaned = 0;
  for (const row of rows) {
    const url = URL.parse(row.fileUrl);
    if (!url || !["http:", "https:"].includes(url.protocol)) continue;
    const date = url.searchParams
      .get("X-Amz-Date")
      ?.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z");
    const expiry = url.searchParams.get("X-Amz-Expires");
    if (!date || !expiry || !/^\d+$/.test(expiry)) continue;
    if (Date.parse(date) + Number(expiry) * 1000 <= now.getTime()) {
      const result = await db.reportExport.updateMany({
        where: { id: row.id, organizationId, fileUrl: row.fileUrl },
        data: { fileUrl: url.origin + url.pathname },
      });
      cleaned += result.count;
    }
  }
  return { cleaned };
}

export async function executeScheduledMaintenance(
  task: string,
  organizationId: string,
  window: Date,
) {
  const db = getDb() as unknown as PrismaClient;
  if (task === "BACKUP_VERIFY") return verifyDatabaseBackup(db, window);
  if (task === "EXPORT_CLEANUP") return cleanExportLinks(db, organizationId, window);
  if (task === "SESSION_CLEANUP") {
    return db.sessionRecord.updateMany({
      where: { organizationId, expiresAt: { lte: window }, revokedAt: null },
      data: { revokedAt: window },
    });
  }
  if (task === "DAILY_SNAPSHOT" || task === "WEEKLY_ANALYTICS") {
    const dataset = await loadReportDataset({
      organizationId,
      role: "SYSTEM",
      userId: "scheduler",
    });
    if (task === "DAILY_SNAPSHOT") {
      const totals = aggregateTransactions(dataset.transactions);
      const metrics = {
        income: totals.income,
        expense: totals.expense,
        currentBalance: minorToDecimal(dataset.ledgerBalanceMinor),
        pendingApprovals: dataset.pendingApprovalCount,
      };
      await db.dashboardSnapshot.createMany({
        data: { organizationId, snapshotDate: window, metrics },
        skipDuplicates: true,
      });
    } else {
      const start = window.getTime() - 7 * day;
      const result = buildOrganizationFeatures(
        dataset.transactions.filter(
          (t) => t.transactionDate.getTime() >= start && t.transactionDate < window,
        ),
      );
      const features = {
        ...result,
        totalMovementMinor: result.totalMovementMinor.toString(),
        averageTransactionMinor: result.averageTransactionMinor.toString(),
      };
      await db.featureSnapshot.createMany({
        data: {
          organizationId,
          featureDate: window,
          featureVersion: result.featureVersion,
          features,
        },
        skipDuplicates: true,
      });
    }
    return { window: window.toISOString() };
  }
  if (task === "BUDGET_CHECK") {
    const rows = await db.budgetCategory.findMany({
      where: { organizationId, budget: { organizationId, status: "ACTIVE", deletedAt: null } },
      select: { id: true },
    });
    let created = 0;
    for (const category of rows) {
      created += await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM budget_categories WHERE id = ${category.id}::uuid AND "organizationId" = ${organizationId}::uuid FOR UPDATE`;
        const row = await tx.budgetCategory.findFirst({
          where: {
            id: category.id,
            organizationId,
            budget: { organizationId, status: "ACTIVE", deletedAt: null },
          },
        });
        if (!row) return 0;
        const utilization = row.allocatedAmount.isZero()
          ? row.spentAmount.gt(0)
            ? 100
            : 0
          : row.spentAmount.div(row.allocatedAmount).times(100).toNumber();
        const alert = budgetAlert(utilization, row.alertThreshold);
        const where = {
          organizationId,
          budgetId: row.budgetId,
          categoryId: row.id,
          resolvedAt: null,
        };
        await tx.budgetAlert.updateMany({
          where: { ...where, ...(alert && { alertType: { not: alert.alertType } }) },
          data: { resolvedAt: new Date() },
        });
        if (
          alert &&
          !(await tx.budgetAlert.findFirst({ where: { ...where, alertType: alert.alertType } }))
        ) {
          await tx.budgetAlert.create({
            data: {
              ...where,
              alertType: alert.alertType,
              threshold: alert.alertType === "OVER_BUDGET" ? 100 : row.alertThreshold,
            },
          });
          return 1;
        }
        return 0;
      });
    }
    return { created };
  }
  if (task !== "APPROVAL_REMINDER" && task !== "SPONSOR_REMINDER")
    throw new Error("Unknown scheduled task.");
  const type: "APPROVAL" | "SPONSORSHIP" =
    task === "APPROVAL_REMINDER" ? "APPROVAL" : "SPONSORSHIP";
  const members = await db.membership.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      deletedAt: null,
      user: { isActive: true, deletedAt: null },
    },
    select: { userId: true, role: true },
  });
  const muted = await db.notificationPreference.findMany({
    where: { organizationId, channel: "IN_APP", category: type, enabled: false },
    select: { userId: true },
  });
  const recipients = members.filter((m) => !muted.some((p) => p.userId === m.userId));
  const notices = [];
  if (task === "APPROVAL_REMINDER") {
    const pending = await db.transaction.findMany({
      where: {
        organizationId,
        status: { in: ["SUBMITTED", "UNDER_REVIEW"] },
        submittedAt: { lte: new Date(+window - day) },
      },
      include: { approvals: true },
    });
    for (const item of pending) {
      const role = approvalPlanForAmount(item.amount.toString()).roles[item.approvals.length];
      for (const m of recipients.filter(
        (m) =>
          (m.role === role || m.role === "CLUB_ADMIN") &&
          m.userId !== (item.submittedBy ?? item.createdBy) &&
          !item.approvals.some((a) => a.approverId === m.userId),
      ))
        notices.push({
          userId: m.userId,
          resourceId: item.id,
          title: "Approval reminder",
          message: "A submitted transaction is awaiting your review.",
        });
    }
  } else {
    const pending = await db.sponsorshipInstallment.findMany({
      where: {
        organizationId,
        status: { in: ["PENDING", "OVERDUE"] },
        receivedDate: null,
        dueDate: { lte: new Date(+window - 3 * day) },
      },
    });
    for (const item of pending)
      for (const m of recipients.filter((m) => m.role === "TREASURER" || m.role === "CLUB_ADMIN"))
        notices.push({
          userId: m.userId,
          resourceId: item.id,
          title: "Sponsor installment overdue",
          message: "A scheduled sponsor payment requires follow-up.",
        });
  }
  const data = notices.map((n) => {
    // Stable UUID per recipient, item and delivery window makes retries safe.
    const hex = createHash("sha256")
      .update([organizationId, task, window.toISOString(), n.userId, n.resourceId].join("/"))
      .digest("hex");
    const id = [
      hex.slice(0, 8),
      hex.slice(8, 12),
      "8" + hex.slice(13, 16),
      "8" + hex.slice(17, 20),
      hex.slice(20, 32),
    ].join("-");
    return { ...n, id, organizationId, type: type as "APPROVAL" | "SPONSORSHIP" };
  });
  return db.notification.createMany({ data, skipDuplicates: true });
}
