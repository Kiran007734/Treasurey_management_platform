import { chromium } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { stagingOrigin, verifyHealth } from "./staging-health.mjs";

// All browser sessions are temporary. Operators complete sign-in and MFA in each window.
async function main() {
  const origin = stagingOrigin();
  const org = process.env.FLOW_STAGING_ORG_ID;
  const otherOrg = process.env.FLOW_STAGING_OTHER_ORG_ID;
  if (!org || !otherOrg || org === otherOrg || !process.stdin.isTTY) throw new Error();
  await verifyHealth();
  const browser = await chromium.launch({ headless: false });
  const input = createInterface({ input: process.stdin, output: process.stdout });
  const sessions = {};
  const identities = new Set();
  try {
    for (const label of [
      "platform-admin",
      "club-admin",
      "treasurer",
      "president",
      "secretary",
      "faculty-coordinator",
      "member",
      "second-treasurer",
      "other-treasurer",
    ]) {
      const role = label.endsWith("treasurer") ? "treasurer" : label;
      const ctx = await browser.newContext({ baseURL: origin });
      const page = await ctx.newPage();
      await page.goto("/login/" + role);
      await input.question(
        "Complete " + label + " sign-in and workspace selection, then press Enter. ",
      );
      const csrf = (await (await ctx.request.get("/api/auth/csrf")).json()).data?.token;
      if (!csrf) throw new Error();
      const call = async (path, method = "GET", data, extra = {}, expectedStatuses) => {
        const send = () => ctx.request.fetch(path, {
          method,
          data,
          maxRedirects: 0,
          headers: { origin, "x-csrf-token": csrf, ...extra },
        });
        let response = await send();
        if (response.status() === 429) {
          await response.dispose();
          await delay(61_000);
          response = await send();
        }
        if (expectedStatuses) {
          assert.ok(
            expectedStatuses.includes(response.status()),
            label + " " + path + " returned " + response.status(),
          );
          return response.status();
        }
        if (!response.ok()) {
          console.error(label, method, path.split("?")[0], response.status());
          throw new Error();
        }
        return (await response.json()).data;
      };
      const access = await call("/api/auth/session");
      assert.ok(!identities.has(access.user.id));
      identities.add(access.user.id);
      if (role === "platform-admin") await call("/api/platform/organizations");
      else {
        const selected = (await ctx.cookies(origin)).find(
          (c) => c.name === "flow_active_membership",
        )?.value;
        const expected = role.toUpperCase().replaceAll("-", "_");
        const target = label === "other-treasurer" ? otherOrg : org;
        assert.ok(
          access.workspaces.some(
            (w) =>
              w.organizationId === target && w.membershipId === selected && w.role === expected,
          ),
        );
        assert.equal((await call("/api/profile")).workspace.role, expected);
      }
      sessions[label] = call;
      console.log("PASS staging role " + label);
    }
    const run = randomUUID();
    const treasury = sessions.treasurer;
    const reviewer = sessions["second-treasurer"];
    const account = await treasury("/api/accounts", "POST", {
      name: "Acceptance " + run,
      accountType: "CASH",
    });
    const expense = {
      accountId: account.id,
      amount: "1.00",
      category: "Acceptance",
      type: "REIMBURSEMENT_PAYMENT",
      description: "Controlled staging workflow",
      referenceNumber: run,
      transactionDate: new Date().toISOString(),
    };
    const key = { "idempotency-key": run };
    const tx = await treasury("/api/transactions", "POST", expense, key);
    assert.equal((await treasury("/api/transactions", "POST", expense, key)).id, tx.id);
    await treasury("/api/transactions/" + tx.id, "PATCH", { action: "SUBMIT" });
    const approve = () =>
      reviewer(
        "/api/approvals",
        "POST",
        { transactionId: tx.id, decision: "APPROVED" },
        {},
        [201, 400, 409, 422],
      );
    const decisions = await Promise.all([approve(), approve()]);
    assert.equal(decisions.filter((status) => status === 201).length, 1);
    const posted = await treasury("/api/transactions/" + tx.id);
    assert.equal(posted.ledgerEntries.length, 1);
    assert.equal(posted.ledgerEntries[0].entryType, "DEBIT");
    assert.equal(Number(posted.ledgerEntries[0].amount), 1);
    await sessions["other-treasurer"]("/api/transactions/" + tx.id, "GET", undefined, {}, [404]);
    const notifications = await treasury("/api/notifications");
    assert.ok(
      notifications.items.some((item) => item.resourceId === tx.id && item.organizationId === org),
    );
    const rejected = await treasury(
      "/api/transactions",
      "POST",
      { ...expense, referenceNumber: randomUUID() },
      { "idempotency-key": randomUUID() },
    );
    await treasury("/api/transactions/" + rejected.id, "PATCH", { action: "SUBMIT" });
    await reviewer("/api/approvals", "POST", {
      transactionId: rejected.id,
      decision: "REJECTED",
      comment: "Acceptance receipt review",
    });
    const refused = await treasury("/api/transactions/" + rejected.id);
    assert.equal(refused.status, "REJECTED");
    assert.equal(refused.ledgerEntries.length, 0);
    const { reimbursement } = await sessions.member("/api/reimbursements", "POST", {
      amount: expense.amount,
      description: expense.description,
      category: expense.category,
      expenseDate: expense.transactionDate,
    });
    const path = "/api/reimbursements/" + reimbursement.id;
    await reviewer(path, "PATCH", { action: "APPROVE" });
    await treasury(path, "PATCH", { action: "PAY", transactionId: tx.id });
    assert.equal((await sessions.member(path)).status, "PAID");
    const budget = await sessions["club-admin"]("/api/budgets", "POST", {
      name: "Acceptance " + run,
      totalAllocated: "10",
      startDate: new Date(),
      endDate: new Date(Date.now() + 86400000),
      categories: [{ category: "Acceptance", allocatedAmount: "10" }],
    });
    const details = await sessions.president("/api/budgets/" + budget.id);
    await sessions.president("/api/budgets/" + budget.id, "PATCH", {
      action: "ADJUST",
      categoryId: details.categories[0].id,
      newAmount: "12",
      reason: "Staging acceptance",
    });
    assert.equal(
      Number((await sessions.president("/api/budgets/" + budget.id)).totalAllocated),
      12,
    );
    console.log(
      "PASS staging transaction replay and approval, reimbursement payment and budget adjustment",
    );
  } finally {
    input.close();
    await browser.close();
  }
}
main().catch(() => {
  console.error("Staging role acceptance failed.");
  process.exitCode = 1;
});
