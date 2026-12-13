import { expect, type Page } from "@playwright/test";
import { setTimeout as sleep } from "node:timers/promises";

export async function visitPublicPage(page: Page, path: string) {
  let response = await page.goto(path, { waitUntil: "domcontentloaded" });
  if (response?.status() === 429) {
    const delay = Number(await response.headerValue("x-ratelimit-reset")) - Date.now();
    if (Number.isFinite(delay) && delay <= 60_000) {
      await sleep(Math.max(0, delay) + 150);
      response = await page.goto(path, { waitUntil: "domcontentloaded" });
    }
  }
  expect(response?.status(), path).toBe(200);
}
