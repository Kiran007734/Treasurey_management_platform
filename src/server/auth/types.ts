import type { RoleName } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";

export type AuthenticatedIdentity = {
  id: string;
  provider?: "better-auth";
  email: string;
  name: string;
  avatarUrl?: string;
  phone?: string;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
};

export type AuthenticatedUser = AuthenticatedIdentity & {
  organizationId: string;
  organizationName: string;
  membershipId: string;
  role: RoleName;
  permissions: readonly string[];
  mfaEnabled: boolean;
  sessionId: string;
  deviceId?: string;
};

export type SessionContext = AuthenticatedUser & TenantContext;
