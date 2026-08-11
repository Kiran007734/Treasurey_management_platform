import { AppError } from "@/server/errors/AppError";
import { requirePermission } from "@/server/permissions/rbac";
import type { TenantContext } from "@/server/tenant/context";
import { assertPositiveMoney, toMinorUnits, type MoneyInput } from "@/server/treasury/money";

export type LedgerEntryInput = { organizationId: string; transactionId: string; accountId: string; entryType: "DEBIT" | "CREDIT"; amount: MoneyInput; runningBalance?: MoneyInput; balanceAfterEntry?: MoneyInput; sequenceNumber: bigint };
export type LedgerEntryRecord = LedgerEntryInput & { createdAt: Date; immutable: true };

export function assertLedgerEntry(input: LedgerEntryInput, context: TenantContext) {
  requirePermission(context, "transactions:create");
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Ledger entry belongs to another workspace.");
  assertPositiveMoney(input.amount);
  if (input.sequenceNumber < 0n) throw new AppError("BUSINESS_RULE", "Ledger sequence must be monotonic.");
  return input;
}

export async function appendLedgerEntry(context: TenantContext, input: LedgerEntryInput, writer?: (entry: LedgerEntryRecord) => Promise<unknown>) {
  assertLedgerEntry(input, context);
  const entry: LedgerEntryRecord = { ...input, createdAt: new Date(), immutable: true };
  if (writer) await writer(entry);
  return entry;
}

export function nextLedgerSequence(currentMaximum: bigint | null | undefined) {
  return (currentMaximum ?? 0n) + 1n;
}

export function signedLedgerAmount(entry: Pick<LedgerEntryInput, "entryType" | "amount">) {
  const amount = toMinorUnits(entry.amount);
  return entry.entryType === "CREDIT" ? amount : -amount;
}

export function assertReversalAllowed(status: string, transactionType: string) {
  if (!["APPROVED", "PAID", "RECONCILED"].includes(status) || transactionType === "REVERSAL") throw new AppError("BUSINESS_RULE", "Only posted non-reversal transactions can be reversed.");
}
