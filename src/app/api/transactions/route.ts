import { type NextRequest } from "next/server";
import { writeAuditLog } from "@/server/audit/audit.service";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { createTreasuryTransaction } from "@/server/treasury/treasury.service";
import { AppError } from "@/server/errors/AppError";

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
        orderBy: [{ transactionDate: "desc" }, {id:"asc"}], skip: Math.min(2147483647, Math.max(0, Number.parseInt(request.nextUrl.searchParams.get("offset") ?? "0", 10) || 0)),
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
    const body=await request.json();
    const result = await createTreasuryTransaction(context, body, request.headers.get("idempotency-key"));
    const transaction = result.transaction as {
      id: string;
      status: string;
      type: string;
    };
    if (!result.replayed && !body.dueId && !body.evidenceIds?.length) await writeAuditLog(context, {
      resourceType: "TRANSACTION",
      resourceId: transaction.id,
      action: "TRANSACTION_CREATED",
      metadata: { status: transaction.status, type: transaction.type, evidenceIds:body.evidenceIds??[],dueId:body.dueId??null },
    });
    return ok(transaction, { status: result.replayed ? 200 : 201, headers: { "Idempotent-Replay": String(result.replayed) } });
  } catch (error) {
    return fail(error, error instanceof AppError && error.code === "CONFLICT" ? 409 : error instanceof AppError && error.code === "VALIDATION" ? 422 : 400);
  }
}
