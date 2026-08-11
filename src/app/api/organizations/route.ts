import { type NextRequest } from "next/server";
import { writeAuditLog } from "@/server/audit/audit.service";
import { createClerkRequestProvider, requireClerkSession } from "@/server/auth/clerk";
import { syncClerkUser } from "@/server/auth/auth.service";
import { fail, ok } from "@/server/api/response";
import { protectMutation } from "@/server/api/security";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { getPermissionsForRole } from "@/server/permissions/rbac";
import {
  organizationSlugBase,
  validateOrganizationRegistration,
} from "@/server/onboarding/organization-registration";

type CreatedOrganization = {
  id: string;
  name: string;
  slug: string;
  status: string;
  verificationStatus: string;
  memberships: Array<{ id: string; role: "CLUB_ADMIN" }>;
};

export async function POST(request: NextRequest) {
  try {
    const provider = createClerkRequestProvider();
    const session = requireClerkSession(await provider.getSession());
    protectMutation(request, session.sessionId);
    const input = validateOrganizationRegistration(await request.json());
    const user = await syncClerkUser(provider);
    const slug = `${organizationSlugBase(input.name)}-${crypto.randomUUID().slice(0, 8)}`;
    const organization = (await withDbTransaction(async (db) =>
      delegate(db, "organization").create({
        data: {
          name: input.name,
          slug,
          institution: input.institution,
          category: "STUDENT_ORGANIZATION",
          contactEmail: user.email,
          description: `Registered from ${input.city}. Expected annual activity: ${input.expectedAnnualActivity}. Initial focus: ${input.startingFocus}.`,
          status: "PENDING_REVIEW",
          verificationStatus: "PENDING",
          settings: { create: {} },
          memberships: { create: { userId: user.id, role: "CLUB_ADMIN", status: "ACTIVE" } },
        },
        include: { memberships: { where: { userId: user.id }, select: { id: true, role: true } } },
      }),
    )) as CreatedOrganization;
    const membership = organization.memberships[0];
    if (!membership) throw new Error("Founder membership was not created.");
    await writeAuditLog(
      {
        organizationId: organization.id,
        userId: user.id,
        membershipId: membership.id,
        role: membership.role,
        permissions: getPermissionsForRole(membership.role),
        sessionId: session.sessionId,
      },
      {
        resourceType: "ORGANIZATION",
        resourceId: organization.id,
        action: "ORGANIZATION_REGISTERED",
        metadata: { name: organization.name, slug: organization.slug, city: input.city },
      },
    );
    return ok(
      {
        id: organization.id,
        slug: organization.slug,
        status: organization.status,
        verificationStatus: organization.verificationStatus,
      },
      { status: 201 },
    );
  } catch (error) {
    return fail(error, 400);
  }
}
