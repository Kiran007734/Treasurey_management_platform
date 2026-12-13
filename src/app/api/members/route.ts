import { createHash, randomBytes } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";
import { applicationBaseUrl } from "@/server/config/env";
import { AppError } from "@/server/errors/AppError";

const invitedRoles = ["CLUB_ADMIN", "TREASURER", "PRESIDENT", "SECRETARY", "FACULTY_COORDINATOR", "MEMBER"] as const;
const invitationInput = z.object({ email: z.string().trim().email().max(320), role: z.enum(invitedRoles).default("MEMBER") });
const memberUpdate = z.object({ membershipId: z.string().uuid(), role: z.enum(invitedRoles).optional(), status: z.enum(["ACTIVE", "SUSPENDED", "REMOVED"]).optional() }).refine((input) => Boolean(input.role || input.status), "A role or status change is required.");

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { anyPermissions: ["transactions:view", "reimbursements:create"] });
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const members = await withDb((db) => delegate(db, "membership").findMany({
      where: { organizationId: context.organizationId, deletedAt: null, ...(context.role === "MEMBER" ? { id: context.membershipId } : {}), ...(search ? { user: { OR: [{ name: { contains: search, mode: "insensitive" } }, { email: { contains: search, mode: "insensitive" } }] } } : {}) },
      orderBy: [{ joinedAt: "asc" }, {id:"asc"}], skip: Math.min(2147483647, Math.max(0, Number.parseInt(request.nextUrl.searchParams.get("offset") ?? "0", 10) || 0)),
      take: 200,
      include: { user: { select: { id: true, email: true, name: true, avatarUrl: true, lastLoginAt: true, isActive: true } } },
    }));
    return ok(members);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "members:invite" });
    const parsed = invitationInput.safeParse(await request.json());
    if (!parsed.success) return fail(new AppError("VALIDATION", "Invitation details are invalid."), 422);
    const email = parsed.data.email.toLowerCase();
    const appUrl = applicationBaseUrl();
    const existingMember = await withDb((db) => delegate(db, "membership").findFirst({ where: { organizationId: context.organizationId, user: { email }, status: "ACTIVE" }, select: { id: true } }));
    if (existingMember) return fail(new AppError("CONFLICT", "This email is already an active member."), 409);
    const existingInvitation = await withDb((db) => delegate(db, "invitation").findFirst({ where: { organizationId: context.organizationId, email, status: "PENDING", expiresAt: { gt: new Date() } }, select: { id: true } }));
    if (existingInvitation) return fail(new AppError("CONFLICT", "A pending invitation already exists for this email."), 409);
    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const invitation = await withDbTransaction(async (db) => {
      const created = await delegate(db, "invitation").create({ data: { organizationId: context.organizationId, email, role: parsed.data.role, tokenHash, expiresAt: new Date(Date.now() + 7 * 86_400_000), invitedBy: context.userId } });
      const emailQueue = await delegate(db, "emailQueue").create({ data: { organizationId: context.organizationId, email, template: "INVITATION", payload: { recipientName: email, invitationUrl: `${appUrl}/signup?invitation=${rawToken}`, role: parsed.data.role }, priority: "NORMAL", status: "QUEUED" } }) as { id: string };
      await delegate(db, "job").create({ data: { organizationId: context.organizationId, type: "EMAIL", priority: "NORMAL", status: "QUEUED", payload: { emailQueueId: emailQueue.id } } });
      return created;
    });
    await writeAuditLog(context, { resourceType: "MEMBER", resourceId: (invitation as { id: string }).id, action: "MEMBER_INVITED", metadata: { email, role: parsed.data.role } });
    return ok({ id: (invitation as { id: string }).id, email, role: parsed.data.role, expiresAt: (invitation as { expiresAt: Date }).expiresAt }, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const parsed = memberUpdate.safeParse(await request.json());
    if (!parsed.success) return fail(new AppError("VALIDATION", "Member update is invalid."), 422);
    const context = await requireApiContext(request, { permission: parsed.data.role ? "roles:assign" : "members:remove" });
    const membership = await withDb((db) => delegate(db, "membership").findFirst({ where: { id: parsed.data.membershipId, organizationId: context.organizationId, deletedAt: null }, include: { user: { select: { email: true } } } }));
    if (!membership) return fail(new AppError("NOT_FOUND", "Member not found in this workspace."), 404);
    const updated = await withDb((db) => delegate(db, "membership").update({ where: { id: parsed.data.membershipId }, data: { ...(parsed.data.role ? { role: parsed.data.role } : {}), ...(parsed.data.status ? { status: parsed.data.status, deletedAt: parsed.data.status === "REMOVED" ? new Date() : null } : {}) } }));
    await writeAuditLog(context, { resourceType: "MEMBER", resourceId: parsed.data.membershipId, action: parsed.data.role ? "MEMBER_ROLE_CHANGED" : "MEMBER_STATUS_CHANGED", metadata: { email: (membership as { user: { email: string } }).user.email, role: parsed.data.role, status: parsed.data.status } });
    return ok(updated);
  } catch (error) {
    return fail(error, 400);
  }
}
