import { type NextRequest } from "next/server";
import { requirePlatformAdmin } from "@/server/api/platform-guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin(request, "platform:users:read");
    const query = request.nextUrl.searchParams.get("q")?.trim();
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("pageSize") ?? 20) || 20));
    const where = {
      deletedAt: null,
      ...(query ? { OR: [{ name: { contains: query, mode: "insensitive" } }, { email: { contains: query, mode: "insensitive" } }] } : {}),
    };
    const [total, items] = await withDb(async (db) => Promise.all([
      delegate(db, "user").count?.({ where }) ?? 0,
      delegate(db, "user").findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, email: true, name: true, isActive: true, lastLoginAt: true, createdAt: true, platformAdminGrant: { select: { revokedAt: true } }, _count: { select: { memberships: true } } },
      }),
    ]));
    return ok({ items, page, pageSize, total });
  } catch (error) {
    return fail(error, 403);
  }
}
