import { test, expect } from "@playwright/test";
import { visitPublicPage } from "../support/public-navigation";

test("all portal choices and Member registration work with history and reload", async ({
  page,
}) => {
  test.setTimeout(180000);
  // Keep rapid keyboard traversal within the server's advertised request window.
  let remaining = Infinity,
    reset = 0;
  page.on("response", (r) => {
    const headers = r.headers();
    if (headers["x-ratelimit-remaining"] && headers["x-ratelimit-reset"]) {
      remaining = Number(headers["x-ratelimit-remaining"]);
      reset = Number(headers["x-ratelimit-reset"]);
    }
  });
  await visitPublicPage(page, "/");
  await expect(page.locator('main a[href^="/login/"]')).toHaveCount(7);
  for (const destination of [
    "platform-admin",
    "club-admin",
    "treasurer",
    "president",
    "secretary",
    "faculty-coordinator",
    "member",
    "sign-up",
  ]) {
    if (remaining < 20 && reset > Date.now())
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(61000, reset - Date.now() + 300)),
      );
    const path = destination === "sign-up" ? "/sign-up" : "/login/" + destination;
    const link = page.locator('main a[href="' + path + '"]');
    await link.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === path);
    await expect(page.locator("input[name=email]")).toBeVisible();
    await expect(page.locator("input[name=password]")).toBeVisible();
    await expect(page.locator("input[name=role],select[name=role]")).toHaveCount(0);
    await page.reload();
    await expect(page.locator("input[name=email]")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Choose your portal" })).toBeVisible();
  }
  await page.goto("/login/not-a-portal");
  await expect(page.getByRole("heading", { name: "Page unavailable" })).toBeVisible();
});
