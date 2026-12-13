import { createHash } from "node:crypto";
import type { AccountClass } from "@prisma/client";
import { AppError } from "@/server/errors/AppError";
import { toMinorUnits } from "@/server/treasury/money";
import { minorToDecimal } from "@/server/reports/analytics.service";

export const purposes: Record<string, [AccountClass, string]> = {
  INCOME: ["INCOME", "Operating income"],
  SPONSORSHIP_RECEIPT: ["INCOME", "Sponsorship income"],
  MEMBERSHIP_COLLECTION: ["INCOME", "Membership fees"],
  EXPENSE: ["EXPENSE", "Operating expense"],
  VENDOR_PAYMENT: ["EXPENSE", "Vendor expenses"],
  PRIZE_DISBURSEMENT: ["EXPENSE", "Prizes"],
  TRAVEL_ADVANCE: ["ASSET", "Travel advances"],
  REIMBURSEMENT: ["EXPENSE", "Reimbursement expense"],
  PAYABLE: ["LIABILITY", "Reimbursements payable"],
  ADVANCE: ["ASSET", "Unallocated reimbursement payments"],
  OPENING: ["EQUITY", "Opening equity"],
};
export function normal(kind: AccountClass) {
  return kind === "ASSET" || kind === "EXPENSE" ? "DEBIT" : "CREDIT";
}
export function invalid(message: string): never {
  throw new AppError("BUSINESS_RULE", message);
}
export type Line = { accountId: string; debit: string; credit: string; description: string };
export function pair(dr: string, cr: string, amount: string, description: string): Line[] {
  return [
    { accountId: dr, debit: amount, credit: "0", description },
    { accountId: cr, debit: "0", credit: amount, description },
  ];
}
export function opposite(lines: Line[]): Line[] {
  return lines.map((line) => ({ ...line, debit: line.credit, credit: line.debit }));
}
export function validateLines(lines: Line[]) {
  if (new Set(lines.map((l) => l.accountId)).size < 2) invalid("Use two distinct accounts.");
  let total = 0n;
  for (const line of lines) {
    const d = toMinorUnits(line.debit),
      c = toMinorUnits(line.credit);
    if ((d === 0n) === (c === 0n)) invalid("Enter exactly one positive amount per line.");
    total += d - c;
  }
  if (total !== 0n) invalid("Debits must equal credits.");
}
export function canonical(
  rows: { accountId: string; debit: unknown; credit: unknown; description: string }[],
): Line[] {
  return rows.map((l) => ({
    accountId: l.accountId,
    debit: minorToDecimal(toMinorUnits(String(l.debit))),
    credit: minorToDecimal(toMinorUnits(String(l.credit))),
    description: l.description,
  }));
}
export function digest(lines: Line[]) {
  return createHash("sha256")
    .update(JSON.stringify(canonical(lines)))
    .digest("hex");
}
