import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { createAuthRequestProvider, requireAuthSession } from "@/server/auth/provider";
import { syncAuthUser } from "@/server/auth/auth.service";
import { protectMutation } from "@/server/api/security";
import { fail, ok } from "@/server/api/response";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { getPermissionsForRole, type RoleName } from "@/server/permissions/rbac";
import { validateInvitationForAcceptance } from "@/server/governance/invitation.service";
import { writeAuditLog } from "@/server/audit/audit.service";

const invitationInput = z.object({ token: z.string().trim().min(32).max(256) });

type InvitationRow = {
  id: string;
  organizationId: string;
  email: string;
  role: RoleName;
  tokenHash: string;
  expiresAt: Date;
  status: string;
  organization: { id: string; name: string; slug: string; status: string; deletedAt?: Date | null };
};

type MembershipRow = { id: string; role: RoleName; status: string; deletedAt?: Date | null };

export async function POST(request: NextRequest) {
  const provider = createAuthRequestProvider();
  try {
    const session = requireAuthSession(await provider.getSession());
    await protectMutation(request, session.sessionId);
    const parsed = invitationInput.safeParse(await request.json());
    if (!parsed.success) throw new AppError("VALIDATION", "A valid invitation token is required.");

    const user = await syncAuthUser(provider);
    const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
    const now = new Date();
    const accepted = await withDbTransaction(async (db) => {
      const invitations = delegate(db, "invitation");
      const invitation = (await invitations.findFirst({
        where: { tokenHash: tokenHash },
        include: {
          organization: {
            select: { id: true, name: true, slug: true, status: true, deletedAt: true },
          },
        },
      })) as InvitationRow | null;
      if (!invitation) throw new AppError("NOT_FOUND", "This invitation is invalid or expired.");
      validateInvitationForAcceptance(
        {
          status: invitation.status,
          expiresAt: invitation.expiresAt,
          email: invitation.email,
          organizationStatus: invitation.organization.status,
          organizationDeletedAt: invitation.organization.deletedAt,
        },
        user.email,
        now,
      );

      const memberships = delegate(db, "membership");
      const existing = (await memberships.findFirst({
        where: { organizationId: invitation.organizationId, userId: user.id },
      })) as MembershipRow | null;
      if (existing?.status === "ACTIVE" && !existing.deletedAt) {
        throw new AppError(
          "CONFLICT",
          "This account is already an active member of the organization.",
        );
      }

      if (typeof invitations.updateMany !== "function")
        throw new AppError("DATABASE", "Invitation acceptance is unavailable.");
      const claimed = await invitations.updateMany({
        where: { id: invitation.id, tokenHash, status: "PENDING", expiresAt: { gt: now } },
        data: { status: "ACCEPTED", acceptedAt: now },
      });
      if (claimed.count !== 1)
        throw new AppError("CONFLICT", "This invitation has already been used.");

      const membership = existing
        ? await memberships.update({
            where: { id: existing.id },
            data: { role: invitation.role, status: "ACTIVE", deletedAt: null, joinedAt: now },
          })
        : await memberships.create({
            data: {
              organizationId: invitation.organizationId,
              userId: user.id,
              role: invitation.role,
              status: "ACTIVE",
            },
          });
      return { invitation, membership: membership as { id: string; role: RoleName } };
    });

    await writeAuditLog(
      {
        organizationId: accepted.invitation.organizationId,
        organizationName: accepted.invitation.organization.name,
        userId: user.id,
        membershipId: accepted.membership.id,
        role: accepted.membership.role,
        permissions: getPermissionsForRole(accepted.membership.role),
        mfaEnabled: false,
        sessionId: session.sessionId,
      },
      {
        resourceType: "MEMBER",
        resourceId: accepted.membership.id,
        action: "MEMBER_INVITATION_ACCEPTED",
        metadata: { email: user.email, role: accepted.membership.role },
      },
    );

    return ok(
      {
        membershipId: accepted.membership.id,
        organizationId: accepted.invitation.organization.id,
        organizationName: accepted.invitation.organization.name,
        organizationSlug: accepted.invitation.organization.slug,
        role: accepted.membership.role,
      },
      { status: 201 },
    );
  } catch (error) {
    return fail(error, 400);
  }
}
