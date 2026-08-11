import { createActivityEvent, type ActivityEvent } from "@/server/governance/activity-feed.service";
import { createNotification } from "@/server/governance/notification.service";
import type { TenantContext } from "@/server/tenant/context";

export function governanceEvent(context: TenantContext, input: { action: string; resourceType: string; resourceId: string; targetUserId: string; title: string; message: string }) {
  const activity: ActivityEvent = createActivityEvent(context, { action: input.action, resourceType: input.resourceType, resourceId: input.resourceId });
  const notification = createNotification(context, { organizationId: context.organizationId, userId: input.targetUserId, category: "SYSTEM", title: input.title, message: input.message, resourceId: input.resourceId });
  return { activity, notification };
}
