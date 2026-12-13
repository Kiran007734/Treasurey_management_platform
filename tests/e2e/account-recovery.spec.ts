import { visitPublicPage } from "../support/public-navigation";
import { expect, test } from "@playwright/test";

test("signed-out users can reach password recovery from their role portal", async ({ page }) => {
  test.setTimeout(180_000);
  await visitPublicPage(page,"/login/member");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("button", { name: "Email reset link" })).toBeVisible();
  await visitPublicPage(page,"/reset-password?error=INVALID_TOKEN");
  await expect(page.getByText("This reset link is missing or expired.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Set password" })).toBeDisabled();
  await visitPublicPage(page,"/reset-password?token=flow-browser-test");
  await expect(page.getByRole("button", { name: "Set password" })).toBeEnabled();
});

test("role sign-in opens the factor challenge and preserves the selected portal", async ({ page }) => {
  // Exercise the client branch before any identity exists. Verification below uses the real API.
  await page.route("**/api/auth/sign-in/email", (route) => route.fulfill({
    json: { twoFactorRedirect: true, twoFactorMethods: ["totp"] },
  }));
  await page.goto("/login/treasurer", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill("flow-ui@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("ui-fixture-only");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/auth\/challenge\?portal=treasurer$/);
  await expect(page.getByRole("link", { name: "Start sign-in again" })).toHaveAttribute("href", "/login/treasurer");
  await page.getByRole("button", { name: "Use a backup code" }).click();
  await expect(page.getByLabel("Backup code", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use an authenticator code" }).click();
  await page.getByLabel("Six-digit authenticator code").fill("000000");
  const verification = page.waitForResponse((response) => response.url().endsWith("/api/auth/two-factor/verify-totp"));
  await page.getByRole("button", { name: "Verify code" }).click();
  expect((await verification).status()).toBe(401);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Verification failed");
  await page.goto("/auth/two-factor", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/sign-in\?/);
});
