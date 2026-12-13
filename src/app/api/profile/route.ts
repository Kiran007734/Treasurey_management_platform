import { type NextRequest } from "next/server";
import { AppError } from "@/server/errors/AppError";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request);
    const [profile, membership] = await withDb(async (db) => Promise.all([
      delegate(db, "user").findFirst({
        where: { id: context.userId, isActive: true, deletedAt: null },
        select: { name: true, email: true, phone: true, createdAt: true },
      }),
      delegate(db, "membership").findFirst({
        where: { id: context.membershipId, organizationId: context.organizationId, userId: context.userId, status: "ACTIVE", deletedAt: null },
        select: { role: true, joinedAt: true, organization: { select: { name: true } } },
      }),
    ]));
    if (!profile || !membership) return fail(new AppError("NOT_FOUND", "Your active profile could not be found."), 404);
    const membershipRecord = membership as { role: string; joinedAt: Date; organization?: { name: string } | null };
    return ok({
      identity: profile,
      workspace: {
        name: membershipRecord.organization?.name ?? context.organizationName,
        role: membershipRecord.role,
        joinedAt: membershipRecord.joinedAt,
      },
      security: { mfaVerifiedForSession: context.mfaEnabled },
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return fail(error, 400);
  }
}
