import { chromium, firefox, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";

export async function verifyClub({ db, origin, organizationId, stage, json, request, provision }) {
  console.log("Club browser", process.env.FLOW_BROWSER ?? "chromium");
  const actor = await provision("TREASURER", organizationId);
  const member = await provision("MEMBER", organizationId);
  const other = await provision("MEMBER", organizationId);
  const officer = await provision("TREASURER", organizationId);
  const account = await db.treasuryAccount.create({ data: { organizationId, name: "Club cash" } });
  const event = await json("/api/events", {
    actor,
    method: "POST",
    statuses: [201],
    body: { name: "Club fair", startDate: new Date(), endDate: new Date(Date.now() + 86400000) },
  });
  const membership = await db.membership.findFirstOrThrow({
    where: { userId: member.userId, organizationId },
  });
  const browser = await { chromium, firefox, webkit }[
    process.env.FLOW_BROWSER ?? "chromium"
  ].launch();
  async function pageFor(a) {
    const context = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: /^https:\/\/127\.0\.0\.1:\d+$/.test(origin),
      viewport: { width: 390, height: 844 },
    });
    await context.addCookies(
      a.cookie.split("; ").map((pair) => {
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
    page.on("dialog", (d) => d.accept("Confirmed correction"));
    page.setDefaultTimeout(13000);
    return page;
  }
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const file = {
    name: "bill.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  };
  const image = sharp({ create: { width: 10, height: 10, channels: 3, background: "white" } });
  const png = { name: "bill.png", mimeType: "image/png", buffer: await image.png().toBuffer() };
  const jpg = { name: "bill.jpeg", mimeType: "image/jpeg", buffer: await image.jpeg().toBuffer() };
  const upload = async (page, files) => {
    for (const f of files) {
      stage("upload " + f.name);
      const r = page.waitForResponse(
        (r) => r.url().endsWith("/api/evidence") && r.request().method() === "POST",
        { timeout: 60000 },
      );
      await page.locator("[type=file]").setInputFiles(f);
      const response = await r;
      if (response.status() !== 201)
        throw Object.assign(Error(), {
          safeDetail: "upload " + response.status() + " " + (await response.json()).error?.code,
        });
      stage("uploaded " + f.name);
      await page
        .locator(".club-files")
        .getByText("Uploaded " + f.name, { exact: false })
        .first()
        .waitFor();
    }
  };
  const submit = async (page, url, button, status = 201) => {
    stage("submitting " + button);
    const response = page.waitForResponse(
      (r) => r.url().endsWith(url) && ["PATCH", "POST"].includes(r.request().method()),
    );
    await page.getByRole("button", { name: button, exact: true }).click();
    const r = await response;
    if (r.status() !== status)
      throw Object.assign(Error(), {
        safeDetail: button + " HTTP " + r.status() + " " + (await r.json()).error?.code,
      });
    return (await r.json()).data;
  };
  const approve = (id) =>
    json("/api/approvals", {
      actor: officer,
      method: "POST",
      statuses: [201],
      body: { transactionId: id, decision: "APPROVED" },
    });
  try {
    const m = await pageFor(member),
      t = await pageFor(actor);
    if (process.env.FLOW_FILE_UI === "true") {
      stage("browser document upload");
      await m.goto("/dashboard/documents");
      await m.getByText("No documents yet", { exact: true }).waitFor();
      m.on("response", (r) => {
        if (r.status() >= 400) console.log("Document HTTP", r.status());
      });
      const registration = m.waitForResponse(
        (r) => new URL(r.url()).pathname === "/api/documents" && r.request().method() === "POST",
      );
      const put = m
        .waitForResponse((r) => r.url().endsWith("/upload") && r.request().method() === "POST")
        .catch(() => null);
      await m.locator("input[type=file]").setInputFiles(file);
      const record = await registration;
      assert.equal(record.status(), 201);
      const id = (await record.json()).data.id;
      const stored = await put;
      assert.ok(stored);
      if (stored.status() !== 200)
        throw Object.assign(Error(), { safeDetail: "Transfer HTTP " + stored.status() });
      const result = (await stored.json()).data;
      assert.equal(result.id, id);
      assert.ok(!result.uploadUrl);
      await m.locator("tbody").getByText("SCANNING", { exact: true }).waitFor();
      const doc = await db.document.findUniqueOrThrow({ where: { id } });
      assert.equal(doc.status, "SCANNING");
      assert.equal(doc.fileSize, file.buffer.length);
      const pipeline = await db.job.findMany({ where: { organizationId } });
      assert.equal(pipeline.filter((j) => j.payload?.documentId === id).length, 3);
      await request("/api/documents/" + id + "/download?file=1", {
        actor: member,
        statuses: [409],
      });
      await request("/api/documents/" + id + "/upload", {
        actor: other,
        method: "POST",
        statuses: [404],
      });
      await m.getByLabel("Search file names").fill("missing-query");
      await m.getByText("No matching documents").waitFor();
      console.log(
        "PASS Chromium same-origin document upload, queued scans, pending download denial, second member denial and search",
      );
      return;
    }
    stage("member form");
    await m.goto("/dashboard/reimbursements/new");
    await m
      .locator('select option[value="' + event.id + '"]')
      .first()
      .waitFor({ state: "attached" });
    const input = (p, key) =>
      p.locator("label").filter({ hasText: key }).locator("input,select,textarea").first();
    await input(m, "Amount").fill("5");
    await input(m, "Category").fill("Travel");
    await input(m, "Claim description").fill("Club fair travel");
    await input(m, "Expense date").fill("2026-01-01");
    await input(m, "Club event").selectOption(event.id);
    stage("receipt file checks");
    const invalid = m.waitForResponse((r) => r.url().endsWith("/api/evidence"));
    await m.locator("[type=file]").setInputFiles({ ...png, buffer: Buffer.from("not an image") });
    const bad = await invalid;
    assert.ok([409].includes(bad.status()));
    await upload(m, [file, png]);
    stage("receipt submission");
    assert.equal(await m.locator("form :invalid").count(), 0);
    const { reimbursement: claim } = await submit(m, "/api/reimbursements", "Save to workspace");
    assert.equal(claim.eventId, event.id);
    assert.equal(await db.reimbursementReceipt.count({ where: { reimbursementId: claim.id } }), 2);
    const list = await json("/api/evidence?reimbursementId=" + claim.id, { actor });
    assert.equal(list.files.length, 2);
    const path = "/api/evidence/" + list.files.find((f) => f.fileName === file.name).id;
    const download = await request(path + "?download", { actor });
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), file.buffer);
    await request(path, { actor: other, statuses: [403] });
    await request("/api/evidence?reimbursementId=" + claim.id, { actor: other, statuses: [403] });
    await t.goto("/dashboard/reimbursements");
    await submit(t, "/api/reimbursements/" + claim.id, "Approve", 200);
    assert.equal(
      (await json("/api/dashboard", { actor })).eventFinances.find((e) => e.id === event.id)
        .expense,
      "5.00",
    );
    assert.equal(
      (await json("/api/events/" + event.id + "/finance", { actor })).summary.expense,
      "5.00",
    );
    stage("reviewer view and receipt links");
    await t.goto("/dashboard/reimbursements");
    await t.getByRole("button", { name: "2 receipts" }).click();
    await t
      .locator('a[href="' + path + '"]')
      .first()
      .waitFor();
    console.log(
      "PASS private PDF and PNG, invalid content, owner isolation, reviewer download, event claim and expense",
    );
    stage("linked reimbursement payment");
    await t.getByRole("link", { name: "Record payment" }).click();
    await t.waitForLoadState("networkidle");
    await t
      .locator("option:checked")
      .filter({ hasText: "Club fair travel" })
      .waitFor({ state: "attached" });
    assert.equal(Number(await t.getByLabel("Amount", { exact: true }).inputValue()), 5);
    await input(t, "Payment reference").fill(randomUUID());
    const payment = await submit(t, "/api/transactions", "Submit for review");
    await t.getByText("Transaction submitted for policy review.").waitFor();
    const review = await pageFor(officer);
    await review.goto("/dashboard/approvals");
    await review.getByRole("button", { name: "Approve request", exact: true }).click();
    await submit(review, "/api/approvals", "Confirm decision");
    stage("member paid status and retained receipt");
    await m.goto("/dashboard/reimbursements");
    await m.locator("tbody").getByText("PAID", { exact: true }).waitFor();
    assert.equal(
      (await db.reimbursement.findUniqueOrThrow({ where: { id: claim.id } })).transactionId,
      payment.id,
    );
    assert.deepEqual(
      Buffer.from(await (await request(path, { actor: member })).arrayBuffer()),
      file.buffer,
    );
    console.log(
      "PASS browser claim review, payment draft, independent confirmation, paid member status and retained receipt",
    );
    stage("reject and filter");
    const { reimbursement: denied } = await json("/api/reimbursements", {
      actor: member,
      method: "POST",
      statuses: [201],
      body: {
        amount: "2.50",
        category: "Travel",
        description: "Unapproved travel",
        expenseDate: new Date().toISOString(),
      },
    });
    await t.goto("/dashboard/reimbursements");
    await submit(t, "/api/reimbursements/" + denied.id, "Reject", 200);
    await m.reload();
    await m.locator("tbody").getByText("REJECTED", { exact: true }).waitFor();
    await m.getByLabel("Claim status").selectOption("REJECTED");
    assert.equal(await m.locator("tbody tr").count(), 1);
    assert.equal(await m.getByRole("button", { name: "Approve", exact: true }).count(), 0);
    assert.equal(
      (await db.reimbursement.findUniqueOrThrow({ where: { id: denied.id } })).transactionId,
      null,
    );
    console.log("PASS rejection, member filter, no settlement");
    if (process.env.FLOW_CLAIMS_ONLY === "true") return;
    await new Promise((resolve) => setTimeout(resolve, 61000));
    stage("budget creation");
    await t.goto("/dashboard/budgets/new");
    await t.waitForLoadState("networkidle");
    await input(t, "Budget name").fill("Club activities");
    await input(t, "Total allocation").fill("50");
    await input(t, "Start date").fill("2026-01-01");
    await input(t, "End date").fill("2027-12-31");
    await input(t, "Initial category").fill("Food");
    const budget = await submit(t, "/api/budgets", "Save to workspace");
    await t.goto("/dashboard/budgets/" + budget.id);
    stage("budget detail");

    await input(t, "New category").fill("Print");
    await input(t, "Additional allocation").fill("25");
    const cat = await submit(t, "/api/budgets/" + budget.id, "Add category", 200);
    await t.locator('input[name="category"][value="Print"]').waitFor();
    const edit = t.locator("form").filter({ has: t.locator('input[value="Print"]') });
    await edit.locator("input[name=category]").fill("Banners");
    const renamed = t.waitForResponse(
      (r) => r.url().endsWith("/api/budgets/" + budget.id) && r.request().method() === "PATCH",
    );
    await t.getByRole("button", { name: "Save category", exact: true }).nth(1).click();
    assert.equal((await renamed).status(), 200);
    stage("transaction draft and evidence");
    await t.goto("/dashboard/transactions/new");
    await t.waitForLoadState("networkidle");
    await input(t, "Linked budget").selectOption(budget.id);
    await input(t, "Category").selectOption({ label: "Banners" });
    await input(t, "Linked event").selectOption(event.id);
    await t.getByLabel("Amount", { exact: true }).fill("12.50");
    await input(t, "Description").fill("Club fair banners");
    await input(t, "Payment reference").fill(randomUUID());
    await upload(t, [jpg]);
    const tx = await submit(t, "/api/transactions", "Save draft");
    await t.goto("/dashboard/transactions/" + tx.id);
    await upload(t, [png]);
    await submit(t, "/api/evidence", "Save attachments", 200);
    assert.equal(await db.transactionAttachment.count({ where: { transactionId: tx.id } }), 2);
    const attached = await json("/api/evidence?transactionId=" + tx.id, { actor: officer });
    const txFile = "/api/evidence/" + attached.files.find((f) => f.fileName === jpg.name).id;
    assert.deepEqual(
      Buffer.from(await (await request(txFile, { actor: officer })).arrayBuffer()),
      jpg.buffer,
    );
    await request(txFile, { actor: member, statuses: [403] });
    await json("/api/transactions/" + tx.id, {
      actor,
      method: "PATCH",
      body: { action: "SUBMIT" },
    });
    await approve(tx.id);
    const category = await db.budgetCategory.findUniqueOrThrow({ where: { id: cat.id } });
    assert.equal(category.remainingAmount.toFixed(2), "12.50");
    assert.equal((await json("/api/dashboard", { actor })).metrics.budgetUtilizationPercent, "17");
    await request("/api/budgets/" + budget.id, {
      actor,
      method: "PATCH",
      body: { action: "EDIT", categoryId: cat.id, category: "Other", active: true },
      statuses: [409],
    });
    await json("/api/budgets/" + budget.id, {
      actor,
      method: "PATCH",
      body: { action: "EDIT", categoryId: cat.id, category: "Banners", active: false },
    });
    await request("/api/transactions", {
      actor,
      method: "POST",
      statuses: [422],
      extra: { "idempotency-key": randomUUID() },
      body: {
        type: "EXPENSE",
        accountId: account.id,
        category: "Banners",
        linkedBudgetId: budget.id,
        amount: "2",
        referenceNumber: randomUUID(),
        description: "Inactive allocation",
        transactionDate: new Date().toISOString(),
      },
    });
    assert.equal(
      await db.auditLog.count({
        where: { organizationId, resourceId: tx.id, action: "TRANSACTION_FILES_ADDED" },
      }),
      1,
    );
    console.log(
      "PASS custom allocation, category lock and deactivation, spend, draft JPEG and PNG, reviewer retrieval and member denial",
    );
    stage("dues form");
    await new Promise((resolve) => setTimeout(resolve, 61000));
    await t.goto("/dashboard/dues");
    await t.getByText("New request", { exact: true }).click();
    await t.locator("[name=memberId]").selectOption(membership.id);
    await t.locator("[name=eventId]").selectOption(event.id);
    await t.locator("[name=title]").fill("Fair entry");
    await t.locator("[name=expected]").fill("10");
    await t.locator("[name=dueDate]").fill("2026-01-01");
    const due = await submit(t, "/api/dues", "Assign request");
    const read = async () =>
      (await json("/api/dues", { actor: member })).rows.find((r) => r.id === due.id);
    const audit = async () => {
      const a = await json("/api/accounting", { actor });
      assert.ok(a.complete);
      assert.equal(a.summary.debit, a.summary.credit);
      return a.summary;
    };
    assert.equal((await audit()).income, "0.00");
    assert.equal((await read()).overdue, true);
    assert.equal((await json("/api/dues", { actor: other })).rows.length, 0);
    await request("/api/dues", { actor: member, method: "POST", body: {}, statuses: [403] });
    stage("dues first receipt");
    await t.locator("summary").filter({ hasText: "Fair entry" }).click();
    await t.locator("[name=amount]").fill("4.50");
    const ref = randomUUID();
    await t.locator("[name=referenceNumber]").fill(ref);
    const p = await submit(t, "/api/transactions", "Record payment");
    await t.getByText(/Receipt submitted/).waitFor();
    assert.equal((await read()).paid, "0.00");
    await approve(p.id);
    assert.equal((await read()).paid, "4.50");
    assert.equal((await read()).status, "Partially paid");
    await m.goto("/dashboard/dues");
    await m.getByRole("combobox", { name: "Status", exact: true }).selectOption("Partially paid");
    await m.locator("summary").filter({ hasText: "Partially paid - Overdue" }).waitFor();
    await m.getByRole("combobox", { name: "Status", exact: true }).selectOption("Paid");
    await m.getByText("No matching contribution requests.").waitFor();
    assert.equal((await audit()).income, "4.50");
    const payload = {
      dueId: due.id,
      accountId: account.id,
      amount: "5.50",
      type: "MEMBERSHIP_COLLECTION",
      description: "Fair entry",
      category: "Contributions",
      linkedEventId: event.id,
      referenceNumber: ref,
      transactionDate: new Date().toISOString(),
    };
    const create = {
      actor,
      method: "POST",
      extra: { "idempotency-key": randomUUID() },
      body: payload,
    };
    await request("/api/transactions", { ...create, statuses: [409] });
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const op = {
        ...create,
        extra: { "idempotency-key": randomUUID() },
        body: { ...payload, referenceNumber: randomUUID() },
      };
      const tx = await json("/api/transactions", { ...op, statuses: [201] });
      assert.equal((await json("/api/transactions", op)).id, tx.id);
      ids.push(tx.id);
      await json("/api/transactions/" + tx.id, {
        actor,
        method: "PATCH",
        body: { action: "SUBMIT" },
      });
    }
    const attempts = await Promise.all(
      ids.map((transactionId) =>
        request("/api/approvals", {
          actor: officer,
          method: "POST",
          body: { transactionId, decision: "APPROVED" },
          statuses: [201, 409],
        }),
      ),
    );
    assert.equal(attempts.filter((x) => x.status === 201).length, 1);
    assert.equal((await audit()).income, "10.00");
    const report = (await json("/api/events/" + event.id + "/finance", { actor })).summary;
    assert.equal(report.income, "10.00");
    assert.equal(report.expense, "17.50");
    assert.equal((await read()).status, "Paid");
    assert.equal((await read()).outstanding, "0.00");
    stage("posted event expenses in Chromium");
    await t.goto("/dashboard/events/" + event.id);
    await t.getByRole("button", { name: "Finances", exact: true }).click();
    await t
      .getByText(/17\.50/)
      .first()
      .waitFor();
    await t.goto("/dashboard");
    await t
      .locator(".dues-summary")
      .filter({ hasText: /Collected .*10\.00/ })
      .waitFor();
    stage("member paid history");
    await m.goto("/dashboard/dues");
    await m.getByText("Paid", { exact: true }).filter({ visible: true }).first().waitFor();
    await json("/api/transactions/" + p.id, {
      actor,
      method: "PATCH",
      body: { action: "REVERSE", reason: "Incorrect payment entry" },
    });
    assert.equal((await read()).outstanding, "4.50");
    assert.equal((await audit()).income, "5.50");
    console.log(
      "PASS assigned, overdue, partial, paid, race, replay, reversal and balanced contribution journals",
    );
    const foreign = await db.organization.create({
      data: {
        name: "Other",
        slug: "other",
        institution: "Fixture",
        contactEmail: "other@example.invalid",
        status: "ACTIVE",
      },
    });
    const outsider = await provision("MEMBER", foreign.id);
    await request(path, { actor: outsider, statuses: [404] });
    await request("/api/reimbursements", {
      actor: outsider,
      method: "POST",
      body: {
        amount: "2",
        eventId: event.id,
        category: "Club",
        description: "Other event",
        expenseDate: "2026-01-01",
      },
      statuses: [404],
    });
    console.log("PASS foreign event and attachment denied");
  } catch (e) {
    console.log(
      "test error",
      e.name,
      e.stack
        ?.split("\n")
        .find((l) => l.includes("club-workflows.mjs"))
        ?.match(/mjs:\d+/)?.[0],
    );
    throw e;
  } finally {
    await browser.close();
  }
}
