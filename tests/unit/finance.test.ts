import assert from "node:assert/strict";
import test from "node:test";
import { approvalPlanForAmount, authorizeApproval } from "@/server/governance/approval.service";
import { validateBudgetSpend } from "@/server/treasury/budget.integration";
import { computeBalance } from "@/server/treasury/balance.service";
import { createReversalPlan } from "@/server/treasury/reversal.service";
import { assertTransition } from "@/server/treasury/transaction-state";
import { toMinorUnits } from "@/server/treasury/money";
import { appendTransactionLedgerEntry, ledgerEntryTypeForTransaction } from "@/server/ledger/ledger.service";
import { adjustBudget } from "@/server/governance/budget-governance.service";
import { assertEventTransition } from "@/server/governance/event-finance.service";
import { assertSponsorshipTransition, recordSponsorshipReceipt } from "@/server/governance/sponsorship.service";
import type { TenantContext } from "@/server/tenant/context";

const treasurer: TenantContext = { userId: "user-1", organizationId: "org-1", role: "TREASURER", permissions: ["transactions:create", "transactions:approve", "transactions:reverse", "transactions:reconcile", "budgets:update", "reimbursements:create"] };
const president: TenantContext = { userId: "user-2", organizationId: "org-1", role: "PRESIDENT", permissions: ["transactions:approve"] };
const budgetApprover: TenantContext = { userId: "user-3", organizationId: "org-1", role: "PRESIDENT", permissions: ["budgets:update", "budgets:approve"] };
const sponsorshipManager: TenantContext = { userId: "user-4", organizationId: "org-1", role: "TREASURER", permissions: ["sponsorships:manage"] };

test("money uses minor units without floating point drift", () => {
  assert.equal(toMinorUnits("1,000".replace(",", "")), 100000n);
  assert.equal(toMinorUnits("12.50"), 1250n);
});

test("transaction state machine rejects invalid edits", () => {
  assert.equal(assertTransition("DRAFT", "SUBMIT"), "SUBMITTED");
  assert.throws(() => assertTransition("APPROVED", "EDIT"), /Cannot edit/);
});

test("approval authority escalates by amount and prevents duplicate approvals", () => {
  assert.deepEqual(approvalPlanForAmount("5,001".replace(",", "")), { requiredApprovals: 2, sequential: true, roles: ["TREASURER", "PRESIDENT"], facultyRequired: false });
  const first = authorizeApproval(treasurer, { organizationId: "org-1", plan: approvalPlanForAmount("10.00"), approvals: [], decision: "APPROVED", entityStatus: "UNDER_REVIEW" });
  assert.equal(first.complete, true);
  assert.throws(() => authorizeApproval(treasurer, { organizationId: "org-1", plan: approvalPlanForAmount("5,001".replace(",", "")), approvals: first.approvals, decision: "APPROVED", entityStatus: "UNDER_REVIEW" }), /already acted/);
  const medium = approvalPlanForAmount("5,001".replace(",", ""));
  assert.throws(() => authorizeApproval(president, { organizationId: "org-1", plan: medium, approvals: [], decision: "APPROVED", entityStatus: "UNDER_REVIEW" }), /next approval/);
});

test("ledger balance is tenant scoped and derived from entries", () => {
  const balance = computeBalance(treasurer, [{ organizationId: "org-1", accountId: "account-1", entryType: "CREDIT", amount: "100.00", createdAt: new Date("2026-08-01"), sequenceNumber: 1n }, { organizationId: "org-1", accountId: "account-1", entryType: "DEBIT", amount: "25.50", createdAt: new Date("2026-08-02"), sequenceNumber: 2n }]);
  assert.equal(balance, 7450n);
});

test("posted transaction ledger direction and reversals are deterministic", () => {
  assert.equal(ledgerEntryTypeForTransaction("INCOME"), "CREDIT");
  assert.equal(ledgerEntryTypeForTransaction("EXPENSE"), "DEBIT");
  assert.equal(ledgerEntryTypeForTransaction("EXPENSE", true), "CREDIT");
  assert.equal(ledgerEntryTypeForTransaction("INCOME", true), "DEBIT");
});

