import { delegate } from "@/server/db/delegate";
import { withDb } from "@/server/db/client";
import { AppError } from "@/server/errors/AppError";
import { requireClerkSession, type ClerkProvider } from "@/server/auth/clerk";
import { getPermissionsForRole, type RoleName } from "@/server/permissions/rbac";
import type { SessionContext } from "@/server/auth/types";

type UserRecord = { id: string; clerkId: string; email: string; name: string; avatarUrl?: string | null; phone?: string | null };
type MembershipRecord = { id: string; organizationId: string; userId: string; role: RoleName; status: string; organization?: { status: string } };

export async function syncClerkUser(provider: ClerkProvider): Promise<UserRecord> {
  const session = requireClerkSession(await provider.getSession());
  const identity = await provider.getUser(session.userId);
  return withDb(async (db) => {
    const users = delegate(db, "user");
    const existing = await users.findUnique({ where: { clerkId: identity.clerkId } }) as UserRecord | null;
    if (existing) return users.update({ where: { id: existing.id }, data: { email: identity.email, name: identity.name, avatarUrl: identity.avatarUrl, phone: identity.phone, lastLoginAt: new Date() } }) as Promise<UserRecord>;
    return users.create({ data: { clerkId: identity.clerkId, email: identity.email, name: identity.name, avatarUrl: identity.avatarUrl, phone: identity.phone, lastLoginAt: new Date() } }) as Promise<UserRecord>;
  });
}

export async function resolveSessionContext(provider: ClerkProvider, organizationId?: string): Promise<SessionContext> {
  const session = requireClerkSession(await provider.getSession());
  const user = await syncClerkUser(provider);
  return withDb(async (db) => {
    const memberships = delegate(db, "membership");
    const membership = await memberships.findFirst({ where: { userId: user.id, ...(organizationId ? { organizationId } : {}), status: "ACTIVE" }, include: { organization: { select: { status: true } } } }) as MembershipRecord | null;
    if (!membership) throw new AppError("FORBIDDEN", "You are not an active member of this workspace.");
    if (!["APPROVED", "ACTIVE"].includes(membership.organization?.status ?? "")) throw new AppError("FORBIDDEN", "This organization is not currently available.");
    const mfaFactor = await delegate(db, "mfaFactor").findFirst({ where: { userId: user.id, OR: [{ enabledAt: { not: null } }, { verifiedAt: { not: null } }] }, select: { id: true } });
    const context: SessionContext = { ...user, userId: user.id, avatarUrl: user.avatarUrl ?? undefined, phone: user.phone ?? undefined, organizationId: membership.organizationId, membershipId: membership.id, role: membership.role, permissions: getPermissionsForRole(membership.role), mfaEnabled: Boolean(mfaFactor), sessionId: session.sessionId };
    return context;
  });
}
