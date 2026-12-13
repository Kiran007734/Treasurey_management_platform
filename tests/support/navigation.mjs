import { verifyActions } from "./control-actions.mjs";
import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "@playwright/test";
import { setTimeout as sleep } from "node:timers/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function verifyNavigation({ origin, stage, provision, organizationId }) {
  const browser = await { chromium, firefox, webkit }[
    process.env.FLOW_BROWSER ?? "chromium"
  ].launch();
  const widths = [1440, 1280, 1024, 768, 390, 375];
  const failures = [];
  try {
    for (const role of [
      "MEMBER",
      "TREASURER",
      "CLUB_ADMIN",
      "PRESIDENT",
      "SECRETARY",
      "FACULTY_COORDINATOR",
      "PLATFORM_ADMIN",
    ]) {
      if (process.env.FLOW_NAV_ROLE && !process.env.FLOW_NAV_ROLE.split(",").includes(role))
        continue;
      const platform = role === "PLATFORM_ADMIN";
      const root = platform ? "/admin/analytics" : "/dashboard";
      const context = await browser.newContext({
        baseURL: origin,
        ignoreHTTPSErrors: /^https:\/\/127\.0\.0\.1:\d+$/.test(origin),
        reducedMotion: "reduce",
        viewport: { width: 1440, height: 920 },
      });
      const page = await context.newPage();
      page.setDefaultTimeout(14000);
      let step = "provision",
        limited = false;
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.name));
      page.on("response", (r) => {
        if (r.status() === 429) limited = true;
      });
      try {
        const { email, password, recovery } = await provision(role, organizationId);
        step = "login";
        await page.goto("/login/" + role.toLowerCase().replaceAll("_", "-"));
        await page.locator("input[name=email]").fill(email);
        await page.locator("input[name=password]").fill(password);
        await page.locator("form button:not([type=button])").last().click();
        if (recovery) {
          step = "factor";
          await page.getByText("Use a backup code", { exact: true }).click();
          await page.locator("input[autocomplete=one-time-code]").fill(recovery);
          await page.getByRole("button", { name: "Verify code" }).click();
        }
        step = "redirect";
        await page.waitForURL((url) => url.pathname === root);
        await page.locator("main h1").first().waitFor();
        if (process.env.FLOW_ACTION_UI === "true") {
          await verifyActions(page, role, (s) => {
            step = s;
          });
          assert.deepEqual(errors, []);
          continue;
        }
        if (process.env.FLOW_REGISTER_UI === "true") {
          step = "new event";
          await page.locator('aside .nav-item[href="/dashboard/events"]').click();
          await page.getByRole("link", { name: "New event" }).click();
          for (const [name, value] of [
            ["Event name", "Campus fair"],
            ["Start date", "2027-01-01"],
            ["End date", "2027-01-02"],
            ["Location", "Main hall"],
          ]) {
            await page.getByLabel(name, { exact: true }).fill(value);
          }
          step = "invalid event";
          const end = page.getByLabel("End date", { exact: true });
          await end.fill("");
          await page.getByRole("button", { name: "Save to workspace" }).click();
          assert.ok(await page.locator("form :invalid").count());
          await end.fill("2027-01-02");
          step = "save event";
          const saved = page.waitForResponse(
            (r) => r.url().endsWith("/api/events") && r.request().method() === "POST",
          );
          await page.getByRole("button", { name: "Save to workspace" }).click();
          const response = await saved;
          assert.equal(response.status(), 201);
          const event = (await response.json()).data;
          step = "create isolated register fixtures";
          const ok = await page.evaluate(async () => {
            const token = (await (await fetch("/api/auth/csrf")).json()).data.token;
            for (let i = 1; i <= 16; i++) {
              const r = await fetch("/api/events", {
                method: "POST",
                headers: { "content-type": "application/json", "x-csrf-token": token },
                body: JSON.stringify({
                  name: "Meet " + String(i).padStart(2, "0"),
                  startDate: "2027-02-01",
                  endDate: "2027-02-02",
                }),
              });
              if (!r.ok) return false;
            }
            return true;
          });
          assert.ok(ok);
          step = "page through events";
          await page.goto("/dashboard/events");
          const next = page.getByRole("button", { name: "Next", exact: true });
          await next.waitFor();
          assert.equal(await page.locator("tbody tr").count(), 15);
          await next.click();
          assert.equal(await page.locator("tbody tr").count(), 2);
          step = "search and select a record";
          await page.getByLabel("Search Events").fill("Campus");
          assert.equal(await page.locator("tbody tr").count(), 1);
          await page.getByLabel("Filter by status").selectOption({ index: 1 });
          await page.getByLabel("Select visible rows").check();
          const download = page.waitForEvent("download");
          await page.getByRole("button", { name: "Export selected" }).click();
          const csv = await download;
          assert.equal(await csv.failure(), null);
          await page.getByText("Clear filters", { exact: true }).click();
          await page.locator("th[aria-sort] button").click();
          assert.equal(await page.locator("th[aria-sort]").getAttribute("aria-sort"), "ascending");
          step = "open record dialog";
          await page.locator(".record-cell").first().click();
          await page.getByText("Open full record", { exact: true }).click();
          await page.waitForURL((u) => u.pathname === "/dashboard/events/" + event.id);
          await page.getByRole("heading", { name: "Campus fair", exact: true }).waitFor();
          step = "cancel event";
          const cancel = page.getByRole("button", { name: "Cancel event" });
          page.once("dialog", (d) => d.dismiss());
          await cancel.click();
          page.once("dialog", (d) => d.accept());
          await cancel.click();
          await page.getByText(/Event status updated/).waitFor();
          await page.reload();
          await page
            .getByText(/cancelled/i)
            .first()
            .waitFor();
          assert.equal(await cancel.count(), 0);
          assert.deepEqual(errors, []);
          console.log(
            "PASS Secretary event form, 17 records, pagination, filters, sort, selected CSV, drawer and linked detail",
          );
          continue;
        }
        if (process.env.FLOW_MENU_UI === "true") {
          const links = await page
            .locator("aside .nav-item")
            .evaluateAll((nodes) => nodes.map((a) => a.getAttribute("href")));
          const problems = [];
          let controls = 0,
            reloads = 0,
            tables = 0;
          const failedResponses = [];
          page.on("response", (r) => {
            if (r.status() >= 400 && new URL(r.url()).pathname.startsWith("/api/"))
              failedResponses.push(r.status());
          });
          assert.ok(links.length >= 4);
          for (const link of links) {
            step = "sidebar " + link;
            if (link !== root) {
              await page.locator('aside .nav-item[href="' + link + '"]').click();
              await page.waitForURL((u) => u.pathname === link);
            }
            await page.locator("main h1").first().waitFor();
            await page.waitForLoadState("networkidle");
            assert.equal(
              await page.locator("aside .nav-item[aria-current=page]").getAttribute("href"),
              link,
            );
            if (await page.locator("main [role=alert]:visible").count())
              problems.push([link, "alert"]);
            if (process.env.FLOW_SCAN_UI === "true") {
              const main = page.locator("main").first();
              controls += await main
                .locator(
                  "button:visible, input:visible, select:visible, textarea:visible, a[href]:visible, summary:visible",
                )
                .count();
              for (const table of await main.locator("table:visible").all()) {
                tables++;
                if (!(await table.locator("th").count())) problems.push([link, "missing headers"]);
              }
              const refresh = main.getByRole("button", { name: "Refresh", exact: true });
              if ((await refresh.count()) === 1 && (await refresh.isEnabled())) {
                step = "refresh " + link;
                const result = page
                  .waitForResponse(
                    (r) =>
                      r.request().method() === "GET" &&
                      new URL(r.url()).pathname.startsWith("/api/") &&
                      !r.url().includes("/stream"),
                    { timeout: 5000 },
                  )
                  .catch(() => null);
                await refresh.click();
                if (!(await result)?.ok()) problems.push([link, "refresh response"]);
                else reloads++;
                await page.waitForLoadState("networkidle");
              }
              const accessible = await main.ariaSnapshot();
              const unnamed = accessible
                .split("\n")
                .filter((l) =>
                  /^\s*- (button|textbox|combobox|searchbox|spinbutton|checkbox)(?:$|:| \[)/.test(
                    l,
                  ),
                );
              if (unnamed.length) console.log("Inspect names", link, unnamed.length);
              continue;
            }
            for (const width of [1280, 768, 375]) {
              await page.setViewportSize({ width, height: 900 });
              await page.evaluate(
                () =>
                  new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
              );
              const overflow = await page.evaluate(
                () => document.documentElement.scrollWidth - innerWidth,
              );
              if (overflow > 1) problems.push([link, width, overflow]);
            }
            await page.setViewportSize({ width: 1280, height: 900 });
          }
          console.log(
            "Menu checks",
            role,
            links.length,
            "links",
            controls,
            "visible controls",
            reloads,
            "refreshes",
            tables,
            "tables",
            JSON.stringify(problems),
            "HTTP failures",
            failedResponses.join(","),
          );
          assert.deepEqual(problems, []);
          assert.deepEqual(failedResponses, []);
          assert.deepEqual(errors, []);
          continue;
        }
        for (const width of widths) {
          step = "width " + width;
          await page.setViewportSize({ width, height: 900 });
          await page.waitForFunction(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
            null,
            { timeout: 2500 },
          );
          assert.equal(
            await page.getByRole("button", { name: "Open navigation" }).isVisible(),
            width <= 1024,
          );
          assert.ok(
            await page
              .locator(".breadcrumbs strong")
              .evaluate((el) => el.getBoundingClientRect().width > 12),
            "Visible page title",
          );
          if (
            ["TREASURER", "MEMBER"].includes(role) &&
            [1440, 375].includes(width) &&
            process.env.FLOW_NAV_CAPTURE === "true"
          )
            await page.screenshot({
              path: join(tmpdir(), "flow-fixture-" + role + width + ".png"),
            });
        }
        step = "mobile navigation";
        await page.getByLabel("Open navigation", { exact: true }).click();
        const drawer = page.getByRole("dialog", { name: "Navigation" });
        await drawer.getByRole("link", { name: "Overview", exact: true }).waitFor();
        await page.keyboard.press("Escape");
        await drawer.waitFor({ state: "hidden" });
        assert.ok(
          await page
            .getByLabel("Open navigation", { exact: true })
            .evaluate((e) => e === document.activeElement),
        );
        await page.getByLabel("Open navigation", { exact: true }).click();
        const url = platform ? "/admin/organizations" : "/dashboard/events";
        await drawer.locator('a[href="' + url + '"]').click();
        await page.waitForURL((u) => u.pathname === url);
        await page.locator("main h1").first().waitFor();
        await page.setViewportSize({ width: 1280, height: 800 });
        step = "direct and refresh";
        await page.goto(url);
        await page.reload();
        await page.locator("main h1").first().waitFor();
        assert.equal(
          await page.locator("aside .nav-item[aria-current=page]").getAttribute("href"),
          url,
        );
        await page
          .getByLabel("Breadcrumb")
          .getByText(platform ? "Organizations" : "Events", { exact: true })
          .waitFor();
        await page.getByLabel("Collapse navigation").click();
        await page.getByLabel("Expand navigation").click();
        step = "search";
        await page.keyboard.press("Control+k");
        const search = page.getByRole("dialog", { name: "Search FLOW" });
        await search.getByRole("textbox").fill("Overview");
        await search.getByRole("link").first().click();
        await page.waitForURL((u) => u.pathname === root);
        await page.goBack();
        await page.waitForURL((u) => u.pathname === url);
        await page.goForward();
        await page.waitForURL((u) => u.pathname === root);
        await page.locator("main h1").first().waitFor();
        step = "notifications";
        if (!platform) {
          await page.getByRole("button", { name: "Notifications", exact: true }).click();
          await page.getByLabel("Close notifications").click();
        }
        step = "denial";
        if (platform) {
          await page.goto("/dashboard/transactions/new");
          await page.waitForURL((u) => !u.pathname.startsWith("/dashboard"));
        } else {
          await page.goto(
            role === "CLUB_ADMIN" ? "/dashboard/transactions/new" : "/dashboard/members/invite",
          );
          await page.getByText("Page unavailable", { exact: true }).waitFor();
          await page.goto("/admin/analytics");
          await page.getByText("Page unavailable", { exact: true }).waitFor();
        }
        step = "profile";
        await page.goto(root);
        await page.getByLabel("Open profile", { exact: true }).click();
        const menu = page.getByRole("dialog", { name: "Your account" });
        await menu.getByText("Switch workspace", { exact: true }).waitFor();
        if (!platform) {
          step = "profile and sessions";
          await menu.getByText("My profile", { exact: true }).click();
          await page.getByRole("link", { name: "Review active sessions" }).click();
          await page.waitForURL((u) => u.pathname === "/dashboard/security/sessions");
          await page.locator("main h1").first().waitFor();
          await page.getByLabel("Open profile", { exact: true }).click();
        }
        step = "logout";
        await menu.getByRole("button", { name: "Sign out" }).click();
        await page.waitForURL((u) => u.pathname === "/sign-in");
        await page.goto(root);
        await page.waitForURL((u) => u.pathname === "/sign-in");
        assert.deepEqual(errors, []);
        console.log(
          "PASS",
          role,
          "browser login, six widths, drawer, refresh, search, history, denial, profile, logout",
        );
      } catch (e) {
        console.log(
          "FAIL",
          role,
          step,
          e.name,
          e.message?.match(/waiting for (getByRole|locator|getByText|getByLabel)/)?.[0] ?? "",
          limited ? "HTTP 429" : "",
          new URL(page.url()).pathname,
          errors.join(","),
        );
        failures.push(role);
      } finally {
        await context.close();
      }
      // Each role uses its own login, workspace and protected navigation request budget.
      if (!process.env.FLOW_NAV_ROLE || process.env.FLOW_NAV_ROLE.includes(",")) await sleep(61000);
    }
    stage("portal navigation");
    assert.equal(failures.length, 0);
  } finally {
    await browser.close();
  }
}
