import "server-only";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { buildNotification, nextDigestAt, shouldDeliverNotification } from "./notification.service";
import type { EmailTemplateKey } from "./email.service";
import type { NotificationContext, NotificationDraft, NotificationFrequency } from "./types";

const emailTemplates: Record<NotificationDraft["category"], EmailTemplateKey> = {
  APPROVAL: "APPROVAL_REQUEST",
  REIMBURSEMENT: "REIMBURSEMENT_APPROVED",
  BUDGET: "BUDGET_ALERT",
  SPONSORSHIP: "SPONSOR_REMINDER",
  EVENT: "REPORT_READY",
  REPORT: "REPORT_READY",
  SECURITY: "SECURITY_ALERT",
  SYSTEM: "SECURITY_ALERT",
  INVITATION: "INVITATION",
  MEMBER: "INVITATION",
  DOCUMENT: "REPORT_READY",
};

export async function persistNotification(context: NotificationContext, input: NotificationDraft) {
  const notification = buildNotification(context, input);
  return withDbTransaction(async (db) => {
    const preferences = await delegate(db, "notificationPreference").findMany({ where: { organizationId: notification.organizationId, userId: notification.userId } }) as Array<{ category: NotificationDraft["category"]; channel: "IN_APP" | "EMAIL" | "PUSH"; enabled: boolean; frequency: NotificationFrequency }>;
    const result: { inApp?: unknown; email?: unknown } = {};
    if (notification.channels.includes("IN_APP") && shouldDeliverNotification({ category: notification.category, channel: "IN_APP", preferences })) {
      result.inApp = await delegate(db, "notification").create({ data: { organizationId: notification.organizationId, userId: notification.userId, type: notification.category, channel: "IN_APP", title: notification.title, message: notification.message, resourceId: notification.resourceId, priority: notification.priority } });
    }
    const emailPreference = preferences.find((preference) => preference.category === notification.category && preference.channel === "EMAIL");
    if (notification.channels.includes("EMAIL") && shouldDeliverNotification({ category: notification.category, channel: "EMAIL", preferences })) {
      const user = await delegate(db, "user").findUnique({ where: { id: notification.userId }, select: { email: true, name: true } }) as { email: string; name?: string | null } | null;
      if (user) {
        const frequency = emailPreference?.frequency ?? "IMMEDIATE";
        const email = await delegate(db, "emailQueue").create({ data: { organizationId: notification.organizationId, userId: notification.userId, email: user.email, template: emailTemplates[notification.category], payload: { organizationName: "FLOW", recipientName: user.name ?? undefined, title: notification.title, body: notification.message, actionUrl: notification.href }, priority: notification.priority === "CRITICAL" ? "CRITICAL" : notification.priority === "HIGH" ? "HIGH" : "NORMAL", status: "QUEUED", nextAttemptAt: frequency === "IMMEDIATE" ? null : nextDigestAt(frequency) } }) as { id: string };
        result.email = email;
        await delegate(db, "job").create({ data: { organizationId: notification.organizationId, type: "EMAIL", priority: notification.priority === "CRITICAL" ? "CRITICAL" : notification.priority === "HIGH" ? "HIGH" : "NORMAL", status: "QUEUED", availableAt: frequency === "IMMEDIATE" ? new Date() : nextDigestAt(frequency), payload: { emailQueueId: email.id, digestFrequency: frequency } } });
      }
    }
    return result;
  });
}
