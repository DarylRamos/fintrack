import { expect, test, type Page } from "@playwright/test";

import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";

// The header's bell and its panel, and the Notifications page (unit 6.2). The app can't raise an alert until unit
// 6.3, so the test account has none: opening, marking and deleting are covered end to end there. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Tests.

for (const path of ["/api/notifications/unread-count", "/api/notifications/latest"]) {
  test(`${path} needs a session`, async ({ playwright, baseURL }) => {
    const request = await playwright.request.newContext({ baseURL });
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toBe("no-store");
    await request.dispose();
  });
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  const heading = (page: Page) => page.getByRole("heading", { level: 1 }).filter({ visible: true });
  // From md the bell is a button for its panel; on phones a link to the page.
  const bell = (page: Page, isMobile: boolean) =>
    page.locator("#main").getByRole(isMobile ? "link" : "button", { name: /^Notifications/ });

  for (const [path, title] of [
    ["/dashboard", "Dashboard"],
    ["/budgets", "Budgets"],
    ["/profile", "Profile"],
  ]) {
    test(`the bell on ${path} leads to Notifications`, async ({ page, isMobile }) => {
      await page.goto(path);
      await expect(heading(page)).toHaveText(title);
      await bell(page, isMobile).click();
      if (!isMobile) {
        const panel = page.getByRole("dialog", { name: "Notifications" });
        await expect(panel.getByText("No notifications yet.")).toBeVisible();
        await panel.getByRole("link", { name: "View all" }).click();
        await expect(panel).toBeHidden();
      }
      await expect(page).toHaveURL("/notifications");
      await expect(heading(page)).toHaveText("Notifications");
      await expect(page.getByText("No notifications yet.")).toBeVisible();
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
    });
  }

  test("the panel closes on Escape and on a click outside, and gives the focus back", async ({ page, isMobile }) => {
    test.skip(isMobile, "The panel is from md only");
    await page.goto("/budgets");
    const panel = page.getByRole("dialog", { name: "Notifications" });
    await bell(page, false).click();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(bell(page, false)).toBeFocused();
    await bell(page, false).click();
    await expect(panel).toBeVisible();
    await heading(page).click();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL("/budgets");
  });

  test("the bell matches the avatar, with no greeting or Settings beside them", async ({ page, isMobile }) => {
    await page.goto("/budgets");
    const avatar = page.getByRole("button", { name: "Account menu" });
    await expect(avatar).toBeVisible();
    const circles = [bell(page, isMobile), avatar].map((button) => button.locator("span").first());
    // Retried: a bell measured while its count streams in (the placeholder's swap) has no box.
    await expect(async () => {
      const [bellCircle, avatarCircle] = [(await circles[0].boundingBox())!, (await circles[1].boundingBox())!];
      expect(bellCircle.width).toBeCloseTo(isMobile ? 36 : 44, 0);
      expect([bellCircle.width, bellCircle.height, bellCircle.y]).toEqual([
        avatarCircle.width,
        avatarCircle.height,
        avatarCircle.y,
      ]);
    }).toPass({ timeout: 5000 });
    await expect(page.locator("#main").getByRole("link", { name: "Settings" })).toHaveCount(0);
  });

  test("on phones the bell sits left of the avatar in the top bar", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Phone layout only");
    await page.goto("/transactions");
    const avatar = page.getByRole("button", { name: "Account menu" });
    await expect(avatar).toBeVisible();
    await expect(async () => {
      const [bellBox, avatarBox] = [(await bell(page, true).boundingBox())!, (await avatar.boundingBox())!];
      expect(bellBox.width).toBeCloseTo(44, 0);
      expect(bellBox.height).toBeCloseTo(44, 0);
      expect(avatarBox.x - (bellBox.x + bellBox.width)).toBeCloseTo(8, 0);
      expect(bellBox.y + bellBox.height).toBeLessThanOrEqual(64);
    }).toPass({ timeout: 5000 });
  });
});
