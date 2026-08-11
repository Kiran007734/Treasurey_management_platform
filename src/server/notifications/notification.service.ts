import { assertTenantResource, type TenantContext } from "@/server/tenant/context";
import { renderNotificationTemplate, type NotificationTemplateKey } from "./templates";
import type { NotificationContext, NotificationDraft, NotificationFrequency, NotificationRecord, NotificationCategory, NotificationChannel } from "./types";

export function buildNotification(context: NotificationContext, input: NotificationDraft): NotificationRecord {
  assertTenantResource({ ...context, role: "SYSTEM" }, input.organizationId);
  if (context.userId !== input.userId) throw new Error("Notifications can only target the active workspace user.");
  return { ...input, channels: input.channels ?? ["IN_APP"], priority: input.priority ?? "LOW", createdAt: new Date(), readAt: null, archivedAt: null };
}

export function buildTemplatedNotification(context: NotificationContext, input: { template: NotificationTemplateKey; variables: Record<string, string | number>; resourceId?: string; href?: string; channels?: NotificationChannel }) {
  const rendered = renderNotificationTemplate(input.template, input.variables);
  return buildNotification(context, { organizationId: context.organizationId, userId: context.userId, ...rendered, resourceId: input.resourceId, href: input.href, channels: input.channels ? [input.channels] : ["IN_APP", "EMAIL"] });
}

export function shouldDeliverNotification(input: { category: NotificationCategory; channel: NotificationChannel; preferences: Array<{ category: NotificationCategory; channel: NotificationChannel; enabled: boolean; frequency: NotificationFrequency }> }) {
  const preference = input.preferences.find((item) => item.category === input.category && item.channel === input.channel);
  return preference ? preference.enabled : input.channel === "IN_APP";
}

export function nextDigestAt(frequency: NotificationFrequency, from = new Date()) {
  const next = new Date(from);
  if (frequency === "HOURLY") next.setUTCHours(next.getUTCHours() + 1, 0, 0, 0);
  if (frequency === "DAILY") { next.setUTCDate(next.getUTCDate() + 1); next.setUTCHours(9, 0, 0, 0); }
  if (frequency === "WEEKLY") { next.setUTCDate(next.getUTCDate() + 7); next.setUTCHours(9, 0, 0, 0); }
  return next;
}

export function unreadCount(notifications: Array<Pick<NotificationRecord, "readAt" | "archivedAt">>) {
  return notifications.filter((notification) => !notification.readAt && !notification.archivedAt).length;
}

export function archiveNotification(context: TenantContext, notification: { organizationId: string; userId: string }) {
  assertTenantResource(context, notification.organizationId);
  if (context.userId !== notification.userId) throw new Error("Notification ownership is required.");
  return { archivedAt: new Date() };
}