test("ledger append preserves tenant scope and computes an immutable running balance", async () => {
  const created: Array<Record<string, unknown>> = [];
  const db = {
    $queryRaw: async () => [],
    ledgerEntry: {
      findFirst: async (args: Record<string, unknown>) => args.orderBy ? { sequenceNumber: 7n } : null,
      findMany: async () => [{ entryType: "CREDIT", amount: "100.00" }],
      create: async (args: Record<string, unknown>) => { created.push(args.data as Record<string, unknown>); return args.data; },
    },
  } as never;
  await appendTransactionLedgerEntry(treasurer, db, { organizationId: "org-1", transactionId: "tx-1", accountId: "account-1", transactionType: "EXPENSE", amount: "25.50" });
  assert.equal(created[0]?.entryType, "DEBIT");
  assert.equal(created[0]?.runningBalance, "100.00");
  assert.equal(created[0]?.balanceAfterEntry, "74.50");
  assert.equal(created[0]?.sequenceNumber, 8n);

  const conflictDb = {
    $queryRaw: async () => [],
    ledgerEntry: {
      findFirst: async () => null,
      findMany: async () => [],
      create: async () => { throw { code: "P2002" }; },
    },
  } as never;
  await assert.rejects(
    appendTransactionLedgerEntry(treasurer, conflictDb, { organizationId: "org-1", transactionId: "tx-2", accountId: "account-1", transactionType: "EXPENSE", amount: "25.50" }),
    (error: unknown) => error instanceof Error && "code" in error && error.code === "CONFLICT",
  );
});

test("budget validation warns and blocks overspend", () => {
  assert.equal(validateBudgetSpend({ allocated: "100.00", spent: "75.00", amount: "10.00", blockOverspend: true }).warning, true);
  assert.throws(() => validateBudgetSpend({ allocated: "100.00", spent: "95.00", amount: "10.00", blockOverspend: true }), /exceed/);
  const adjustment = adjustBudget(budgetApprover, { organizationId: "org-1", oldAmount: "100.00", newAmount: "125.00", reason: "Approved reallocation", approved: true });
  assert.equal(adjustment.oldAmount, 10000n);
  assert.equal(adjustment.newAmount, 12500n);
  assert.throws(() => adjustBudget(treasurer, { organizationId: "org-1", oldAmount: "100.00", newAmount: "125.00", reason: "Unapproved change", approved: true }), /budgets:approve/);
  assert.equal(assertEventTransition("PLANNING", "APPROVE"), "APPROVED");
  assert.equal(assertEventTransition("ACTIVE", "COMPLETE"), "COMPLETED");
  assert.throws(() => assertEventTransition("COMPLETED", "ACTIVATE"), /Cannot activate/);
  assert.equal(assertSponsorshipTransition("PROSPECT", "NEGOTIATION"), "NEGOTIATION");
  assert.throws(() => assertSponsorshipTransition("RECEIVED", "COMMITTED"), /Cannot move/);
});

test("reversal requires elevated permission, reason, and posted transaction", () => {
  const plan = createReversalPlan(treasurer, { organizationId: "org-1", originalTransactionId: "tx-1", accountId: "account-1", amount: "50.00", originalType: "EXPENSE", originalStatus: "PAID", reason: "Duplicate vendor payment", alreadyReversed: false });
  assert.equal(plan.ledgerEntryType, "CREDIT");
  assert.throws(() => createReversalPlan(treasurer, { organizationId: "org-1", originalTransactionId: "tx-1", accountId: "account-1", amount: "50.00", originalType: "EXPENSE", originalStatus: "PAID", reason: "", alreadyReversed: false }), /reason/);
});

test("sponsorship receipts stay tenant scoped and within the commitment", () => {
  const partial = recordSponsorshipReceipt(sponsorshipManager, { organizationId: "org-1", committedAmount: "100.00", receivedAmount: "25.00", receiptAmount: "25.00" });
  assert.equal(partial.receivedAmount, 5000n);
  assert.equal(partial.pendingAmount, 5000n);
  assert.equal(partial.status, "PARTIAL");
  assert.throws(() => recordSponsorshipReceipt(sponsorshipManager, { organizationId: "org-2", committedAmount: "100.00", receivedAmount: "25.00", receiptAmount: "25.00" }), /another workspace/);
  assert.throws(() => recordSponsorshipReceipt(sponsorshipManager, { organizationId: "org-1", committedAmount: "100.00", receivedAmount: "95.00", receiptAmount: "5.01" }), /exceed/);
});
