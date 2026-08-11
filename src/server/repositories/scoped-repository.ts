import { AppError } from "@/server/errors/AppError";
import type { TenantContext } from "@/server/tenant/context";
import { requireTenantContext, scopedWhere } from "@/server/tenant/context";

export abstract class ScopedRepository {
  protected constructor(protected readonly context: TenantContext) { requireTenantContext(context); }

  protected where<T extends Record<string, unknown>>(where?: T) {
    return scopedWhere(this.context, where);
  }

  protected assertOrganizationId(organizationId: string) {
    if (organizationId !== this.context.organizationId) throw new AppError("TENANT_MISMATCH", "Cross-workspace access is not allowed.");
  }
}
