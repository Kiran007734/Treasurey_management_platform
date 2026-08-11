import { type NextRequest } from "next/server";
import { writeAuditLog } from "@/server/audit/audit.service";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createTreasuryTransaction } from "@/server/treasury/treasury.service";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const search = request.nextUrl.searchParams.get("search")?.trim();
    const status = request.nextUrl.searchParams.get("status")?.trim();
    const limitValue = Number.parseInt(request.nextUrl.searchParams.get("limit") ?? "50", 10);
    const limit = Number.isFinite(limitValue) ? Math.min(Math.max(limitValue, 1), 200) : 50;
    const transactions = await withDb((db) =>
      delegate(db, "transaction").findMany({
        where: {
          organizationId: context.organizationId,
          ...(status ? { status } : {}),
          ...(search
            ? {
                OR: [
                  { description: { contains: search, mode: "insensitive" } },
                  { referenceNumber: { contains: search, mode: "insensitive" } },
                  { category: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { transactionDate: "desc" },
        take: limit,
        include: {
          account: { select: { id: true, name: true, currency: true } },
          event: { select: { id: true, name: true } },
          budget: { select: { id: true, name: true } },
        },
      }),
    );
    return ok(transactions);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:create" });
    const transaction = (await createTreasuryTransaction(context, await request.json())) as {
      id: string;
      status: string;
      type: string;
    };
    await writeAuditLog(context, {
      resourceType: "TRANSACTION",
      resourceId: transaction.id,
      action: "TRANSACTION_CREATED",
      metadata: { status: transaction.status, type: transaction.type },
    });
    return ok(transaction, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
