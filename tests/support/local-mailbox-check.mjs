import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

// Use a disposable browser context. Never print inbox contents or visit a real token URL.
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto("http://localhost:8025");
  await page.locator(".mail").first().waitFor({ timeout: 10000 });
  const masked = await page.evaluate(() =>
    [...document.querySelectorAll(".preview")].every(p => !/\b\d{6}\b|https?:\/\//i.test(p.textContent)));
  assert.ok(masked, "Sensitive preview");
  await page.locator(".mail").first().click();
  await page.locator("#reader h2").waitFor();
  assert.ok(await page.evaluate(() => {
    const el = document.createElement("div");
    const url = "http://localhost:3000/reset-password?token=fixture&next=local";
    el.innerHTML = window.plainBody({ text: "Open " + url + " <b>text</b>" });
    return el.querySelector("a").href === url && !el.textContent.includes("fixture") && !el.querySelector("b");
  }));
  await page.fill("#search", "no-match-" + Date.now());
  assert.equal(await page.locator(".mail").count(), 0);
  await page.fill("#search", "");
  await page.selectOption("#filter", "read");
  assert.equal(await page.locator(".mail").count(), 1);
  await page.selectOption("#filter", "unread");
  assert.equal(await page.locator(".mail.selected").count(), 0);
  console.log("PASS mailbox preview masking, reading, search, read filters and test link integrity");
} catch {
  console.error("Mailbox check failed. Requires local inbox and at least one captured message.");
  process.exitCode = 1;
} finally {
  await browser.close();
}
