import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { recordSponsorshipReceipt } from "@/server/governance/sponsorship.service";

const receiptInput = z.object({ receiptAmount: z.union([z.string(), z.number()]) });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { permission: "sponsorships:manage" });
    const parsed = receiptInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Receipt details are invalid."), 422);
    const { id } = await params;
    const result = await withDbTransaction(async (db) => {
      const sponsorships = delegate(db, "sponsorship");
      const sponsorship = await sponsorships.findFirst({ where: { id, organizationId: context.organizationId } }) as { id: string; committedAmount: unknown; receivedAmount: unknown } | null;
      if (!sponsorship) throw new Error("Sponsorship not found.");
      const plan = recordSponsorshipReceipt(context, {
        organizationId: context.organizationId,
        committedAmount: String(sponsorship.committedAmount),
        receivedAmount: String(sponsorship.receivedAmount),
        receiptAmount: parsed.data.receiptAmount,
      });
      const updated = await sponsorships.update({ where: { id: sponsorship.id }, data: {
        receivedAmount: `${plan.receivedAmount / 100n}.${String(plan.receivedAmount % 100n).padStart(2, "0")}`,
        pendingAmount: `${plan.pendingAmount / 100n}.${String(plan.pendingAmount % 100n).padStart(2, "0")}`,
        status: plan.status,
        receivedDate: plan.receivedAt,
      } });
      return { sponsorship: updated, receipt: plan };
    });
    return ok(result, { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
