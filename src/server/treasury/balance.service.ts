import { assertTenantResource, type TenantContext } from "@/server/tenant/context";
import { assertPositiveMoney, toMinorUnits, type MoneyInput } from "@/server/treasury/money";

export type LedgerBalanceLine = { organizationId: string; accountId: string; entryType: "DEBIT" | "CREDIT"; amount: MoneyInput; createdAt: Date; sequenceNumber: bigint };

export function computeBalance(context: TenantContext, entries: LedgerBalanceLine[], accountId?: string, at?: Date) {
  let balance = 0n;
  for (const entry of [...entries].sort((a, b) => Number(a.sequenceNumber - b.sequenceNumber))) {
    assertTenantResource(context, entry.organizationId);
    if (accountId && entry.accountId !== accountId) continue;
    if (at && entry.createdAt > at) continue;
    const amount = assertPositiveMoney(entry.amount);
    balance += entry.entryType === "CREDIT" ? amount : -amount;
  }
  return balance;
}

export function computeBalanceAtDate(context: TenantContext, entries: LedgerBalanceLine[], date: Date, accountId?: string) {
  return computeBalance(context, entries, accountId, date);
}

export function computeCashFlow(context: TenantContext, entries: LedgerBalanceLine[], from: Date, to: Date) {
  let income = 0n;
  let expense = 0n;
  for (const entry of entries) {
    assertTenantResource(context, entry.organizationId);
    if (entry.createdAt < from || entry.createdAt > to) continue;
    const amount = toMinorUnits(entry.amount);
    if (entry.entryType === "CREDIT") income += amount;
    else expense += amount;
  }
  return { income, expense, net: income - expense };
}
