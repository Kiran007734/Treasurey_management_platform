import { test } from "node:test";
import assert from "node:assert/strict";
import { pair, validateLines } from "../../src/server/accounting/rules";
import { allowedReturns, returnedLines } from "../../src/server/accounting/return-rules";
const original = pair("a", "b", "100.01", "Original");
for (const [type, mode] of [
  ["TRANSFER", "PARTIAL"],
  ["EXPENSE", "REFUND"],
  ["INCOME", "REFUND"],
  ["TRAVEL_ADVANCE", "ADVANCE_RETURN"],
  ["REIMBURSEMENT_PAYMENT", "REPAYMENT"],
  ["OPENING", "OPENING"],
] as const) {
  test("return original accounts for " + type, () => {
    assert.ok(allowedReturns(type === "OPENING" ? type : "TRANSACTION", type).includes(mode));
    const reversed = returnedLines(
      original,
      0n,
      mode === "PARTIAL" ? "10" : "100.01",
      mode,
      "return",
    );
    validateLines(reversed);
    assert.equal(reversed[0].accountId, "b");
    assert.equal(reversed[1].accountId, "a");
    assert.equal(original[0].debit, "100.01");
  });
}
test("exact cumulative limit", () => {
  assert.equal(returnedLines(original, 10000n, "0.01", "PARTIAL", "return")[0].debit, "0.01");
  for (const amount of ["0", "0.02", "-1", "0.001", "NaN"])
    assert.throws(() => returnedLines(original, 10000n, amount, "REFUND", "return"));
});
test("disallow ambiguous rules, compound allocations and partial repayments", () => {
  for (const kind of [
    "REFUND",
    "ADJUSTMENT",
    "TRAVEL_SETTLEMENT",
    "CASH_WITHDRAWAL",
    "CASH_DEPOSIT",
  ])
    assert.deepEqual(allowedReturns("TRANSACTION", kind), []);
  for (const mode of ["OPENING", "REPAYMENT", "CLEARING"] as const)
    assert.throws(() => returnedLines(original, 0n, "1", mode, "return"));
  assert.throws(() => returnedLines([...original, ...original], 0n, "1", "PARTIAL", "return"));
});
