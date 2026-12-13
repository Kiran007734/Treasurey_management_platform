import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, firefox, webkit } from "@playwright/test";
import Excel from "exceljs";
import { PDFDocument, decodePDFRawStream } from "pdf-lib";
export async function verifyGaps({ db, organizationId, origin, request, json, provision, stage }) {
  const edits = process.env.FLOW_EDITS_ONLY === "true";
  const lifecycle = edits || process.env.FLOW_LIFECYCLE_ONLY === "true";
  const volume = process.env.FLOW_VOLUME_ONLY === "true";
  const engine = process.env.FLOW_BROWSER || "chromium";
  const actor = await provision("TREASURER", organizationId);
  const admin = await provision("CLUB_ADMIN", organizationId);
  const member = await provision("MEMBER", organizationId);
  const patch = (path, body, user = member, statuses = [200]) =>
    request(path, { actor: user, method: "PATCH", body, statuses });
  const log = async (action) =>
    assert.ok(await db.auditLog.count({ where: { organizationId, action } }), action);
  const n = "/api/notifications",
    prefs = n + "/preferences",
    exp = "/api/reports/export";
  const userId = member.userId;
  const checks = [];
  const test = async (name, fn) => {
    stage(name);
    try {
      await fn();
      console.log("PASS", engine, name);
    } catch (e) {
      checks.push(name);
      console.log(
        "FAIL",
        engine,
        name,
        e.code || e.name,
        e.safeDetail || "",
        e.stack?.match(/frontend-gaps.mjs:\d+/)?.[0],
      );
    }
  };
  const row = await db.membership.findFirstOrThrow({ where: { organizationId, userId } });
  const account = await db.treasuryAccount.create({
    data: { name: "Fixture cash", organizationId },
  });
  const ref = randomUUID(),
    transactionDate = new Date("2025-04-01T02:00:00Z");
  const tx = {
    accountId: account.id,
    amount: "31.50",
    type: "INCOME",
    description: "Fixture receipt",
    category: "Receipt",
    referenceNumber: ref,
    transactionDate,
  };
  let batch;
  if (!lifecycle) {
    if (!volume && engine === "chromium") {
      await test("preferences", async () => {
        const body = {
          category: "EVENT",
          channel: "EMAIL",
          enabled: false,
          frequency: "DAILY",
          digestHour: 9,
        };
        await patch(prefs, { ...body, digestHour: 24 }, member, [422]);
        await patch(prefs, body);
        await patch(prefs, { ...body, enabled: true });
        const data = await json(prefs, { actor: member });
        assert.equal(data.length, 1);
        assert.equal(data[0].enabled, true);
        assert.equal(data[0].digestHour, 9);
        assert.equal((await json(prefs, { actor })).length, 0);
        await log("NOTIFICATION_PREFERENCE_UPDATED");
      });
      await test("notification lifecycle", async () => {
        const { id } = await db.notification.create({
          data: { organizationId, userId, type: "EVENT", title: "Fair", message: "Fixture" },
        });
        await patch(n, { id, action: "ARCHIVE" }, actor, [400, 403, 404]);
        await patch(n, { id, action: "ARCHIVE" });
        assert.ok(!(await json(n, { actor: member })).items.some((x) => x.id === id));
        assert.ok(
          (await json(n + "?archived=true", { actor: member })).items.some((x) => x.id === id),
        );
        await patch(n, { id, action: "UNARCHIVE" });
        assert.ok((await json(n, { actor: member })).items.some((x) => x.id === id));
        await request(n, { method: "DELETE", body: { id }, actor: member });
        assert.ok((await db.notification.findUniqueOrThrow({ where: { id } })).deletedAt);
        for (const a of ["ARCHIVE", "UNARCHIVE", "DELETE"]) await log("NOTIFICATION_" + a);
      });
      await test("integration settings", async () => {
        const path = "/api/integrations",
          body = { provider: "SLACK", configuration: { label: "Fixture" } };
        await request(path, { actor: member, method: "POST", body, statuses: [403] });
        await request(path, { actor: admin, method: "POST", body });
        assert.equal((await json(path, { actor: admin }))[0].configuration.label, "Fixture");
        await log("INTEGRATION_CONFIGURATION_SAVED");
      });
      await test("posted receipt", async () => {
        const t = await json("/api/transactions", {
          actor,
          method: "POST",
          body: tx,
          statuses: [201],
          extra: { "idempotency-key": randomUUID() },
        });
        await patch("/api/transactions/" + t.id, { action: "SUBMIT" }, actor);
        const other = await provision("TREASURER", organizationId);
        await request("/api/approvals", {
          actor: other,
          method: "POST",
          body: { transactionId: t.id, decision: "APPROVED" },
          statuses: [201],
        });
      });
    }
    batch = Array.from({ length: engine === "chromium" ? 1000 : 5 }, (_, i) => ({
      i,
      id: randomUUID(),
      label: "Fixture " + String(i).padStart(4, "0"),
    }));
    const bulk = async (model, fn) => {
      stage("seed " + model);
      await db[model].createMany({ data: batch.map(fn) });
    };
    await bulk("transaction", ({ i, label }) => ({
      ...tx,
      organizationId,
      createdBy: actor.userId,
      description: i === 0 ? '=cell,"quoted"' : label,
      referenceNumber: "draft-" + i,
      transactionDate: new Date("2024-02-29T23:59:59Z"),
    }));
    if (engine === "chromium") {
      await bulk("user", ({ id, label }) => ({ id, name: label, email: id + "@example.invalid" }));
      await bulk("membership", ({ id }) => ({ organizationId, userId: id, role: "MEMBER" }));
      await bulk("event", ({ label }) => ({
        organizationId,
        name: label,
        createdBy: actor.userId,
        startDate: transactionDate,
        endDate: transactionDate,
      }));
      await bulk("document", ({ label, i }) => ({
        organizationId,
        fileName: label + ".pdf",
        fileSize: 512,
        fileUrl: label,
        storageKey: label,
        documentType: "GENERAL",
        uploadedBy: actor.userId,
        status: i === 0 ? "ARCHIVED" : "APPROVED",
      }));
      await bulk("reimbursement", ({ label }) => ({
        organizationId,
        memberId: row.id,
        description: label,
        category: "Travel",
        amount: "2.25",
      }));
      await bulk("clubDue", ({ label }) => ({
        organizationId,
        memberId: row.id,
        createdBy: actor.userId,
        title: label,
        expected: "2.25",
        dueDate: transactionDate,
      }));
      await bulk("notification", ({ label }) => ({
        organizationId,
        userId,
        type: "EVENT",
        title: label,
        message: label,
      }));
      if (!volume) {
        await test("archive documents", async () => {
          const path = "/api/documents?status=ARCHIVED";
          assert.equal((await json(path, { actor })).length, 1);
          assert.equal((await json(path, { actor: member })).length, 0);
          assert.equal((await json("/api/documents?search=0999", { actor })).length, 1);
        });
        await test("membership lifecycle", async () => {
          const { id: membershipId } = await db.membership.findFirstOrThrow({
            where: { userId: batch[0].id },
          });
          const change = (status, who = admin, statuses) =>
            patch("/api/members", { membershipId, status }, who, statuses);
          await change("REMOVED", member, [403]);
          await change("INVALID", admin, [422]);
          for (const s of ["SUSPENDED", "ACTIVE", "REMOVED"]) {
            await change(s);
            assert.equal(
              (await db.membership.findUniqueOrThrow({ where: { id: membershipId } })).status,
              s,
            );
          }
          await log("MEMBER_STATUS_CHANGED");
        });
        for (const kind of [
          "transactions",
          "members",
          "events",
          "documents",
          "reimbursements",
          "dues",
          "notifications",
        ])
          await test(kind + " API", async () => {
            const start = performance.now(),
              data = await json("/api/" + kind + (kind === "transactions" ? "?limit=200" : ""), {
                actor: kind === "notifications" ? member : kind === "members" ? admin : actor,
              });
            const list = data.rows ?? data.items ?? data;
            console.log(kind, list.length, Math.round(performance.now() - start), "ms");
            assert.ok(list.length >= 100);
            if (kind === "notifications") {
              assert.ok(data.unreadCount >= 1000);
            }
          });
      }
    }
  }
  const browser = await { chromium, firefox, webkit }[engine].launch();
  try {
    const open = async (user) => {
      const ctx = await browser.newContext({
        baseURL: origin,
        ignoreHTTPSErrors: origin.startsWith("https://127.0.0.1:"),
      });
      await ctx.addCookies(
        user.cookie.split("; ").map((pair) => {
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
      const page = await ctx.newPage();
      page.on("response", (r) => {
        if (r.status() >= 400)
          console.log(
            "Browser HTTP",
            r.status(),
            new URL(r.url()).pathname.split("/").slice(0, 3).join("/"),
          );
      });
      page.setDefaultTimeout(9000);
      return page;
    };
    const p = await open(actor);
    if (edits) {
      await test("event snapshot, cancellation and historical access", async () => {
        const event = await db.event.create({
          data: {
            organizationId,
            name: "Historic fixture",
            createdBy: actor.userId,
            startDate: new Date("2026-01-01"),
            endDate: new Date("2026-01-02"),
          },
        });
        const path = "/api/events/" + event.id;
        await p.goto("/dashboard/events/" + event.id);
        const save = p.getByRole("button", { name: "Save event finance" });
        const form = p.locator("form").filter({ has: save });
        for (const [label, value] of [
          ["Budget", "50"],
          ["Income", "20"],
          ["Expense", "9.75"],
        ])
          await form.getByLabel(label, { exact: true }).fill(value);
        await save.click();
        await p.getByText("Event financial summary saved and audited.").waitFor();
        const data = await json(path + "/finance", { actor });
        assert.equal(Number(data.persistedSummary.expense), 9.75);
        assert.equal(Number(data.summary.expense), 0);
        await patch(path, { action: "CANCEL" }, member, [403]);
        p.once("dialog", (d) => d.accept());
        await p.getByRole("button", { name: "Cancel event" }).click();
        await p.getByText(/Event status updated/).waitFor();
        await p.reload();
        await p
          .getByText(/cancelled/i)
          .first()
          .waitFor();
        assert.equal(await save.count(), 0);
        await patch(path, { action: "CANCEL" }, actor, [400, 409, 422]);
        assert.equal((await json(path, { actor })).status, "CANCELLED");
        await log("EVENT_FINANCE_UPDATED");
        await log("EVENT_CANCEL");
      });
      await test("category edits and deactivation confirmation", async () => {
        const b = await db.budget.create({
          data: {
            organizationId,
            name: "Active budget",
            scope: "CUSTOM",
            totalAllocated: "50",
            startDate: new Date("2026-01-01"),
            endDate: new Date("2026-12-31"),
            createdBy: actor.userId,
          },
        });
        const cat = await db.budgetCategory.create({
          data: {
            organizationId,
            budgetId: b.id,
            category: "Supplies",
            allocatedAmount: "50",
            remainingAmount: "50",
          },
        });
        await p.goto("/dashboard/budgets/" + b.id);
        const save = p.getByRole("button", { name: "Save category", exact: true });
        const form = p.locator("form").filter({ has: save });
        await form.locator("[name=category]").fill("Equipment");
        await form.getByRole("checkbox").uncheck();
        p.once("dialog", (d) => d.dismiss());
        await save.click();
        assert.equal(
          (await db.budgetCategory.findUniqueOrThrow({ where: { id: cat.id } })).active,
          true,
        );
        p.once("dialog", (d) => d.accept());
        await save.click();
        await form.locator('input[value="Equipment"]').waitFor();
        await p.waitForLoadState("networkidle");
        await p.reload();
        await save.waitFor();
        assert.equal(await form.getByRole("checkbox").isChecked(), false);
        assert.equal(await form.locator("[name=category]").inputValue(), "Equipment");
        await log("CATEGORY_UPDATED");
      });
    }
    if (lifecycle && !edits) {
      await test("document lifecycle", async () => {
        const doc = await db.document.create({
          data: {
            organizationId,
            fileName: "Fixture.pdf",
            fileSize: 128,
            fileUrl: "Fixture",
            documentType: "GENERAL",
            uploadedBy: actor.userId,
            status: "APPROVED",
          },
        });
        const path = "/api/documents/" + doc.id;
        await patch(path, { action: "ARCHIVE" }, member, [403]);
        await patch(path, { tags: ["Club", "Club"] }, actor);
        await patch(path, { action: "ARCHIVE" }, actor);
        const saved = await json(path, { actor });
        assert.equal(saved.status, "ARCHIVED");
        assert.deepEqual(saved.tags, ["Club"]);
        await request(path, { actor: member, statuses: [400, 403, 404] });
        await patch(path, { action: "RESTORE" }, actor);
        assert.equal((await json(path, { actor })).status, "APPROVED");
        await request(path, { actor: member, method: "DELETE", statuses: [403] });
        await request(path, { actor, method: "DELETE" });
        await request(path, { actor, statuses: [404] });
        assert.ok((await db.document.findUniqueOrThrow({ where: { id: doc.id } })).deletedAt);
        for (const a of ["UPDATED", "ARCHIVE", "RESTORE", "DELETED"]) await log("DOCUMENT_" + a);
      });
      await test("budget archive and active totals", async () => {
        const b = await db.budget.create({
          data: {
            organizationId,
            name: "Budget fixture",
            scope: "CUSTOM",
            totalAllocated: "90.00",
            startDate: new Date("2026-01-01"),
            endDate: new Date("2026-12-31"),
            createdBy: actor.userId,
          },
        });
        const c = await db.budgetCategory.create({
          data: {
            organizationId,
            budgetId: b.id,
            category: "Transport",
            allocatedAmount: "90",
            remainingAmount: "90",
          },
        });
        const path = "/api/budgets/" + b.id;
        const totals = async () =>
          (await json("/api/dashboard", { actor })).metrics.budgetAllocated;
        assert.equal(await totals(), "90.00");
        await patch(path, { action: "CLOSE" }, member, [403]);
        await patch(path, { action: "ARCHIVE" }, actor, [400, 409, 422]);
        await patch(
          path,
          { action: "EDIT", category: "Travel", categoryId: c.id, active: false },
          actor,
        );
        assert.equal(
          (await db.budgetCategory.findUniqueOrThrow({ where: { id: c.id } })).active,
          false,
        );
        await patch(path, { action: "CLOSE" }, actor);
        assert.equal(await totals(), "0.00");
        await patch(path, { action: "ARCHIVE" }, actor);
        assert.equal((await json(path, { actor })).status, "ARCHIVED");
        assert.equal(await totals(), "0.00");
        for (const a of ["CATEGORY_UPDATED", "BUDGET_CLOSE", "BUDGET_ARCHIVE"]) await log(a);
      });
      await test("sponsor closure", async () => {
        const sponsor = await db.sponsor.create({
          data: { organizationId, name: "Sponsor fixture" },
        });
        const item = await db.sponsorship.create({
          data: {
            organizationId,
            sponsorId: sponsor.id,
            committedAmount: "30",
            pendingAmount: "30",
          },
        });
        await patch("/api/sponsorships/" + item.id, { status: "CLOSED" }, member, [403]);
        await p.goto("/dashboard/sponsorships/" + item.id);
        const close = p.getByRole("button", { name: "Close sponsorship" });
        p.once("dialog", (d) => d.dismiss());
        await close.click();
        assert.equal(
          (await db.sponsorship.findUniqueOrThrow({ where: { id: item.id } })).status,
          "PROSPECT",
        );
        p.once("dialog", (d) => d.accept());
        await close.click();
        await p.getByText("Sponsorship status updated and audited.").waitFor();
        await p.reload();
        await p.getByText("Sponsorship pipeline").waitFor();
        assert.equal(await close.count(), 0);
        assert.equal(await p.getByRole("button", { name: "Add installment" }).count(), 0);
        await log("SPONSORSHIP_STATUS_UPDATED");
      });
      await test("queue export requests", async () => {
        for (const format of ["pdf", "csv", "xlsx"]) {
          const job = await json("/api/reports/exports", {
            actor,
            method: "POST",
            statuses: [202],
            body: { format, reason: "Isolated queue check" },
          });
          assert.equal(job.status, "QUEUED");
        }
        await log("REPORT_EXPORT_QUEUED");
      });
    }
    if (!volume && !edits) {
      if (!lifecycle) {
        if (engine === "chromium") {
          await test("notification pagination", async () => {
            const page = await open(member);
            await page.goto("/dashboard/profile", { waitUntil: "networkidle" });
            await page.getByRole("button", { name: "Notifications", exact: true }).click();
            const drawer = page.getByRole("dialog", { name: "Notifications" });
            await drawer.getByText(/1000 new/).waitFor();
            await drawer.getByRole("button", { name: "Next" }).click();
            await drawer.getByText("Page 2").waitFor();
            await drawer.getByRole("button", { name: "Mark all read" }).click();
            await drawer.getByText("0 new", { exact: true }).waitFor();
            assert.equal((await json(n, { actor: member })).unreadCount, 0);
            await patch(n, { action: "ARCHIVE_ALL" });
            assert.equal((await json(n, { actor: member })).items.length, 0);
            await log("NOTIFICATION_ARCHIVE_ALL");
            await page.close();
          });
          await test("schedule and template", async () => {
            const shared = { name: "Fixture report", reportType: "CASH_FLOW" };
            for (const [path, details, action] of [
              [
                "schedules",
                { frequency: "MONTHLY", format: "CSV", recipients: ["fixture@example.invalid"] },
                "REPORT_SCHEDULE_CREATED",
              ],
              ["templates", { columns: ["Amount"] }, "REPORT_TEMPLATE_CREATED"],
            ]) {
              const url = "/api/reports/" + path;
              const saved = await json(url, {
                actor,
                method: "POST",
                body: { ...shared, ...details },
                statuses: [201],
              });
              assert.ok((await json(url, { actor })).some((item) => item.id === saved.id));
              await log(action);
            }
          });
          await test("foreign scope fixture", async () => {
            const org = await db.organization.create({
              data: {
                name: "Other",
                slug: "other",
                institution: "Other",
                contactEmail: "other@example.invalid",
                status: "ACTIVE",
              },
            });
            const other = await db.treasuryAccount.create({
              data: { organizationId: org.id, name: "Other" },
            });
            await db.transaction.create({
              data: {
                ...tx,
                accountId: other.id,
                organizationId: org.id,
                createdBy: actor.userId,
                referenceNumber: "foreign-only",
              },
            });
          });
          const body = { format: "csv", reason: "Fixture verification" };
          await test("report denial and date validation", async () => {
            await request(exp, { actor: member, method: "POST", body, statuses: [403] });
            await request(exp, {
              actor,
              method: "POST",
              body: { ...body, from: "2025-01-02", to: "2025-01-01" },
              statuses: [422],
            });
          });
          for (const format of ["csv", "xlsx", "pdf"])
            for (const empty of [false, true])
              await test(format + (empty ? " empty" : " full"), async () => {
                const res = await request(exp, {
                  actor,
                  method: "POST",
                  body: { ...body, format, ...(empty ? { to: "2000-01-01" } : {}) },
                });
                const bytes = Buffer.from(await res.arrayBuffer());
                const total = empty ? "0.00" : "31.50";
                if (format === "csv") {
                  const s = bytes.toString();
                  assert.ok(!s.includes("foreign-only"));
                  assert.ok(s.includes("Income,\u20b9" + total));
                  assert.equal(s.match(/draft-/g)?.length ?? 0, empty ? 0 : 1000);
                  assert.equal(s.includes(ref), !empty);
                  if (!empty) assert.ok(s.includes("'=cell,"));
                } else if (format === "xlsx") {
                  const b = new Excel.Workbook();
                  await b.xlsx.load(bytes);
                  assert.equal(b.getWorksheet("Data").rowCount, empty ? 1 : 1002);
                  assert.equal(b.getWorksheet("Summary").getCell("B3").value, "\u20b9" + total);
                  if (!empty) assert.equal(b.getWorksheet("Data").getCell("G2").value, 31.5);
                } else {
                  const pdf = await PDFDocument.load(bytes);
                  const stream = pdf.getPage(0).node.Contents().lookup(0);
                  const commands = Buffer.from(decodePDFRawStream(stream).decode()).toString();
                  assert.ok(
                    commands.includes(
                      Buffer.from("INR " + total)
                        .toString("hex")
                        .toUpperCase(),
                    ),
                  );
                }
                await log("REPORT_EXPORTED");
              });
        }
        await test("filtered browser CSV", async () => {
          await p.goto("/dashboard/reports");
          await p.getByLabel("Export from (UTC)").fill("2024-02-29");
          await p.getByLabel("Export through (UTC)").fill("2024-02-29");
          const [download] = await Promise.all([
            p.waitForEvent("download"),
            p.getByRole("button", { name: /CSV dataset/ }).click(),
          ]);
          const csv = await (
            await import("node:fs/promises")
          ).readFile(await download.path(), "utf8");
          assert.equal(csv.match(/draft-/g).length, batch.length);
          assert.ok(!csv.includes(ref));
          assert.ok(csv.includes("Income,\u20b90.00"));
        });
      }
      await test("session revoke and theme", async () => {
        const page = await open(member);
        const sid = randomUUID();
        await db.authSession.create({
          data: { id: sid, token: randomUUID(), userId, expiresAt: new Date(Date.now() + 3600000) },
        });
        const path = "/api/security/sessions";
        await request(path, { actor, method: "DELETE", body: { sessionId: sid }, statuses: [404] });
        await page.goto("/dashboard/security/sessions");
        const btn = page.getByRole("button", { name: "Revoke", exact: true }).first();
        page.once("dialog", (d) => d.dismiss());
        await btn.click();
        assert.ok(await db.authSession.findUnique({ where: { id: sid } }));
        page.once("dialog", (d) => d.accept());
        await btn.click();
        await page.getByText("The selected session was revoked.").waitFor();
        assert.equal(await db.authSession.count({ where: { id: sid } }), 0);
        assert.equal(
          await db.securityEvent.count({
            where: { userId, eventType: "SIGN_OUT", device: "Remote session revocation" },
          }),
          1,
        );
        const theme = page.getByLabel("Toggle color theme");
        await theme.click();
        await page.waitForFunction(() => !!localStorage.getItem("theme"));
        const saved = await page.evaluate(() => localStorage.getItem("theme"));
        await page.reload();
        assert.ok(await page.locator("html").evaluate((el, c) => el.classList.contains(c), saved));
      });
    }
    if (volume && engine === "chromium") {
      const a = await open(admin);
      await test("platform suspend and restore", async () => {
        const platform = await provision("PLATFORM_ADMIN", organizationId);
        const page = await open(platform);
        const org = await db.organization.create({
          data: {
            name: "Suspend fixture",
            slug: "suspend-fixture",
            institution: "Fixture",
            contactEmail: "suspend@example.invalid",
            status: "ACTIVE",
            verificationStatus: "APPROVED",
          },
        });
        const path = "/api/platform/organizations",
          body = { organizationId: org.id, action: "SUSPEND", reason: "Fixture test" };
        await patch(path, body, member, [403]);
        await page.goto("/admin/organizations");
        const row = page.locator("tbody tr").filter({ hasText: "Suspend fixture" });
        const btn = (name) => row.getByRole("button", { name, exact: true });
        page.once("dialog", (d) => d.dismiss());
        await btn("Suspend").click();
        const accept = (d) => d.accept(d.type() === "prompt" ? "Fixture test" : undefined);
        page.on("dialog", accept);
        await btn("Suspend").click();
        await btn("Reactivate").waitFor();
        await patch(path, body, platform, [409]);
        await btn("Reactivate").click();
        await btn("Suspend").waitFor();
        assert.equal(
          (await db.organization.findUniqueOrThrow({ where: { id: org.id } })).status,
          "ACTIVE",
        );
        assert.equal(
          await db.auditLog.count({
            where: {
              organizationId: org.id,
              action: { in: ["PLATFORM_ORGANIZATION_SUSPEND", "PLATFORM_ORGANIZATION_REACTIVATE"] },
            },
          }),
          2,
        );
        await page.close();
      });
      await test("incident status", async () => {
        const incident = await db.securityIncident.create({
          data: { organizationId, type: "Fixture", summary: "Test status", severity: "LOW" },
        });
        const platform = await provision("PLATFORM_ADMIN", organizationId);
        const page = await open(platform);
        await page.goto("/admin/security");
        page.on("dialog", (d) => d.accept("Fixture decision"));
        await page
          .getByRole("button", { name: /Advance status/ })
          .first()
          .click();
        await page.getByText(/Security incident update recorded/).waitFor();
        assert.equal(
          (await db.securityIncident.findUniqueOrThrow({ where: { id: incident.id } })).status,
          "INVESTIGATING",
        );
        await log("PLATFORM_SECURITY_INCIDENT_INVESTIGATING");
        await page.close();
      });
      for (const kind of [
        "events",
        "members",
        "transactions",
        "dues",
        "documents",
        "reimbursements",
      ])
        await test(kind + " browser", async () => {
          const page = kind === "members" ? a : p;
          const start = performance.now();
          await page.goto("/dashboard/" + kind, { waitUntil: "networkidle" });
          const main = page.locator("main").first();
          await main
            .getByText(/Fixture|draft-/)
            .first()
            .waitFor({ state: "attached" });
          const ms = Math.round(performance.now() - start);
          const time = performance.now();
          if (["events", "members", "transactions"].includes(kind)) {
            const next = main.getByRole("button", { name: "Next", exact: true });
            const count = Number(await main.locator(".metric-card strong").first().innerText());
            assert.ok(count >= 1000);
            await next.click();
            await main.locator("th[aria-sort] button").first().click();
            await main.locator("input[aria-label^=Search]").first().fill("no-match-777");
            assert.equal(await main.locator(".record-cell").count(), 0);
          } else if (kind === "dues") {
            await main.getByRole("button", { name: "Next", exact: true }).click();
            await main.getByText("Page 2 of 40").waitFor();
            assert.equal(
              await main.locator("details summary").filter({ hasText: "Fixture" }).count(),
              25,
            );
            await main.getByRole("combobox", { name: "Status", exact: true }).selectOption("Paid");
            await main.getByText("No matching contribution requests.").waitFor();
          } else if (kind === "documents") {
            await main.getByRole("button", { name: "Next", exact: true }).click();
            await main.getByText(/Page 2 -/).waitFor();
            await main.getByLabel("Search file names").fill("0999");
            await main.getByText("Fixture 0999.pdf", { exact: true }).first().waitFor();
          } else {
            await main.getByRole("button", { name: "Next", exact: true }).click();
            await main.getByText("Page 2 of 40").waitFor();
            assert.equal(await main.locator("tbody tr").count(), 25);
            await main.getByLabel("Claim status").selectOption("SUBMITTED");
          }
          if (kind === "reimbursements") {
            await main.getByRole("searchbox").fill("Fixture 0999");
            const change = main.getByRole("button", { name: /Request changes/ });
            assert.equal(await change.count(), 1);
            page.once("dialog", (d) => d.accept("Missing evidence"));
            await change.click();
            await main.getByText(/decision recorded/).waitFor();
            await log("REIMBURSEMENT_REQUEST_CHANGES");
          }
          console.log(kind, ms, "ms load", Math.round(performance.now() - time), "ms interaction");
        });
    }
  } finally {
    await browser.close();
  }
  stage("gap checks " + checks.join(","));
  assert.deepEqual(checks, []);
}
