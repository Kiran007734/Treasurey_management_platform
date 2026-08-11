import type { TenantContext } from "@/server/tenant/context";

export const notificationCategories = ["APPROVAL", "REIMBURSEMENT", "BUDGET", "SPONSORSHIP", "EVENT", "REPORT", "SECURITY", "SYSTEM", "INVITATION", "MEMBER", "DOCUMENT"] as const;
export type NotificationCategory = (typeof notificationCategories)[number];
export type NotificationChannel = "IN_APP" | "EMAIL" | "PUSH";
export type NotificationFrequency = "IMMEDIATE" | "HOURLY" | "DAILY" | "WEEKLY";
export type NotificationPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type NotificationDraft = {
  organizationId: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  channels?: NotificationChannel[];
  priority?: NotificationPriority;
  resourceId?: string;
  href?: string;
  metadata?: Record<string, unknown>;
};

export type NotificationRecord = NotificationDraft & {
  channels: NotificationChannel[];
  priority: NotificationPriority;
  createdAt: Date;
  readAt: Date | null;
  archivedAt: Date | null;
};

export type NotificationContext = Pick<TenantContext, "organizationId" | "userId">;
