import { delegate } from "@/server/db/delegate";
import { withDb } from "@/server/db/client";
import { AppError } from "@/server/errors/AppError";
import { requireAuthSession, type AuthProvider } from "@/server/auth/provider";
import { getPermissionsForRole, type RoleName } from "@/server/permissions/rbac";
import type { SessionContext } from "@/server/auth/types";
import { mfaRequiredRoles } from "@/server/security/mfa";

type UserRecord = {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  phone?: string | null;
  isActive?: boolean;
  lastLoginAt?: Date | null;
};

export type WorkspaceOption = {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: Exclude<RoleName, "PLATFORM_ADMIN">;
};

type MembershipRecord = {
  id: string;
  organizationId: string;
  userId: string;
  role: RoleName;
  status: string;
  organization?: { id: string; name: string; slug: string; status: string; deletedAt?: Date | null };
};

function mfaState(session: { factorVerificationAge?: [number, number] | null }) {
  const secondFactorAgeMinutes = session.factorVerificationAge?.[1];
  if (secondFactorAgeMinutes === undefined || secondFactorAgeMinutes === null || secondFactorAgeMinutes < 0) return { verified: false, stepUpVerifiedAt: undefined };
  return { verified: true, stepUpVerifiedAt: secondFactorAgeMinutes <= 5 ? new Date(Date.now() - secondFactorAgeMinutes * 60_000) : undefined };
}

export async function syncAuthUser(provider: AuthProvider): Promise<UserRecord> {
  const session = requireAuthSession(await provider.getSession());
  const identity = await provider.getUser(session.userId);
  return withDb(async (db) => {
    const users = delegate(db, "user");
    const existing = await users.findUnique({ where: { id: identity.id } }) as UserRecord | null;
    if (existing?.isActive === false) throw new AppError("FORBIDDEN", "This FLOW account is disabled.");
    if (existing) {
      // Better Auth reads this same row. Replaying its snapshot can overwrite a
      // concurrent profile edit and invalidates updatedAt on every API read.
      if (!existing.lastLoginAt || existing.lastLoginAt < session.createdAt) {
        await users.updateMany!({
          where: {
            id: existing.id, isActive: true, deletedAt: null,
            OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: session.createdAt } }],
          },
          data: { lastLoginAt: session.createdAt },
        });
      }
      return existing;
    }
    return users.create({ data: { id: identity.id, email: identity.email, name: identity.name, avatarUrl: identity.avatarUrl, phone: identity.phone, lastLoginAt: new Date(), emailVerified: identity.emailVerified ?? false, twoFactorEnabled: identity.twoFactorEnabled ?? false } }) as Promise<UserRecord>;
  });
}

/** Return only workspaces already assigned to the authenticated user. */
export async function listUserWorkspaceOptions(provider: AuthProvider) {
  const session = requireAuthSession(await provider.getSession());
  const user = await syncAuthUser(provider);
  return withDb(async (db) => {
    const rows = await delegate(db, "membership").findMany({
      where: { userId: user.id, status: "ACTIVE", deletedAt: null, role: { not: "PLATFORM_ADMIN" } },
      include: { organization: { select: { id: true, name: true, slug: true, status: true, deletedAt: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }) as MembershipRecord[];
    const workspaces: WorkspaceOption[] = rows
      .filter((row) => row.role !== "PLATFORM_ADMIN" && row.status === "ACTIVE" && ["APPROVED", "ACTIVE"].includes(row.organization?.status ?? "") && !row.organization?.deletedAt)
      .filter((row) => Boolean(row.organization))
      .map((row) => ({
        membershipId: row.id,
        organizationId: row.organizationId,
        organizationName: row.organization?.name ?? "Organization",
        organizationSlug: row.organization?.slug ?? "",
        role: row.role as WorkspaceOption["role"],
      }));
    const grant = await delegate(db, "platformAdminGrant").findUnique({ where: { userId: user.id }, select: { revokedAt: true } }) as { revokedAt?: Date | null } | null;
    const mfaEnabled = mfaState(session).verified;
    return { user, session, workspaces, platformAdmin: Boolean(grant && !grant.revokedAt), mfaEnabled };
  });
}

export async function resolveSessionContext(provider: AuthProvider, membershipId?: string): Promise<SessionContext> {
  const access = await listUserWorkspaceOptions(provider);
  let membership: WorkspaceOption | undefined;
  if (membershipId) membership = access.workspaces.find((workspace) => workspace.membershipId === membershipId);
  else if (access.workspaces.length === 1) membership = access.workspaces[0];
  else if (access.workspaces.length > 1) throw new AppError("WORKSPACE_SELECTION_REQUIRED", "Choose one of your authorized workspaces to continue.");
  if (!membership) throw new AppError("FORBIDDEN", "You are not an active member of this workspace.");
  if (mfaRequiredRoles.has(membership.role) && !access.session.mfaConfigured) {
    throw new AppError("MFA_ENROLLMENT_REQUIRED", "Enroll an authenticator to enter this workspace.");
  }
  const mfaEnabled = access.mfaEnabled;
  const { stepUpVerifiedAt } = mfaState(access.session);
  return {
    ...access.user,
    userId: access.user.id,
    avatarUrl: access.user.avatarUrl ?? undefined,
    phone: access.user.phone ?? undefined,
    organizationId: membership.organizationId,
    organizationName: membership.organizationName,
    membershipId: membership.membershipId,
    role: membership.role,
    permissions: getPermissionsForRole(membership.role),
    mfaEnabled,
    stepUpVerifiedAt,
    sessionId: access.session.sessionId,
  };
}

export async function resolvePlatformAdminContext(provider: AuthProvider) {
  const access = await listUserWorkspaceOptions(provider);
  if (!access.platformAdmin) throw new AppError("FORBIDDEN", "A platform administrator grant is required.");
  if (!access.session.mfaConfigured) throw new AppError("MFA_ENROLLMENT_REQUIRED", "Enroll an authenticator for platform administration.");
  if (!access.mfaEnabled) throw new AppError("FORBIDDEN", "MFA is required for platform administration.");
  return {
    id: access.user.id,
    userId: access.user.id,
    email: access.user.email,
    name: access.user.name,
    sessionId: access.session.sessionId,
    role: "PLATFORM_ADMIN" as const,
    permissions: ["platform:organizations:read", "platform:organizations:manage", "platform:verification:review", "platform:security:manage", "platform:analytics:read", "platform:jobs:read", "platform:users:read"] as const,
    mfaEnabled: true,
    stepUpVerifiedAt: mfaState(access.session).stepUpVerifiedAt,
  };
}
