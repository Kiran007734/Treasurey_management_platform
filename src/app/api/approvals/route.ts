import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { getDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { recordTransactionApproval } from "@/server/governance/approval.service";

const approvalInput = z.object({
  transactionId: z.string().uuid(),
  decision: z.enum(["APPROVED", "REJECTED", "REQUEST_CHANGES"]),
  comment: z.string().trim().max(1_000).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const status = request.nextUrl.searchParams.get("status");
    const transactions = await delegate(getDb(), "transaction").findMany({
      where: { organizationId: context.organizationId, status: status ?? { in: ["SUBMITTED", "UNDER_REVIEW"] } },
      orderBy: { createdAt: "asc" },
      include: { approvals: true, account: { select: { name: true, currency: true } } },
    });
    return ok(transactions);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:approve" });
    const parsed = approvalInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Approval details are invalid."), 422);
    return ok(await recordTransactionApproval(context, parsed.data), { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
