import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "@playwright/test";
import Excel from "exceljs";
import { PDFDocument, decodePDFRawStream } from "pdf-lib";
export async function verifyClosure({
  db,
  organizationId,
  origin,
  request,
  json,
  provision,
  stage,
  runWorker,
}) {
  const engine = process.env.FLOW_BROWSER || "chromium",
    mode = process.env.FLOW_CASE || "browser";
  const member = await provision("MEMBER", organizationId),
    treasurer = mode === "latency" ? undefined : await provision("TREASURER", organizationId),
    admin = mode === "latency" ? undefined : await provision("CLUB_ADMIN", organizationId);
  const failed = [];
  const test = async (name, fn) => {
    stage(name);
    try {
      await fn();
      console.log("PASS", engine, name);
    } catch (e) {
      failed.push(name);
      console.log(
        "FAIL",
        name,
        e.code || e.name,
        e.safeDetail || "",
        e.stack?.match(/frontend-closure.mjs:\d+/)?.[0],
      );
    }
  };
  const profile = "/api/workspace-settings?kind=profile",
    club = "/api/workspace-settings?kind=club",
    exports = "/api/reports/exports";
  const audit = (action, resourceId) =>
    db.auditLog.count({ where: { organizationId, action, resourceId } });
  const patch = (path, actor, body, statuses = [200]) =>
    request(path, { actor, method: "PATCH", body, statuses });
  const download = (id, actor = treasurer, statuses = [200]) =>
    request(exports + "?download=" + id, { actor, statuses });
  const job = (id) => db.job.findUniqueOrThrow({ where: { id } });
  const queue = (body, key = randomUUID(), statuses = [202]) =>
    request(exports, {
      actor: treasurer,
      method: "POST",
      body: { format: "csv", reason: "Test delivery", ...body },
      extra: { "idempotency-key": key },
      statuses,
    });
  async function drain(id) {
    for (let i = 0; i < 12; i++) {
      const j = await job(id);
      if (!["QUEUED", "PROCESSING"].includes(j.status)) return j;
      await runWorker();
    }
    return job(id);
  }
  const seed = async (count) => {
    const account = await db.treasuryAccount.create({
      data: { organizationId, name: "Club cash" },
    });
    const row = {
      organizationId,
      accountId: account.id,
      createdBy: treasurer.userId,
      amount: "25.50",
      category: "Club",
      type: "INCOME",
      transactionDate: new Date("2026-04-30T23:59:59Z"),
    };
    for (let i = 0; i < count; i += 500)
      await db.transaction.createMany({
        data: Array.from({ length: Math.min(500, count - i) }, (_, j) => ({
          ...row,
          description: "Fixture " + (i + j),
          referenceNumber: "row-" + (i + j),
        })),
      });
    await db.transaction.create({
      data: {
        ...row,
        referenceNumber: "outside",
        description: "Outside",
        transactionDate: new Date("2026-05-01"),
      },
    });
  };
  const range = { from: "2026-04-30", to: "2026-04-30" };
  if (mode === "latency") {
    await test("authenticated profile latency", async () => {
      // Count every response, including limit errors. No automatic retries.
      async function sample() {
        const start = performance.now();
        const r = await fetch(origin + "/api/profile", {
          headers: { cookie: member.cookie },
          redirect: "error",
        });
        if (r.status !== 200) throw Object.assign(new Error(), { safeDetail: "HTTP " + r.status });
        assert.ok((await r.json()).data.identity);
        return performance.now() - start;
      }
      await sample();
      const times = [];
      const start = performance.now();
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          for (let i = 0; i < 25; i++) times.push(await sample());
        }),
      );
      const elapsed = performance.now() - start;
      times.sort((a, b) => a - b);
      assert.equal(times.length, 100);
      console.log(
        "100 requests concurrency 4, p50/p95/p99/max ms",
        ...[49, 94, 98, 99].map((i) => times[i].toFixed(1)),
        "requests/s",
        (100000 / elapsed).toFixed(1),
      );
    });
  } else if (mode === "risks") {
    const other = await db.organization.create({
      data: {
        name: "Other",
        slug: "other",
        institution: "Other",
        contactEmail: "other@example.invalid",
        status: "ACTIVE",
      },
    });
    const foreign = await provision("CLUB_ADMIN", other.id);
    for (const [url, actor, action] of [
      [profile, member, "PROFILE_DETAILS_UPDATED"],
      [club, admin, "CLUB_DETAILS_UPDATED"],
    ])
      await test("concurrent " + action, async () => {
        const snap = await json(url, { actor });
        const save = (name) => ({ ...snap, values: { ...snap.values, name, role: "TREASURER" } });
        await patch(url, actor, save("Invalid"), [422]);
        const body = save("Edited");
        delete body.values.role;
        await patch(url, foreign, body, [409]);
        const result = await Promise.all([1, 2].map(() => patch(url, actor, body, [200, 409])));
        assert.deepEqual(result.map((r) => r.status).sort(), [200, 409]);
        await patch(url, actor, { ...body, values: { ...body.values, name: "Stale" } }, [409]);
        assert.equal((await json(url, { actor })).values.name, "Edited");
        assert.equal(await audit(action), 1);
      });
    await test("authorization and invalid settings", async () => {
      await request(club, { actor: member, statuses: [403] });
      await patch(club, treasurer, {}, [403]);
      const snap = await json(profile, { actor: member });
      await patch(profile, member, { ...snap, values: { name: "Student", phone: "abc" } }, [422]);
      assert.equal(await audit("PROFILE_DETAILS_UPDATED"), 1);
    });
    await test("concurrent delete and repeated restore", async () => {
      const { id } = await db.notification.create({
        data: {
          organizationId,
          userId: member.userId,
          type: "EVENT",
          title: "Test",
          message: "Test",
        },
      });
      const remove = (actor) =>
        request("/api/notifications", {
          actor,
          method: "DELETE",
          body: { id },
          statuses: [200, 400, 403, 404, 409],
        });
      assert.ok(!(await remove(treasurer)).ok);
      const r = await Promise.all([remove(member), remove(member)]);
      assert.equal(r.filter((x) => x.ok).length, 1);
      await patch("/api/notifications", member, { id, action: "UNARCHIVE" }, [400, 404, 409]);
      assert.equal(await audit("NOTIFICATION_DELETE", id), 1);
      assert.equal(await audit("NOTIFICATION_UNARCHIVE", id), 0);
    });
    await test("terminal claim states", async () => {
      const second = await provision("TREASURER", organizationId);
      const account = await db.treasuryAccount.create({
        data: { organizationId, name: "Fixture cash" },
      });
      const transactionDate = new Date().toISOString(),
        amount = "12.00";
      const t = await json("/api/transactions", {
        actor: treasurer,
        method: "POST",
        extra: { "idempotency-key": randomUUID() },
        statuses: [201],
        body: {
          accountId: account.id,
          type: "REIMBURSEMENT_PAYMENT",
          description: "Expense receipt",
          amount,
          category: "Fixture",
          transactionDate,
          referenceNumber: randomUUID(),
        },
      });
      await patch("/api/transactions/" + t.id, treasurer, { action: "SUBMIT" });
      await json("/api/approvals", {
        actor: second,
        method: "POST",
        statuses: [201],
        body: { transactionId: t.id, decision: "APPROVED" },
      });
      for (const status of ["PAID", "REJECTED"]) {
        const { reimbursement: r } = await json("/api/reimbursements", {
          actor: member,
          method: "POST",
          statuses: [201],
          body: {
            amount,
            category: "Fixture",
            description: "Local session workflow",
            expenseDate: transactionDate,
          },
        });
        const path = "/api/reimbursements/" + r.id;
        if (status === "PAID") {
          await patch(path, second, { action: "APPROVE" });
          const settle = () =>
            patch(path, treasurer, { action: "PAY", transactionId: t.id }, [200, 400, 409, 422]);
          const paid = await Promise.all([settle(), settle()]);
          assert.equal(paid.filter((r) => r.ok).length, 1);
          assert.equal(await audit("REIMBURSEMENT_PAID", r.id), 1);
        } else await patch(path, second, { action: "REJECT", comment: "Rejected for testing" });
        await patch(path, treasurer, { action: "APPROVE" }, [400, 409, 422]);
        assert.equal(
          (await db.reimbursement.findUniqueOrThrow({ where: { id: r.id } })).status,
          status,
        );
        assert.equal(await audit("REIMBURSEMENT_APPROVE", r.id), status === "PAID" ? 1 : 0);
      }
      assert.equal(await db.ledgerEntry.count({ where: { transactionId: t.id } }), 1);
    });
    await test("concurrent exports, scoped list and denied downloads", async () => {
      const key = randomUUID();
      const results = await Promise.all([key, key, key].map((k) => queue(range, k)));
      results.push(await queue(range));
      const ids = await Promise.all(results.map(async (r) => (await r.json()).data.id));
      assert.equal(new Set(ids).size, 1);
      await queue({ ...range, format: "pdf" }, key, [409]);
      assert.equal(await audit("REPORT_EXPORT_QUEUED", ids[0]), 1);
      await download(ids[0], member, [403]);
      await download(ids[0], foreign, [404]);
      await download(ids[0], admin, [404]);
      await download(ids[0], treasurer, [409]);
      assert.equal((await json(exports, { actor: foreign })).length, 0);
    });
  } else if (mode === "files") {
    await seed(3000);
    for (const format of ["csv", "xlsx", "pdf"])
      await test("worker " + format, async () => {
        const id = (await (await queue({ ...range, format })).json()).data.id;
        const start = Date.now();
        const work = drain(id);
        const during = await json(profile, { actor: member });
        assert.ok(during.values.name);
        const latency = Date.now() - start;
        const finished = await work;
        console.log(
          format,
          finished.status,
          Date.now() - start,
          "ms worker batch",
          latency,
          "ms profile",
        );
        assert.equal(finished.status, "SUCCEEDED");
        const result = await download(id);
        const bytes = Buffer.from(await result.arrayBuffer());
        if (format === "csv") {
          const s = bytes.toString();
          assert.equal(s.match(/row-/g).length, 3000);
          assert.ok(!s.includes("outside"));
          assert.ok(s.includes("25.50"));
          assert.ok(s.includes("Income,\u20b90.00"));
        } else if (format === "xlsx") {
          const workbook = new Excel.Workbook();
          await workbook.xlsx.load(bytes);
          const rows = workbook.getWorksheet("Data");
          assert.equal(rows.rowCount, 3001);
          assert.equal(rows.getCell("G2").value, 25.5);
        } else {
          const pdf = await PDFDocument.load(bytes);
          assert.ok(
            Buffer.from(decodePDFRawStream(pdf.getPage(0).node.Contents().lookup(0)).decode())
              .toString()
              .includes(Buffer.from("INR 0.00").toString("hex").toUpperCase()),
          );
        }
        await download(id, admin, [404]);
        assert.equal(await audit("REPORT_DOWNLOAD_REQUESTED", id), 1);
        await db.job.update({
          where: { id },
          data: { completedAt: new Date(Date.now() - 86400001) },
        });
        await download(id, treasurer, [410]);
      });
    await test("worker replay after artifact commit", async () => {
      const key = randomUUID();
      const id = (await (await queue(range, key)).json()).data.id;
      const first = await drain(id);
      assert.equal(first.status, "SUCCEEDED");
      assert.equal((await (await queue(range, key)).json()).data.id, id);
      // Reproduce a lost completion acknowledgement on this isolated cluster.
      await db.job.update({
        where: { id },
        data: { status: "QUEUED", completedAt: null, availableAt: new Date(0) },
      });
      const replay = await drain(id);
      assert.equal(replay.status, "SUCCEEDED");
      assert.equal(replay.result.reportExportId, first.result.reportExportId);
      assert.equal(await db.reportExport.count({ where: { organizationId, reportId: id } }), 1);
      assert.ok((await (await download(id)).arrayBuffer()).byteLength > 0);
    });
    await test("missing object", async () => {
      const id = randomUUID(),
        reportId = id;
      await db.report.create({
        data: {
          id,
          organizationId,
          generatedBy: treasurer.userId,
          name: "Missing",
          reportType: "MONTHLY_CLOSE",
          parameters: {},
        },
      });
      const f = await db.reportExport.create({
        data: {
          organizationId,
          reportId,
          exportedBy: treasurer.userId,
          reason: "Test",
          watermarkId: id,
          fileUrl: "missing",
        },
      });
      await db.job.create({
        data: {
          id,
          organizationId,
          type: "REPORT",
          status: "SUCCEEDED",
          completedAt: new Date(),
          payload: { exportRequest: true, requestedBy: treasurer.userId, format: "csv" },
          result: {
            reportId,
            reportExportId: f.id,
            storageKey: "organizations/" + organizationId + "/exports/" + id + "/report.csv",
          },
        },
      });
      await download(id, treasurer, [404]);
    });
    await test("worker terminal failure", async () => {
      const j = await db.job.create({
        data: {
          organizationId,
          type: "REPORT",
          priority: "HIGH",
          maxAttempts: 1,
          payload: {
            exportRequest: true,
            requestedBy: treasurer.userId,
            format: "csv",
            title: "Incomplete",
          },
        },
      });
      const failed = await drain(j.id);
      assert.equal(failed.status, "DEAD");
      assert.equal(
        (await json(exports, { actor: treasurer })).find((x) => x.id === j.id).status,
        "Failed",
      );
      await download(j.id, treasurer, [409]);
    });
  } else {
    const browser = await { chromium, firefox, webkit }[engine].launch();
    try {
      const open = async (actor) => {
        const ctx = await browser.newContext({
          baseURL: origin,
          ignoreHTTPSErrors: origin.startsWith("https://127.0.0.1:"),
        });
        await ctx.addCookies(
          actor.cookie.split("; ").map((pair) => {
            const i = pair.indexOf("=");
            return {
              name: pair.slice(0, i),
              value: pair.slice(i + 1),
              domain: "127.0.0.1",
              path: "/",
              secure: true,
              httpOnly: true,
            };
          }),
        );
        const p = await ctx.newPage();
        p.setDefaultTimeout(12000);
        return p;
      };
      if (mode === "memory") {
        await seed(5000);
        await test("register memory", async () => {
          const p = await open(treasurer);
          const session = await p.context().newCDPSession(p);
          const heap = async () => {
            await session.send("HeapProfiler.collectGarbage");
            return Math.round((await session.send("Runtime.getHeapUsage")).usedSize / 1024);
          };
          await p.goto("/dashboard", { waitUntil: "networkidle" });
          const before = await heap();
          const start = Date.now();
          await p.goto("/dashboard/transactions", { waitUntil: "networkidle" });
          await p.locator(".record-cell").first().waitFor();
          assert.equal(await p.locator(".metric-card strong").first().innerText(), "5001");
          const after = await heap();
          const query = p.locator("input[aria-label^=Search]").first();
          const t = Date.now();
          await query.fill("row-4999");
          assert.equal(await p.locator(".record-cell").count(), 1);
          console.log(
            "register ms",
            t - start,
            "filter ms",
            Date.now() - t,
            "heap KiB",
            before,
            after,
          );
        });
      } else {
        for (const [actor, path, button, field, value] of [
          [member, "profile", "Edit profile", "Full name", "Updated student"],
          [admin, "settings", "Edit club details", "Club name", "Campus club"],
        ]) {
          await test(path + " save cancel reload", async () => {
            const p = await open(actor);
            p.on("response", (r) => {
              if (r.request().method() === "PATCH") console.log("PATCH", r.status());
            });
            await p.goto("/dashboard/" + path, { waitUntil: "networkidle" });
            const edit = p.getByRole("button", { name: button, exact: true });
            await edit.click();
            const name = p.getByLabel(field, { exact: true });
            const original = await name.inputValue();
            await name.fill("Cancelled change");
            await p.getByRole("button", { name: "Cancel", exact: true }).click();
            await edit.click();
            assert.equal(await name.inputValue(), original);
            await name.fill(value);
            await p.getByRole("button", { name: "Save changes" }).click();
            await p.getByText("Changes saved.", { exact: true }).waitFor();
            await p.reload();
            await edit.click();
            assert.equal(await name.inputValue(), value);
            await p.close();
          });
        }
        await test("queue to private download", async () => {
          await seed(4);
          const p = await open(treasurer);
          await p.goto("/dashboard/reports", { waitUntil: "networkidle" });
          await p.getByLabel("Export from (UTC)").fill(range.from);
          await p.getByLabel("Export through (UTC)").fill(range.to);
          await p.getByRole("button", { name: "Queue export" }).click();
          const table = p.getByRole("table", { name: "My background exports" });
          await table.getByText("Pending", { exact: true }).waitFor();
          const [row] = await json(exports, { actor: treasurer });
          const done = await drain(row.id);
          assert.equal(done.status, "SUCCEEDED");
          await p.getByRole("button", { name: "Refresh exports" }).click();
          await table.getByText("Completed", { exact: true }).waitFor();
          const [file] = await Promise.all([
            p.waitForEvent("download"),
            table.getByRole("button", { name: "Download" }).click(),
          ]);
          const csv = await readFile(await file.path(), "utf8");
          assert.equal(csv.match(/row-/g).length, 4);
          assert.ok(!csv.includes("outside"));
          await db.job.createMany({
            data: ["DEAD", "PROCESSING", "RETRYING", "SUCCEEDED"].map((status) => ({
              organizationId,
              status,
              type: done.type,
              payload: done.payload,
              completedAt: status === "SUCCEEDED" ? new Date(Date.now() - 90000000) : null,
            })),
          });
          await p.getByRole("button", { name: "Refresh exports" }).click();
          for (const state of ["Failed", "Processing", "Retrying", "Expired"])
            await table.getByText(state, { exact: true }).waitFor();
          assert.equal(await table.getByRole("button", { name: "Download" }).count(), 1);
        });
      }
    } finally {
      await browser.close();
    }
  }
  stage("closure " + failed.join(","));
  assert.deepEqual(failed, []);
}
