import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { assertPositiveMoney, toMinorUnits, type MoneyInput } from "@/server/treasury/money";

export function createSponsorship(context: TenantContext, input: { sponsorId: string; eventId?: string; committedAmount: MoneyInput; expectedDate?: Date }) {
  requirePermission(context, "sponsorships:manage");
  const committedAmount = assertPositiveMoney(input.committedAmount);
  return { organizationId: context.organizationId, sponsorId: input.sponsorId, eventId: input.eventId, committedAmount, receivedAmount: 0n, pendingAmount: committedAmount, status: "PROSPECT" as const, expectedDate: input.expectedDate, createdAt: new Date() };
}

export function recordSponsorshipReceipt(context: TenantContext, input: { organizationId: string; committedAmount: MoneyInput; receivedAmount: MoneyInput; receiptAmount: MoneyInput; eventId?: string }) {
  requirePermission(context, "sponsorships:manage");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Sponsorship belongs to another workspace.");
  const committed = assertPositiveMoney(input.committedAmount);
  const received = toMinorUnits(input.receivedAmount);
  const receipt = assertPositiveMoney(input.receiptAmount);
  if (received + receipt > committed) throw new AppError("BUSINESS_RULE", "Receipt cannot exceed the sponsorship commitment.");
  const totalReceived = received + receipt;
  return { receivedAmount: totalReceived, pendingAmount: committed - totalReceived, status: totalReceived === committed ? "RECEIVED" as const : "PARTIAL" as const, receivedAt: new Date(), recordedBy: context.userId };
}
