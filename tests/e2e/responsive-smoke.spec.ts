import { expect, test } from "@playwright/test";
import { visitPublicPage } from "../support/public-navigation";

test.use({ viewport: { width: 390, height: 844 } });

test("landing and all role-login surfaces remain usable on a narrow viewport", async ({ page }) => {
  test.setTimeout(180_000);
  for (const route of [
    "/",
    "/login/platform-admin",
    "/login/club-admin",
    "/login/treasurer",
    "/login/president",
    "/login/secretary",
    "/login/faculty-coordinator",
    "/login/member",
  ]) {
    await visitPublicPage(page, route);
    await expect(page.locator("main")).toBeVisible();
    const layout = await page.evaluate(() => ({ width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    expect(layout.scrollWidth, route).toBeLessThanOrEqual(layout.width + 1);
  }
});
