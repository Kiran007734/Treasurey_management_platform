import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { assertSponsorshipTransition, type SponsorshipStatus } from "@/server/governance/sponsorship.service";
import { withAuditedTransaction } from "@/server/audit/audit.service";

const statusInput = z.object({
  status: z.enum(["PROSPECT", "NEGOTIATION", "COMMITTED", "CLOSED"]),
  expectedDate: z.coerce.date().optional(),
});

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    const { id } = await params;
    const sponsorship = await withDb((db) => delegate(db, "sponsorship").findFirst({ where: { id, organizationId: context.organizationId }, include: { sponsor: true, event: { select: { id: true, name: true } }, installments: { orderBy: { dueDate: "asc" } }, transactions: { select: { id: true, amount: true, status: true, transactionDate: true } } } }));
    if (!sponsorship) return fail(new AppError("NOT_FOUND", "Sponsorship was not found in this workspace."), 404);
    return ok(sponsorship);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const parsed = statusInput.safeParse(await request.json());
    if (!parsed.success) return fail(new AppError("VALIDATION", "Sponsorship status details are invalid."), 422);
    const context = await requireApiContext(request, { permission: "sponsorships:manage" });
    const {result} = await withAuditedTransaction(context,async (db) => {
      const sponsorships = delegate(db, "sponsorship");
      const current = await sponsorships.findFirst({ where: { id, organizationId: context.organizationId } }) as { id: string; status: SponsorshipStatus } | null;
      if (!current) throw new AppError("NOT_FOUND", "Sponsorship was not found in this workspace.");
      const nextStatus = assertSponsorshipTransition(current.status, parsed.data.status as SponsorshipStatus);
      const result=await sponsorships.update({ where: { id: current.id, status:current.status,organizationId:context.organizationId }, data: { status: nextStatus, ...(parsed.data.expectedDate ? { expectedDate: parsed.data.expectedDate } : {}) } });
      return {result,input:{ resourceType: "SPONSORSHIP", resourceId: id, action: "SPONSORSHIP_STATUS_UPDATED", metadata: { status: parsed.data.status } }};
    });
    return ok(result);
  } catch (error) {
    return fail(error, 400);
  }
}
