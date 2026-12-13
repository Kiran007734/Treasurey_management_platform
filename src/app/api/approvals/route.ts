import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { getDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { recordTransactionApproval } from "@/server/governance/approval.service";

import { persistNotification } from "@/server/notifications/persistence.service";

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
      include: {
        account: { select: { name: true, currency: true } },
        event: { select: { id: true, name: true } },
        budget: { select: { id: true, name: true } },
        creator: { select: { name: true } },
        submitter: { select: { name: true } },
        attachments: { select: { id: true, fileType: true } },
        approvals: { orderBy: { approvalLevel: "asc" }, include: { approver: { select: { name: true } } } },
      },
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
    const result = await recordTransactionApproval(context, parsed.data);

    const transaction = result.transaction as { createdBy?: string; submittedBy?: string | null; description?: string; status?: string } | null;
    const targetUserId = transaction?.submittedBy ?? transaction?.createdBy;
    if (targetUserId && targetUserId !== context.userId) {
      await persistNotification({ organizationId: context.organizationId, userId: targetUserId }, {
        organizationId: context.organizationId,
        userId: targetUserId,
        category: "APPROVAL",
        title: parsed.data.decision === "APPROVED" ? "Transaction approved" : parsed.data.decision === "REJECTED" ? "Transaction rejected" : "Transaction needs changes",
        message: (transaction?.description ?? "Your transaction") + " is now " + String(transaction?.status ?? "updated").toLowerCase().replaceAll("_", " ") + ".",
        resourceId: parsed.data.transactionId,
        href: "/dashboard/transactions/" + encodeURIComponent(parsed.data.transactionId),
        channels: ["IN_APP"],
      }).catch(() => undefined);
    }
    return ok(result, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
