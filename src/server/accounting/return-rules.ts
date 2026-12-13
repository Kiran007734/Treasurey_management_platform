import { invalid, pair, validateLines, type Line } from "./rules";
import { toMinorUnits as units } from "@/server/treasury/money";
import { minorToDecimal as money } from "@/server/reports/analytics.service";

export const modes = ["PARTIAL", "REFUND", "REPAYMENT", "OPENING", "ADVANCE_RETURN"] as const;
export type Mode = (typeof modes)[number];
export function allowedReturns(kind: string, type: string | undefined): Mode[] {
  if (kind === "OPENING") return ["OPENING"];
  if (kind !== "TRANSACTION" && kind !== "CORRECTION") return [];
  switch (type) {
    case "REIMBURSEMENT_PAYMENT":
      return ["REPAYMENT"];
    case "TRAVEL_ADVANCE":
      return ["ADVANCE_RETURN"];
    case "PRIZE_DISBURSEMENT":
    case "TRANSFER":
      return ["PARTIAL"];
    case "EXPENSE":
    case "VENDOR_PAYMENT":
    case "INCOME":
    case "MEMBERSHIP_COLLECTION":
    case "SPONSORSHIP_RECEIPT":
      return ["PARTIAL", "REFUND"];
    default:
      return [];
  }
}
export function returnedLines(
  lines: Line[],
  used: bigint,
  amount: string,
  mode: Mode | "CLEARING",
  reason: string,
) {
  validateLines(lines);
  if (lines.length !== 2) invalid("Compound entries require an approved allocation policy.");
  const debit = lines.find((l) => units(l.debit) > 0n)!;
  const credit = lines.find((l) => units(l.credit) > 0n)!;
  const total = units(debit.debit),
    value = units(amount);
  if (used < 0n || value <= 0n || used + value > total)
    invalid("Amount exceeds the remaining original balance or is zero.");
  if (["OPENING", "REPAYMENT", "CLEARING"].includes(mode) && value !== total)
    invalid("This return requires the full original amount.");
  if (mode === "PARTIAL" && value === total) invalid("Use the full reversal action.");
  return pair(credit.accountId, debit.accountId, money(value), reason);
}
