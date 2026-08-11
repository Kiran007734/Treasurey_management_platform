import type { TenantContext } from "@/server/tenant/context";
import { assertTenantResource } from "@/server/tenant/context";

export type NotificationChannel = "IN_APP" | "EMAIL" | "PUSH";
export type NotificationCategory = "APPROVAL" | "REIMBURSEMENT" | "BUDGET" | "SPONSORSHIP" | "EVENT" | "REPORT" | "SECURITY" | "SYSTEM";
export type NotificationPreference = { category: NotificationCategory; channel: NotificationChannel; enabled: boolean };

export function createNotification(context: TenantContext, input: { organizationId: string; userId: string; category: NotificationCategory; title: string; message: string; channels?: NotificationChannel[]; resourceId?: string }) {
  assertTenantResource(context, input.organizationId);
  return { organizationId: context.organizationId, userId: input.userId, type: input.category, channels: input.channels ?? ["IN_APP"], title: input.title, message: input.message, resourceId: input.resourceId, createdAt: new Date(), readAt: null };
}

export function shouldNotify(preferences: readonly NotificationPreference[], category: NotificationCategory, channel: NotificationChannel) {
  return preferences.find((preference) => preference.category === category && preference.channel === channel)?.enabled ?? channel === "IN_APP";
}
