import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { setTimeout as delay } from "node:timers/promises";

// Sessions have completed real sign-in, MFA when required, and workspace selection.
export async function verifyPortalBrowsers(origin, roles) {
  const browser = await chromium.launch();
  try {
    for (const [role, actor] of Object.entries(roles)) {
      // Seven independent users share the same loopback address in this suite.
      await delay(10_000);
      const context = await browser.newContext({
        baseURL: origin,
        viewport: { width: 1280, height: 800 },
      });
      try {
        const cookies = actor.cookie
          .split("; ")
          .filter((pair) => !pair.startsWith("flow_active_"))
          .map((pair) => {
            const split = pair.indexOf("=");
            return {
              name: pair.slice(0, split),
              value: pair.slice(split + 1),
              domain: new URL(origin).hostname,
              path: "/",
              secure: true,
              httpOnly: true,
            };
          });
        await context.addCookies(cookies);
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.name));
        const path = role === "PLATFORM_ADMIN" ? "/admin/analytics" : "/dashboard";
        let rateLimited = false;
        const failures = new Set();
        page.on("response", (r) => {
          if (r.status() === 429) rateLimited = true;
          if (r.status() >= 400) failures.add(r.status() + " " + new URL(r.url()).pathname);
        });
        for (let attempt = 0; attempt < 2; attempt++) {
          rateLimited = false;
          try {
            const response = await page.goto("/auth/continue");
            assert.equal(response?.status(), 200);
            await page.waitForURL((url) => url.pathname === path, { timeout: 20000 });
            await page.locator("main h1").first().waitFor({ timeout: 10000 });
            break;
          } catch {
            if (attempt === 0 && rateLimited) {
              await delay(61_000);
              continue;
            }
            throw Object.assign(new Error(), {
              safeDetail:
                role +
                " navigation " +
                new URL(page.url()).pathname +
                " " +
                [...failures].join(", "),
            });
          }
        }
        assert.equal(new URL(page.url()).pathname, path, role + " destination");
        await page.locator("main h1").first().waitFor();
        assert.ok(
          (await page.locator("main h1").first().innerText()).trim(),
          role + " dashboard heading",
        );
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator("main h1").first().waitFor();
        await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth + 1, null, { timeout: 5000 });
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished));
        });
        assert.ok(await page.locator("main h1").first().isVisible(), role + " mobile heading");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
          role + " mobile horizontal overflow");
        async function openReport(url,api,selector) {
          for(let attempt=0;attempt<2;attempt++) {
            rateLimited=false;
            try {
              const pending=page.waitForResponse(r=>new URL(r.url()).pathname===api,{timeout:12000}).catch(()=>null);
              const nav=await page.goto(url);
              const result=await pending;
              if(nav?.status()!==200 || result?.status()!==200) throw new Error();
              await page.locator(selector).first().waitFor({timeout:10000});
              return;
            } catch {
              if(attempt===0 && rateLimited) {
                console.log("Waiting for the next report rate-limit window",role);
                await delay(61000);
                continue;
              }
              throw Object.assign(new Error(),{safeDetail:role+" "+url+" "+[...failures].join(", ")});
            }
          }
        }
        if(role!=="PLATFORM_ADMIN"){
          const main=page.locator("main").last();
          const content=await main.textContent();
          assert.equal(await page.locator('aside a[href="/dashboard/accounting"]').count(),role==="TREASURER"?1:0);
          assert.ok(!content.includes("Trial balance"));
          if(role==="MEMBER"){
            for(const title of ["My reimbursements","Club events","My documents","Notifications"])assert.ok(content.includes(title),title);
            assert.ok(!content.includes("Total income"));
          }
          if(["TREASURER","PRESIDENT","FACULTY_COORDINATOR"].includes(role)){
            for(const title of ["Total income","Total expenses","Total funds available","Event finances","Approval inbox"])assert.ok(content.includes(title),title);
          }
          if(role==="TREASURER"||role==="SECRETARY"){
            await openReport("/dashboard/reports","/api/reports/dashboard",".report-metric-grid .metric-card");
            assert.equal(await page.getByText("Schedule report",{exact:true}).count(),role==="TREASURER"?1:0);
            assert.equal(await page.getByText("Cash forecast",{exact:true}).count(),0);
          }
        }
        if(role==="PLATFORM_ADMIN"){
          await openReport("/admin/integrity","/api/platform/integrity","main select");
          await page.locator("main select").first().selectOption({index:1});
          await page.getByText(/Organizations checked 1 /).waitFor();
          console.log("PASS filtered platform audit in Chromium");
        }
        if(role==="TREASURER") {
          await openReport("/dashboard/accounting","/api/accounting","details summary");
          await page.getByRole("button",{name:"Trial balance"}).click();
          await page.locator("tfoot").waitFor();
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Mobile trial");
          await page.getByRole("button",{name:"Integrity"}).click();
          await page.getByText("No discrepancies detected.").waitFor();
          console.log("PASS populated journals, trial and integrity in Chromium");
        }
        assert.deepEqual(errors, [], role + " browser runtime errors");
        console.log("PASS authenticated Chromium dashboard " + role);
      } catch (error) {
        if (error.safeDetail) throw error;
        throw Object.assign(new Error(), {
          safeDetail:
            role +
            " " +
            (error.code === "ERR_ASSERTION" ? String(error.message).split("\n")[0] : error.name),
        });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
