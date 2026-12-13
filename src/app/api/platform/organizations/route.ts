import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePlatformAdmin } from "@/server/api/platform-guard";
import { fail, ok } from "@/server/api/response";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

const actionSchema = z
  .object({
    organizationId: z.string().uuid(),
    action: z.enum(["VERIFY", "REJECT", "SUSPEND", "REACTIVATE"]),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((input, context) => {
    if (["REJECT", "SUSPEND"].includes(input.action) && !input.reason)
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A reason is required for this action.",
      });
  });

export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin(request, "platform:organizations:read");
    const searchParams = request.nextUrl.searchParams;
    const status = searchParams.get("status") ?? undefined;
    const verificationStatus = searchParams.get("verificationStatus") ?? undefined;
    const query = searchParams.get("q")?.trim();
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(searchParams.get("pageSize") ?? 20) || 20));
    const where = {
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(verificationStatus ? { verificationStatus } : {}),
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { institution: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [total, items] = await withDb(async (db) =>
      Promise.all([
        delegate(db, "organization").count?.({ where }) ?? 0,
        delegate(db, "organization").findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: {
            id: true,
            name: true,
            institution: true,
            slug: true,
            status: true,
            verificationStatus: true,
            createdAt: true,
            updatedAt: true,
            _count: { select: { memberships: true } },
          },
        }),
      ]),
    );
    return ok({ items, page, pageSize, total });
  } catch (error) {
    return fail(error, 403);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requirePlatformAdmin(request, "platform:organizations:manage", {
      stepUpAction: "organizations:suspend",
    });
    const input = actionSchema.parse(await request.json());
    const existing = (await withDb((db) =>
      delegate(db, "organization").findFirst({
        where: { id: input.organizationId, deletedAt: null },
        select: { id: true, status: true, verificationStatus: true },
      }),
    )) as { id: string; status: string; verificationStatus: string } | null;
    if (!existing) return fail({ code: "NOT_FOUND", message: "Organization was not found." }, 404);

    const allowed =
      input.action === "SUSPEND"
        ? existing.status === "ACTIVE"
        : input.action === "REACTIVATE"
          ? existing.status === "SUSPENDED"
          : existing.verificationStatus === "PENDING";
    if (!allowed) return fail(new Error("This action is no longer available."), 409);
    const data =
      input.action === "VERIFY"
        ? { status: "ACTIVE", verificationStatus: "APPROVED" }
        : input.action === "REJECT"
          ? { status: "REJECTED", verificationStatus: "REJECTED" }
          : input.action === "SUSPEND"
            ? { status: "SUSPENDED" }
            : { status: "ACTIVE" };
    const { result: organization } = await withAuditedTransaction(
      {
        organizationId: existing.id,
        userId: context.userId,
        role: context.role,
        sessionId: context.sessionId,
      },
      async (db) => {
        const approvingFounder = input.action === "VERIFY" && existing.status === "PENDING_REVIEW";
        const updated = await delegate(db, "organization").update({
          where: {
            id: existing.id,
            status: existing.status,
            verificationStatus: existing.verificationStatus,
          },
          data,
        });
        if (approvingFounder) {
          const registration = (await delegate(db, "auditLog").findFirst({
            where: {
              organizationId: existing.id,
              resourceId: existing.id,
              action: "ORGANIZATION_REGISTERED",
            },
            select: { actorId: true, metadata: true },
          })) as { actorId: string; metadata?: { founderMembershipId?: string } } | null;
          const membershipId = registration?.metadata?.founderMembershipId;
          if (membershipId) {
            await delegate(db, "membership").update({
              where: {
                id: membershipId,
                userId: registration.actorId,
                organizationId: existing.id,
                role: "MEMBER",
                status: "ACTIVE",
                deletedAt: null,
              },
              data: { role: "CLUB_ADMIN" },
            });
          }
        }
        return {
          result: updated,
          input: {
            resourceType: "ORGANIZATION",
            resourceId: existing.id,
            action: `PLATFORM_ORGANIZATION_${input.action}`,
            ipAddress: request.headers.get("x-forwarded-for") ?? undefined,
            userAgent: request.headers.get("user-agent") ?? undefined,
            metadata: {
              reason: input.reason ?? null,
              previousStatus: existing.status,
              previousVerificationStatus: existing.verificationStatus,
            },
          },
        };
      },
    );
    return ok({ organization });
  } catch (error) {
    return fail(error, 400);
  }
}
