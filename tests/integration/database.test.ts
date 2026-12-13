import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { getDb, type PrismaClientLike } from "@/server/db/client";
import { AppError } from "@/server/errors/AppError";
import { appendTransactionLedgerEntry } from "@/server/ledger/ledger.service";
import type { TenantContext } from "@/server/tenant/context";

type Database = {
  organization: {
    count(args?: Record<string, unknown>): Promise<number>;
    create(args: Record<string, unknown>): Promise<{ id: string; slug: string }>;
  };
  user: {
    create(args: Record<string, unknown>): Promise<{ id: string }>;
  };
  treasuryAccount: {
    create(args: Record<string, unknown>): Promise<{ id: string }>;
  };
  transaction: {
    create(args: Record<string, unknown>): Promise<{ id: string }>;
  };
  ledgerEntry: {
    findMany(args?: Record<string, unknown>): Promise<Array<{ entryType: string; amount: unknown; runningBalance: unknown; balanceAfterEntry: unknown; sequenceNumber: bigint }>>;
  };
  $transaction<T>(callback: (transaction: Database) => Promise<T>): Promise<T>;
};

test("configured PostgreSQL role supports a rollback-only application write", async () => {
  const db = getDb() as unknown as Database;
  const before = await db.organization.count();
  const slug = `__flow_db_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await assert.rejects(
    db.$transaction(async (transaction) => {
      const created = await transaction.organization.create({ data: { name: "FLOW rollback verification", slug, institution: "FLOW Test", contactEmail: "rollback@example.invalid" } });
      assert.equal(created.slug, slug);
      throw new Error("ROLLBACK_ONLY");
    }),
    /ROLLBACK_ONLY/,
  );
  assert.equal(await db.organization.count(), before);
});

test("rollback-only financial integration posts one tenant-scoped ledger entry and rejects duplicates", async () => {
  const db = getDb() as unknown as Database;
  const before = await db.organization.count();
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  await assert.rejects(
    db.$transaction(async (transaction) => {
      const organization = await transaction.organization.create({
        data: {
          name: "FLOW ledger rollback verification",
          slug: `__flow_ledger_test_${suffix}`,
          institution: "FLOW Test",
          contactEmail: "ledger@example.invalid",
          status: "APPROVED",
          verificationStatus: "APPROVED",
        },
      });
      const user = await transaction.user.create({
        data: {
          clerkId: `legacy_identity_ledger_test_${suffix}`,
          email: `ledger_${suffix}@example.invalid`,
          name: "FLOW Ledger Test",
        },
      });
      const account = await transaction.treasuryAccount.create({
        data: { organizationId: organization.id, name: "Rollback account", accountType: "BANK_ACCOUNT" },
      });
      const financialTransaction = await transaction.transaction.create({
        data: {
          organizationId: organization.id,
          accountId: account.id,
          createdBy: user.id,
          amount: "1000.00",
          type: "INCOME",
          status: "APPROVED",
          category: "Rollback verification",
          description: "Rollback-only ledger verification",
          referenceNumber: `LEDGER-${suffix}`,
        },
      });
      const context: TenantContext = {
        organizationId: organization.id,
        userId: user.id,
        role: "TREASURER",
        permissions: ["transactions:create"],
      };

      const entry = (await appendTransactionLedgerEntry(context, transaction as unknown as PrismaClientLike, {
        organizationId: organization.id,
        transactionId: financialTransaction.id,
        accountId: account.id,
        transactionType: "INCOME",
        amount: "1000.00",
      })) as { entryType: string; amount: unknown; runningBalance: unknown; balanceAfterEntry: unknown; sequenceNumber: bigint };
      assert.equal(entry.entryType, "CREDIT");
      assert.equal(String(entry.amount), "1000");
      assert.equal(String(entry.runningBalance), "0");
      assert.equal(String(entry.balanceAfterEntry), "1000");
      assert.equal(entry.sequenceNumber, 1n);

      await assert.rejects(
        appendTransactionLedgerEntry(context, transaction as unknown as PrismaClientLike, {
          organizationId: organization.id,
          transactionId: financialTransaction.id,
          accountId: account.id,
          transactionType: "INCOME",
          amount: "1000.00",
        }),
        (error: unknown) => error instanceof AppError && error.code === "CONFLICT",
      );
      const entries = await transaction.ledgerEntry.findMany({ where: { organizationId: organization.id } });
      assert.equal(entries.length, 1);

      const otherOrganization = await transaction.organization.create({
        data: {
          name: "FLOW tenant isolation verification",
          slug: `__flow_ledger_other_${suffix}`,
          institution: "FLOW Test",
          contactEmail: `ledger_other_${suffix}@example.invalid`,
          status: "APPROVED",
          verificationStatus: "APPROVED",
        },
      });
      const otherUser = await transaction.user.create({
        data: {
          clerkId: `legacy_identity_ledger_other_${suffix}`,
          email: `ledger_other_user_${suffix}@example.invalid`,
          name: "FLOW Other Tenant Test",
        },
      });
      const otherAccount = await transaction.treasuryAccount.create({
        data: { organizationId: otherOrganization.id, name: "Other tenant account", accountType: "BANK_ACCOUNT" },
      });
      const otherTransaction = await transaction.transaction.create({
        data: {
          organizationId: otherOrganization.id,
          accountId: otherAccount.id,
          createdBy: otherUser.id,
          amount: "250.00",
          type: "INCOME",
          status: "APPROVED",
          category: "Tenant isolation verification",
          description: "Tenant-isolated ledger verification",
          referenceNumber: `LEDGER-OTHER-${suffix}`,
        },
      });
      const otherContext: TenantContext = {
        organizationId: otherOrganization.id,
        userId: otherUser.id,
        role: "TREASURER",
        permissions: ["transactions:create"],
      };
      const otherEntry = (await appendTransactionLedgerEntry(otherContext, transaction as unknown as PrismaClientLike, {
        organizationId: otherOrganization.id,
        transactionId: otherTransaction.id,
        accountId: otherAccount.id,
        transactionType: "INCOME",
        amount: "250.00",
      })) as { sequenceNumber: bigint; balanceAfterEntry: unknown };
      assert.equal(otherEntry.sequenceNumber, 1n, "ledger sequences are scoped per tenant");
      assert.equal(String(otherEntry.balanceAfterEntry), "250");
      await assert.rejects(
        appendTransactionLedgerEntry(context, transaction as unknown as PrismaClientLike, {
          organizationId: otherOrganization.id,
          transactionId: otherTransaction.id,
          accountId: otherAccount.id,
          transactionType: "INCOME",
          amount: "250.00",
        }),
        (error: unknown) => error instanceof AppError && error.code === "TENANT_MISMATCH",
      );
      const otherEntries = await transaction.ledgerEntry.findMany({ where: { organizationId: otherOrganization.id } });
      assert.equal(otherEntries.length, 1);
      throw new Error("ROLLBACK_ONLY");
    }),
    /ROLLBACK_ONLY/,
  );
  assert.equal(await db.organization.count(), before);
});
