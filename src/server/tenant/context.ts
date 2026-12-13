import { AppError } from "@/server/errors/AppError";

export type TenantContext = {
  organizationId: string;
  organizationName?: string;
  userId: string;
  role: string;
  membershipId?: string;
  permissions?: readonly string[];
  sessionId?: string;
  deviceId?: string;
  mfaEnabled?: boolean;
  stepUpVerifiedAt?: Date;
};

export function requireTenantContext(context: TenantContext | null | undefined): TenantContext {
  if (!context?.organizationId || !context.userId) throw new AppError("UNAUTHENTICATED", "A signed-in workspace member is required.");
  return context;
}

export function assertTenantResource(context: TenantContext, organizationId: string) {
  requireTenantContext(context);
  if (context.organizationId !== organizationId) throw new AppError("TENANT_MISMATCH", "This resource does not belong to the active workspace.");
}

export function scopedWhere<T extends Record<string, unknown>>(context: TenantContext, where: T = {} as T): T & { organizationId: string } {
  requireTenantContext(context);
  return { ...where, organizationId: context.organizationId };
}
