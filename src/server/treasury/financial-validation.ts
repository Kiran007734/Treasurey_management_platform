import { z } from "zod";
import { AppError } from "@/server/errors/AppError";
import { assertPositiveMoney } from "@/server/treasury/money";

export const transactionTypes = ["INCOME", "EXPENSE", "TRANSFER", "ADJUSTMENT", "REVERSAL", "REIMBURSEMENT_PAYMENT", "SPONSORSHIP_RECEIPT", "MEMBERSHIP_COLLECTION", "PRIZE_DISBURSEMENT", "VENDOR_PAYMENT", "TRAVEL_ADVANCE", "TRAVEL_SETTLEMENT", "CASH_WITHDRAWAL", "CASH_DEPOSIT", "REFUND"] as const;
export type TreasuryTransactionType = (typeof transactionTypes)[number];

export const transactionInputSchema = z.object({
  accountId: z.string().uuid(),
  amount: z.union([z.string(), z.number()]),
  type: z.enum(transactionTypes),
  category: z.string().trim().min(1).max(80),
  description: z.string().trim().min(5).max(500),
  referenceNumber: z.string().trim().min(3).max(80),
  transactionDate: z.coerce.date(),
  vendor: z.string().trim().max(160).optional(),
  linkedEventId: z.string().uuid().optional(),
  linkedBudgetId: z.string().uuid().optional(),
  attachments: z.array(z.object({ fileUrl: z.string().url(), fileType: z.string(), fileSize: z.number().int().positive().max(10_000_000) })).max(10).default([]),
}).superRefine((input, ctx) => {
  try { assertPositiveMoney(input.amount); } catch { ctx.addIssue({ code: "custom", path: ["amount"], message: "Amount must be positive." }); }
  if (input.transactionDate.getTime() > Date.now() + 86_400_000) ctx.addIssue({ code: "custom", path: ["transactionDate"], message: "Transaction date cannot be in the future." });
});

export function validateTransactionInput(input: unknown) {
  const result = transactionInputSchema.safeParse(input);
  if (!result.success) throw new AppError("VALIDATION", "Transaction details are invalid.", result.error.flatten());
  return result.data;
}
