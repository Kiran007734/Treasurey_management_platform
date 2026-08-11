import { delegate } from "@/server/db/delegate";
import { getDb } from "@/server/db/client";
import { AppError } from "@/server/errors/AppError";
import { ScopedRepository } from "@/server/repositories/scoped-repository";
import { isImmutable, type TransactionStatus } from "@/server/treasury/transaction-state";

export class TransactionRepository extends ScopedRepository {
  private readonly transactions = delegate(getDb(), "transaction");

  async findById(id: string) {
    return this.transactions.findFirst({ where: this.where({ id }) });
  }

  async list(input: { status?: TransactionStatus; cursor?: string; limit?: number } = {}) {
    const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);
    const rows = await this.transactions.findMany({ where: this.where(input.status ? { status: input.status } : {}), take: limit + 1, ...(input.cursor ? { skip: 1, cursor: { id: input.cursor } } : {}), orderBy: [{ transactionDate: "desc" }, { id: "desc" }] });
    const values = rows as Array<{ id: string }>;
    return { data: values.slice(0, limit), nextCursor: values.length > limit ? values[limit - 1]?.id : undefined };
  }

  async createDraft(data: Record<string, unknown>) {
    return this.transactions.create({ data: { ...data, organizationId: this.context.organizationId, createdBy: this.context.userId, status: "DRAFT" } });
  }

  async updateDraft(id: string, version: number, data: Record<string, unknown>) {
    const current = await this.findById(id) as { organizationId: string; status: TransactionStatus; version: number } | null;
    if (!current) throw new AppError("NOT_FOUND", "Transaction not found.");
    if (current.organizationId !== this.context.organizationId) throw new AppError("TENANT_MISMATCH", "Transaction belongs to another workspace.");
    if (current.version !== version) throw new AppError("BUSINESS_RULE", "Transaction changed in another session. Refresh and try again.");
    if (isImmutable(current.status)) throw new AppError("BUSINESS_RULE", "This transaction is locked and can only be corrected with a reversal.");
    return this.transactions.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
  }
}
