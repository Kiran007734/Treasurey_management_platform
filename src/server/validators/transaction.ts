import { z } from "zod";

export const createTransactionSchema = z.object({
  accountId: z.string().uuid(),
  amount: z.number().positive().finite(),
  type: z.enum(["INCOME", "EXPENSE", "TRANSFER", "ADJUSTMENT"]),
  category: z.string().trim().min(1).max(80),
  description: z.string().trim().min(5).max(500),
  referenceNumber: z.string().trim().min(3).max(80),
  linkedEventId: z.string().uuid().optional(),
  linkedBudgetId: z.string().uuid().optional(),
});

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
