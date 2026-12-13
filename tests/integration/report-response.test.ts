import assert from "node:assert/strict";
import test from "node:test";
import { ok } from "../../src/server/api/response";

test("reports preserve exact nested minor-unit totals in JSON", async () => {
  const response = ok({ monthlyTrend: [{ incomeMinor: 9007199254740993n, expenseMinor: 0n }] });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    data: { monthlyTrend: [{ incomeMinor: "9007199254740993", expenseMinor: "0" }] },
  });
});
