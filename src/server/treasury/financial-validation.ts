import { z } from "zod";
import { AppError } from "@/server/errors/AppError";
import { assertPositiveMoney } from "@/server/treasury/money";

export const transactionTypes = ["INCOME", "EXPENSE", "TRANSFER", "ADJUSTMENT", "REVERSAL", "REIMBURSEMENT_PAYMENT", "SPONSORSHIP_RECEIPT", "MEMBERSHIP_COLLECTION", "PRIZE_DISBURSEMENT", "VENDOR_PAYMENT", "TRAVEL_ADVANCE", "TRAVEL_SETTLEMENT", "CASH_WITHDRAWAL", "CASH_DEPOSIT", "REFUND"] as const;
export type TreasuryTransactionType = (typeof transactionTypes)[number];

export const transactionInputSchema = z.object({
  dueId:z.string().uuid().optional(),
  evidenceIds:z.array(z.string().uuid()).max(5).default([]),
  accountId: z.string().uuid(),
  destinationId: z.string().uuid().optional(),
  correctsId: z.string().uuid().optional(),
  claimId: z.string().uuid().optional(),
  linkedSponsorshipId: z.string().uuid().optional(),
  amount: z.union([z.string(), z.number()]),
  type: z.enum(transactionTypes),
  category: z.string().trim().min(1).max(80),
  description: z.string().trim().min(5).max(500),
  referenceNumber: z.string().trim().min(3).max(80),
  transactionDate: z.coerce.date(),
  vendor: z.string().trim().max(160).optional(),
  linkedEventId: z.string().uuid().optional(),
  linkedBudgetId: z.string().uuid().optional(),
  attachments: z.array(z.object({ fileUrl: z.string().url(), fileType: z.string(), fileSize: z.number().int().positive().max(10_000_000) })).max(0,"Use private file uploads.").default([]),
}).superRefine((input, ctx) => {
  if((input.dueId && input.type!=="MEMBERSHIP_COLLECTION") || (input.type==="TRANSFER")!==Boolean(input.destinationId) || input.destinationId===input.accountId ||
    (input.claimId && input.type!=="REIMBURSEMENT_PAYMENT") ||
    (input.linkedSponsorshipId && input.type!=="SPONSORSHIP_RECEIPT") ||
    ["REVERSAL","ADJUSTMENT","REFUND","TRAVEL_SETTLEMENT","CASH_DEPOSIT","CASH_WITHDRAWAL"].includes(input.type))
    ctx.addIssue({code:"custom",path:["type"],message:"Select a supported posting rule and valid destination."});
  try { assertPositiveMoney(input.amount); } catch { ctx.addIssue({ code: "custom", path: ["amount"], message: "Amount must be positive." }); }
  if (input.transactionDate.getTime() > Date.now() + 86_400_000) ctx.addIssue({ code: "custom", path: ["transactionDate"], message: "Transaction date cannot be in the future." });
});

export function validateTransactionInput(input: unknown) {
  const result = transactionInputSchema.safeParse(input);
  if (!result.success) throw new AppError("VALIDATION", "Transaction details are invalid.", result.error.flatten());
  return result.data;
}
