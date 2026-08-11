import { assertTenantResource, type TenantContext } from "@/server/tenant/context";
import "server-only";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

export type ActivityEvent = { organizationId: string; actorId: string; action: string; resourceType: string; resourceId: string; metadata?: Record<string, unknown>; createdAt: Date };

export function createActivityEvent(context: TenantContext, input: Omit<ActivityEvent, "organizationId" | "actorId" | "createdAt"> & { organizationId?: string }) {
  if (input.organizationId) assertTenantResource(context, input.organizationId);
  return { ...input, organizationId: context.organizationId, actorId: context.userId, createdAt: new Date() };
}

export async function persistActivityEvent(context: TenantContext, input: Omit<ActivityEvent, "organizationId" | "actorId" | "createdAt"> & { organizationId?: string }) {
  const event = createActivityEvent(context, input);
  return withDb((db) => delegate(db, "activityEvent").create({ data: event }));
}
