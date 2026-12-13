import { expect } from "@playwright/test";
export async function verifyActions(page, role, step) {
  const controls = [];
  const check = (name) => controls.push(name);
  const button = (name, root = page) => root.getByRole("button", { name, exact: true });
  const nav = (path) => page.locator('aside .nav-item[href="' + path + '"]');
  await page.waitForLoadState("networkidle");
  step("theme");
  const theme = button("Toggle color theme");
  const dark = () => page.locator("html").evaluate((el) => el.classList.contains("dark"));
  const initial = await dark();
  await theme.click();
  await expect.poll(dark).toBe(!initial);
  await theme.click();
  await expect.poll(dark).toBe(initial);
  check("theme");
  step("search focus");
  const opener = button("Open global search");
  await opener.focus();
  await page.keyboard.press("Enter");
  const query = page.getByRole("dialog", { name: "Search FLOW" }).getByRole("textbox");
  await expect(query).toBeFocused();
  check("open menu");
  await query.fill("missing-action-987");
  await page.getByText("No matching workspace actions.").waitFor();
  check("search");
  await page.keyboard.press("Tab");
  await expect(button("Close search")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(opener).toBeFocused();
  check("close search");
  await page.keyboard.press("Control+k");
  await expect(query).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(query).toBeHidden();
  if (role === "PLATFORM_ADMIN") {
    step("user directory");
    await nav("/admin/users").click();
    const search = page.getByLabel("Search users");
    await search.waitFor();
    check("users");
    const response = () =>
      page.waitForResponse((r) => r.url().includes("/api/platform/users?") && r.ok());
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("q=absent987") && r.ok()),
      search.fill("absent987"),
    ]);
    await expect(page.locator("tbody tr td:nth-child(2)")).toHaveCount(0);
    check("user search");
    await Promise.all([response(), button("Clear").click()]);
    await expect(search).toHaveValue("");
    await page.locator("tbody tr td:nth-child(2)").first().waitFor();
    check("clear");
    step("directory retry");
    await page.route("**/api/platform/users?*", (route) => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await button("Refresh").click();
    await page
      .locator("main [role=alert]")
      .filter({ hasText: "Platform data could not be loaded" })
      .waitFor();
    check("refresh");
    await button("Try again").click();
    await page.locator("tbody tr td:nth-child(2)").first().waitFor();
    check("retry");
    step("stale directory response");
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(
      "**/api/platform/users?*q=latequery",
      async (route) => {
        await held;
        await route.fulfill({ status: 503 });
      },
      { times: 1 },
    );
    await Promise.all([
      page.waitForRequest((r) => r.url().includes("q=latequery")),
      search.fill("latequery"),
    ]);
    await Promise.all([response(), button("Clear").click()]);
    const late = page.waitForResponse((r) => r.url().includes("q=latequery"));
    release();
    await late;
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main [role=alert]")).toHaveCount(0);
    await page.locator("tbody tr td:nth-child(2)").first().waitFor();
  } else {
    step("notifications");
    await button("Notifications").click();
    const drawer = page.getByRole("dialog", { name: "Notifications" });
    await drawer.waitFor();
    check("notifications");
    const refresh = button("Refresh", drawer);
    await expect(refresh).toBeEnabled();
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/notifications") && r.ok()),
      refresh.click(),
    ]);
    await expect(refresh).toBeEnabled();
    await expect(drawer.getByRole("alert")).toHaveCount(0);
    check("reload notifications");
    await button("Close notifications").click();
    await expect(drawer).toBeHidden();
    check("close notifications");
    if (role !== "SECRETARY") {
      step("contributions outage");
      await page.route("**/api/dues", (r) => r.abort(), { times: 1 });
      await nav("/dashboard/dues").click();
      await page.getByRole("alert").filter({ hasText: "Refresh to try again" }).waitFor();
      check("dues");
      step("retry dues");
      await button("Refresh").click();
      await page.getByText("No matching contribution requests.").waitFor();
      await expect(page.locator("main [role=alert]")).toHaveCount(0);
      check("dues refresh");
      step("filter dues");
      await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("Overdue");
      await expect(page.getByText("Overdue INR 0.00")).toBeVisible();
      check("dues status");
    }
    if (role === "MEMBER") {
      step("claim server failure");
      await page.route("**/api/reimbursements", (r) => r.fulfill({ status: 503 }), { times: 1 });
      await nav("/dashboard/reimbursements").click();
      await page.getByText("Reimbursements could not be loaded.").waitFor();
      await expect(page.getByText("No claims yet.")).toHaveCount(0);
      check("claims");
      await button("Refresh").click();
      await page.getByText("No claims yet.").waitFor();
      await expect(page.locator("main [role=alert]")).toHaveCount(0);
      check("claims refresh");
    }
    step("events");
    await nav("/dashboard/events").click();
    const field = page.getByLabel("Search Events");
    await field.waitFor();
    check("events");
    await field.fill("unknown-event");
    await expect(field).toHaveValue("unknown-event");
    await expect(page.locator(".record-cell")).toHaveCount(0);
    check("event search");
    await button("Clear filters").click();
    await expect(field).toHaveValue("");
    check("clear event filters");
  }
  console.log("PASS", role, controls.length, "controls", controls.join(", "));
}
