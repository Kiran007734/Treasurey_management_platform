import { AppError, isUniqueConstraintError } from "@/server/errors/AppError";
import { delegate } from "@/server/db/delegate";
import type { PrismaClientLike } from "@/server/db/client";
import { requireAnyPermission, requirePermission } from "@/server/permissions/rbac";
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

const incomeTransactionTypes = new Set(["INCOME", "SPONSORSHIP_RECEIPT", "MEMBERSHIP_COLLECTION"]);

/** Map a posted transaction to the single account-side ledger entry supported by the current schema. */
export function ledgerEntryTypeForTransaction(transactionType: string, reversing = false) {
  const credit = incomeTransactionTypes.has(transactionType);
  return (reversing ? !credit : credit) ? "CREDIT" : "DEBIT";
}

function decimalFromMinorUnits(value: bigint) {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

/**
 * Append one immutable, tenant-scoped account entry while the caller's domain
 * transaction is open. Approval and reversal paths call this after their own
 * authorization checks, so approvers do not need transaction-creation access.
 */
export async function appendTransactionLedgerEntry(context: TenantContext, db: PrismaClientLike, input: { organizationId: string; transactionId: string; accountId: string; transactionType: string; amount: MoneyInput; reversing?: boolean }) {
  requireAnyPermission(context, ["transactions:create", "transactions:approve", "transactions:reverse"]);
  if (input.organizationId !== context.organizationId) throw new AppError("TENANT_MISMATCH", "Ledger entry belongs to another workspace.");
  const amount = assertPositiveMoney(input.amount);
  // Hold the tenant lock through sequence allocation, balance calculation and commit.
  const tx = db as unknown as import("@prisma/client").Prisma.TransactionClient;
  await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${input.organizationId}::uuid FOR NO KEY UPDATE`;
  const ledger = delegate(db, "ledgerEntry");
  const existing = await ledger.findFirst({ where: { organizationId: input.organizationId, transactionId: input.transactionId }, select: { id: true } });
  if (existing) throw new AppError("CONFLICT", "This transaction already has a ledger entry.");
  const latest = await ledger.findFirst({ where: { organizationId: input.organizationId }, orderBy: { sequenceNumber: "desc" }, select: { sequenceNumber: true } }) as { sequenceNumber?: bigint } | null;
  const accountRows = await ledger.findMany({ where: { organizationId: input.organizationId, accountId: input.accountId }, select: { entryType: true, amount: true } }) as Array<{ entryType: "DEBIT" | "CREDIT"; amount: unknown }>;
  const currentBalance = accountRows.reduce((sum, row) => sum + signedLedgerAmount({ entryType: row.entryType, amount: String(row.amount) }), 0n);
  const entryType = ledgerEntryTypeForTransaction(input.transactionType, input.reversing);
  const nextBalance = currentBalance + signedLedgerAmount({ entryType, amount });
  try {
    return await ledger.create({ data: {
      organizationId: input.organizationId,
      transactionId: input.transactionId,
      accountId: input.accountId,
      entryType,
      amount: decimalFromMinorUnits(amount),
      runningBalance: decimalFromMinorUnits(currentBalance),
      balanceAfterEntry: decimalFromMinorUnits(nextBalance),
      sequenceNumber: nextLedgerSequence(latest?.sequenceNumber),
    } });
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new AppError("CONFLICT", "This transaction already has a ledger entry.");
    throw error;
  }
}

export function assertReversalAllowed(status: string, transactionType: string) {
  if (!["APPROVED", "PAID", "RECONCILED"].includes(status) || transactionType === "REVERSAL") throw new AppError("BUSINESS_RULE", "Only posted non-reversal transactions can be reversed.");
}
