import { AppError } from "@/server/errors/AppError";
import { requireAnyPermission, requirePermission, type RoleName } from "@/server/permissions/rbac";
import { requireTenantContext } from "@/server/tenant/context";
import type { TenantContext } from "@/server/tenant/context";
import { requireMfaForRole, requireStepUp } from "@/server/security/mfa";

export function authorize(context: TenantContext | null | undefined, options: { permission?: string; anyPermissions?: readonly string[]; roles?: readonly RoleName[]; stepUpAction?: string } = {}) {
  const tenant = requireTenantContext(context);
  if (options.roles?.length && !options.roles.includes(tenant.role as RoleName)) throw new AppError("FORBIDDEN", "Your role cannot perform this action.");
  if (options.permission) requirePermission(tenant, options.permission);
  if (options.anyPermissions?.length) requireAnyPermission(tenant, options.anyPermissions);
  if (options.stepUpAction) requireStepUp(tenant, options.stepUpAction);
  else requireMfaForRole(tenant);
  return tenant;
}
