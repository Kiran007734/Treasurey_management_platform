import type { NextRequest } from "next/server";
import type { PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db/client";
import { requirePlatformAdmin } from "@/server/api/platform-guard";
import { ok, fail } from "@/server/api/response";
import { inspect, snapshot } from "@/server/accounting/reports";

// Grant-scoped operational counts only. Journal detail requires organization membership.
export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin(request, "platform:analytics:read");
    await requirePlatformAdmin(request, "platform:organizations:read");
    const db = getDb() as unknown as PrismaClient;
    const rows = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const orgs = await tx.organization.findMany({
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        });
        const rows = [];
        for (const org of orgs) {
          const a = inspect(await snapshot(tx, org.id));
          rows.push({
            ...org,
            posted: a.posted,
            balanced: a.balanced,
            unbalanced: a.unbalanced,
            orphaned: a.orphaned,
            duplicates: a.duplicates,
            reversals: a.reversals,
            balances: a.balances,
            history: a.history,
            issues: a.errors.length,
          });
        }
        return rows;
      },
      { isolationLevel: "RepeatableRead", timeout: 30000 },
    );
    return ok(
      { rows, at: new Date().toISOString() },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (e) {
    return fail(e, 400);
  }
}
