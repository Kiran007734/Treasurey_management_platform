import assert from "node:assert/strict";
import test from "node:test";
import { normal, pair, opposite, validateLines, digest } from "../../src/server/accounting/rules";

test("normal balances cover all five account classes", () => {
  assert.equal(normal("ASSET"), "DEBIT");
  assert.equal(normal("EXPENSE"), "DEBIT");
  assert.equal(normal("EQUITY"), "CREDIT");
  assert.equal(normal("LIABILITY"), "CREDIT");
  assert.equal(normal("INCOME"), "CREDIT");
});
const rows = pair("bank", "sales", "100000000000.01", "Receipt");
test("exact amounts and multi-line compound postings", () => {
  validateLines(rows);
  validateLines([rows[0], { ...rows[1], credit: "100000000000" }, { ...rows[1], credit: "0.01" }]);
});
test("opposite entries preserve the original and reverse exactly", () => {
  const oppositeRows = opposite(rows);
  assert.equal(rows[0].credit, "0");
  assert.equal(oppositeRows[0].credit, rows[0].debit);
  assert.deepEqual(opposite(oppositeRows), rows);
  assert.notEqual(digest(rows), digest(oppositeRows));
});
for (const [name, lines] of Object.entries({
  empty: [],
  single: [rows[0]],
  same: pair("bank", "bank", "10", "same"),
  negative: pair("a", "b", "-1", "negative"),
  precision: pair("a", "b", "1.001", "precision"),
  zero: pair("a", "b", "0", "zero"),
  both: [{ ...rows[0], credit: "10" }, rows[1]],
  unequal: [rows[0], { ...rows[1], credit: "100000000000.02" }],
}))
  test("journal rejects " + name, () => assert.throws(() => validateLines(lines)));
