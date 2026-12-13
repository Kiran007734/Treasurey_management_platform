import { chromium } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { once } from "node:events";

const origin = "http://localhost:3000";
const state = join(process.env.LOCALAPPDATA, "FlowTreasuryLocal");
const inbox = join(state, "inbox");
const privileged = new Set(["platform-admin","president","treasurer","faculty-coordinator"]);

async function confirmEmail(context, email, previous) {
  for (let i=0; i<45; i++) {
    for (const name of readdirSync(inbox).filter(n => n.endsWith(".txt") && !previous.has(n))) {
      const message = readFileSync(join(inbox,name),"utf8");
      if (!message.startsWith("To: " + email + "\n")) continue;
      const match = message.match(/http:\/\/localhost:3000\/api\/auth\/verify-email\?[^\s<>"\]]+/);
      if (!match) continue;
      const link = new URL(match[0].replaceAll("&amp;","&"));
      const response = await context.request.get(link.href, {maxRedirects:0});
      assert.ok([200,302].includes(response.status()), "Local inbox verification");
      return;
    }
    await delay(1000);
  }
  throw new Error("Local verification email timed out");
}

export async function verifyLocalPortals(accounts, { interactive = false } = {}) {
  const browser = await chromium.launch({headless:!interactive});
  try {
    for (const {email,password,role} of accounts) {
      const context = await browser.newContext({baseURL:origin});
      let step = "sign-in";
      try {
        const page = await context.newPage();
        const post = async (action,data,headers={}) => {
          const send = () => context.request.post("/api/auth/"+action,{data,headers:{origin,...headers},maxRedirects:0});
          let r = await send();
          if (r.status() === 429) { await r.dispose(); await delay(61_000); r = await send(); }
          return r;
        };
        const login = () => post("sign-in/email",{email,password});
        const previous = new Set(readdirSync(inbox));
        let response = await login();
        if (response.status() === 403 && (await response.json()).code === "EMAIL_NOT_VERIFIED") {
          step = "local email verification";
          await confirmEmail(context,email,previous);
          response = await login();
        }
        assert.ok(response.ok());
        const signIn = await response.json();
        if (privileged.has(role)) {
          step = "local mailbox verification";
          assert.ok(signIn.twoFactorRedirect);
          const before = new Set(readdirSync(inbox));
          assert.ok((await post("two-factor/send-otp",{})).ok());
          const message = readdirSync(inbox).filter(n=>n.endsWith(".txt") && !before.has(n))
            .map(n=>readFileSync(join(inbox,n),"utf8"))
            .find(text=>text.startsWith("To: "+email+"\nSubject: Your FLOW test sign-in code\n"));
          const code = message?.match(/\b\d{6}\b/)?.[0];
          assert.ok(code);
          assert.ok((await post("two-factor/verify-otp",{code})).ok());
        }
        step = "workspace selection";
        const csrf = await context.request.get("/api/auth/csrf");
        assert.ok(csrf.ok());
        const csrfHeaders = {"x-csrf-token":(await csrf.json()).data.token};
        if (!interactive) {
          const session = await context.request.get("/api/auth/session");
          assert.ok(session.ok());
          const access = (await session.json()).data;
          assert.equal(access.user.email,email);
          assert.deepEqual(access.portals.map(portal => portal.slug),[role]);
          for (const other of accounts.filter(account => account.role !== role)) {
            const denied = await post("portal",{portal:other.role},csrfHeaders);
            assert.equal(denied.status(),403);
          }
        }
        const selected = await post("portal",{portal:role},csrfHeaders);
        assert.ok(selected.ok());
        assert.equal((await selected.json()).data.role,role.toUpperCase().replaceAll("-","_"));
        step = "dashboard";
        const path = role === "platform-admin" ? "/admin/analytics" : "/dashboard";
        const r = await page.goto(path,{waitUntil:"domcontentloaded"});
        assert.equal(r.status(),200);
        await page.locator("main h1").first().waitFor();
        assert.equal(new URL(page.url()).pathname,path);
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
        console.log("PASS authenticated localhost Chromium dashboard",role);
        if (interactive) await once(browser, "disconnected");
      } catch {
        console.error("Local portal check stopped at",role,step);
        throw new Error("Local portal check failed");
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
