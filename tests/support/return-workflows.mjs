import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function verifyReturns({
  origin,
  actor,
  provision,
  organizationId,
  report,
  json,
  request,
  stage,
}) {
  const second = await provision("TREASURER", organizationId);
  const member = await provision("MEMBER", organizationId);
  const accountId = report.banks[0].id;
  const now = new Date().toISOString();
  const draft = (type, amount) => ({
    actor,
    method: "POST",
    extra: { "idempotency-key": randomUUID() },
    statuses: [201],
    body: {
      accountId,
      type,
      amount,
      referenceNumber: randomUUID(),
      description: "Verified receipt",
      category: "Fixture",
      transactionDate: now,
    },
  });
  const post = async (type, amount, claimId) => {
    const data = draft(type, amount);
    if (claimId) data.body.claimId = claimId;
    const t = await json("/api/transactions", data);
    await json("/api/transactions/" + t.id, { actor, method: "PATCH", body: { action: "SUBMIT" } });
    await json("/api/approvals", {
      actor: second,
      method: "POST",
      statuses: [201],
      body: { transactionId: t.id, decision: "APPROVED" },
    });
    return t.id;
  };
  for (const type of [
    "ADJUSTMENT",
    "REFUND",
    "TRAVEL_SETTLEMENT",
    "CASH_DEPOSIT",
    "CASH_WITHDRAWAL",
  ])
    await request("/api/transactions", { ...draft(type, "3"), statuses: [400, 422] });
  const expense = await post("EXPENSE", "10.10");
  const advance = await post("TRAVEL_ADVANCE", "4.15");
  const payment = await post("REIMBURSEMENT_PAYMENT", "6.25");
  const claim = await json("/api/reimbursements", {
    actor: member,
    method: "POST",
    statuses: [201],
    body: {
      amount: "6.25",
      category: "Fixture",
      description: "Documented expense",
      expenseDate: now,
    },
  });
  const path = "/api/reimbursements/" + claim.reimbursement.id;
  await json(path, { actor: second, method: "PATCH", body: { action: "APPROVE" } });
  await json(path, { actor, method: "PATCH", body: { action: "PAY", transactionId: payment } });
  const books = () => json("/api/accounting", { actor });
  const initial = await books();
  const opening = report.register[0];
  const source = (id) => initial.register.find((j) => j.transactionId === id);
  assert.equal(initial.summary.cash, "1229.75");
  await request("/api/accounting/returns", {
    actor: member,
    method: "POST",
    body: {
      originalId: opening.id,
      mode: "OPENING",
      amount: "1250.25",
      reason: "Private review",
      evidence: randomUUID(),
    },
    statuses: [403],
  });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 390, height: 844 },
    });
    await context.addCookies(
      actor.cookie.split("; ").map((pair) => {
        const i = pair.indexOf("=");
        return {
          name: pair.slice(0, i),
          value: pair.slice(i + 1),
          domain: new URL(origin).hostname,
          path: "/",
          secure: true,
          httpOnly: true,
        };
      }),
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.name));
    // Separate the batch of fixture postings from the browser's request window.
    // Keep the application limiter enabled and never retry a mutation implicitly.
    await new Promise((resolve) => setTimeout(resolve, 61_000));
    page.on("response", (r) => {
      if (r.status() >= 400 && new URL(r.url()).pathname.startsWith("/api/"))
        console.log("Accounting browser HTTP", r.status());
    });
    await page.goto("/dashboard/accounting");
    async function apply(j, mode, amount, cash, liabilities = "0.00") {
      stage("browser return " + mode);
      const form = page.locator('form[data-return="' + j.id + '"]');
      const summary = form.locator("..").locator("summary");
      await summary.click({ timeout: 12000 });
      await form.locator('[name="mode"]').selectOption(mode);
      const field = form.locator('[name="amount"]');
      if (await field.isEditable()) await field.fill(amount);
      else assert.equal(await field.inputValue(), amount);
      await form.locator('[name="reason"]').fill("Documented return of funds");
      await form.locator('[name="evidence"]').fill(randomUUID());
      const pending = page.waitForResponse((r) => r.url().endsWith("/api/accounting/returns"));
      stage("submit return " + mode);
      page.once("dialog", d=>d.accept());
      await form.locator("button").click();
      const response = await pending;
      if (response.status() !== 201)
        throw Object.assign(new Error(), {
          safeDetail:
            "return HTTP " + response.status() + " " + (await response.json()).error?.code,
        });
      const { reference } = (await response.json()).data;
      stage("refreshed return " + mode);
      await page.locator("summary").filter({ hasText: reference }).waitFor();
      const result = await books();
      stage("balances after " + mode);
      assert.ok(result.complete);
      assert.equal(result.summary.cash, cash);
      assert.equal(result.summary.liabilities, liabilities);
      assert.equal(result.trial.find((a) => a.treasuryId === accountId).balance, cash);
      assert.equal(result.summary.debit, result.summary.credit);
      assert.deepEqual(result.register.find((r) => r.id === j.id).lines, j.lines);
      assert.equal(result.register.find((r) => r.reference === reference).returnOf, j.id);
      console.log("PASS Chromium", mode, "account, trial, balance sheet and linkage");
      return result;
    }
    await apply(source(expense), "PARTIAL", "4.10", "1233.85");
    await apply(source(expense), "REFUND", "6.00", "1239.85");
    await apply(source(advance), "ADVANCE_RETURN", "4.15", "1244.00");
    const result = await apply(source(payment), "REPAYMENT", "6.25", "1250.25", "6.25");
    assert.equal(result.register.filter((j) => j.returnMode === "CLEARING").length, 1);
    assert.equal(result.summary.expenses, "6.25");
    stage("repeat settlement after recovery");
    const direct = await post("REIMBURSEMENT_PAYMENT", "6.25", claim.reimbursement.id);
    const paid = await books();
    assert.equal(paid.summary.liabilities, "0.00");
    await page.reload();
    const recovered = await apply(
      paid.register.find((j) => j.transactionId === direct),
      "REPAYMENT",
      "6.25",
      "1250.25",
      "6.25",
    );
    assert.equal(recovered.register.filter((j) => j.returnMode === "CLEARING").length, 1);
    assert.equal(recovered.summary.expenses, "6.25");
    await apply(opening, "OPENING", "1250.25", "0.00", "6.25");
    stage("browser review-only types");
    const navigation = await page.goto("/dashboard/transactions/new");
    stage("browser transaction form HTTP " + navigation.status());
    const select = page
      .locator("label")
      .filter({ hasText: /^Transaction type/ })
      .locator("select");
    await select.waitFor({ timeout: 20000 });
    stage("browser transaction type restrictions");
    const choices = await select
      .locator("option")
      .evaluateAll((options) => options.map((o) => o.value));
    assert.ok(choices.includes("TRANSFER"));
    for (const type of [
      "ADJUSTMENT",
      "REFUND",
      "TRAVEL_SETTLEMENT",
      "CASH_DEPOSIT",
      "CASH_WITHDRAWAL",
    ])
      assert.ok(!choices.includes(type));
    stage("browser client exceptions");
    assert.deepEqual(errors, []);
    console.log("PASS Chromium blocks free-form adjustments and unsupported settlement types");
  } finally {
    await browser.close();
  }
}
