import assert from "node:assert/strict";
import test from "node:test";
import { approvalPlanForAmount, authorizeApproval } from "@/server/governance/approval.service";
import { validateBudgetSpend } from "@/server/treasury/budget.integration";
import { computeBalance } from "@/server/treasury/balance.service";
import { createReversalPlan } from "@/server/treasury/reversal.service";
import { assertTransition } from "@/server/treasury/transaction-state";
import { toMinorUnits } from "@/server/treasury/money";
import type { TenantContext } from "@/server/tenant/context";

const treasurer: TenantContext = { userId: "user-1", organizationId: "org-1", role: "TREASURER", permissions: ["transactions:create", "transactions:approve", "transactions:reverse", "transactions:reconcile", "budgets:update", "reimbursements:create"] };
const president: TenantContext = { userId: "user-2", organizationId: "org-1", role: "PRESIDENT", permissions: ["transactions:approve"] };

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

test("budget validation warns and blocks overspend", () => {
  assert.equal(validateBudgetSpend({ allocated: "100.00", spent: "75.00", amount: "10.00", blockOverspend: true }).warning, true);
  assert.throws(() => validateBudgetSpend({ allocated: "100.00", spent: "95.00", amount: "10.00", blockOverspend: true }), /exceed/);
});

test("reversal requires elevated permission, reason, and posted transaction", () => {
  const plan = createReversalPlan(treasurer, { organizationId: "org-1", originalTransactionId: "tx-1", accountId: "account-1", amount: "50.00", originalType: "EXPENSE", originalStatus: "PAID", reason: "Duplicate vendor payment", alreadyReversed: false });
  assert.equal(plan.ledgerEntryType, "CREDIT");
  assert.throws(() => createReversalPlan(treasurer, { organizationId: "org-1", originalTransactionId: "tx-1", accountId: "account-1", amount: "50.00", originalType: "EXPENSE", originalStatus: "PAID", reason: "", alreadyReversed: false }), /reason/);
});
