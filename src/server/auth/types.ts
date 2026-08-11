import type { RoleName } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";

export type ClerkIdentity = {
  clerkId: string;
  email: string;
  name: string;
  avatarUrl?: string;
  phone?: string;
};

export type AuthenticatedUser = ClerkIdentity & {
  id: string;
  organizationId: string;
  membershipId: string;
  role: RoleName;
  permissions: readonly string[];
  mfaEnabled: boolean;
  sessionId: string;
  deviceId?: string;
};

export type SessionContext = AuthenticatedUser & TenantContext;
