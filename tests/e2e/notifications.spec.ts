import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { addBudget, addExpense, deleteBudgets, preferredCurrency, visibleStatus } from "./budgets-helpers";

// The header's bell and its panel, and the Notifications page (unit 6.2); alerts raised by saving, and their settings
// on Settings (unit 6.3). The runs share one test account, and other specs' budgets can raise alerts while these run, so
// no test expects an empty list or an exact count. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md and
// 6.3-budget-and-significant-transaction-alerts.md, Tests.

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
  // A stuck click fails fast, so the step that stuck is reported (not the clean-up's timeout).
  test.use({ storageState: SIGNED_IN_STATE, actionTimeout: SAVE_TIMEOUT });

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
        await panel.getByRole("link", { name: "View all" }).click();
        await expect(panel).toBeHidden();
      }
      await expect(page).toHaveURL("/notifications");
      await expect(heading(page)).toHaveText("Notifications");
      // Empty, or the filter over the alerts another spec raised.
      const empty = page.getByRole("link", { name: "Notification settings" });
      await expect(empty.or(page.getByRole("navigation", { name: "Show" }))).toBeVisible();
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

  const settings = (page: Page) => page.getByRole("region", { name: "Notifications", exact: true });

  async function saveSettings(page: Page, large: string | null) {
    await page.goto("/settings#notifications");
    const toggle = settings(page).getByRole("switch", { name: "Large transactions" });
    await expect(toggle).toBeVisible();
    await toggle.setChecked(large !== null);
    if (large !== null) {
      await settings(page).getByLabel("Amount").fill(large);
    }
    await settings(page).getByRole("button", { name: "Save" }).click();
    await expect(settings(page).getByRole("status")).toHaveText("Saved", { timeout: SAVE_TIMEOUT });
  }

  test("the settings card fits, and its amount shows only while large transactions are on", async ({ page }) => {
    await page.goto("/settings");
    const toggle = settings(page).getByRole("switch", { name: "Large transactions" });
    const amount = settings(page).getByLabel("Amount");
    await expect(settings(page).getByRole("switch", { name: "Budget alerts" })).toBeVisible();
    // Nothing is saved here.
    await toggle.setChecked(true);
    await amount.fill("");
    await settings(page).getByRole("button", { name: "Save" }).click();
    await expect(settings(page).getByText("Enter an amount.")).toBeVisible();
    await toggle.setChecked(false);
    await expect(amount).toHaveCount(0);
    const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(scrolls).toBe(false);
  });

  test("saving raises budget and large-transaction alerts; one is opened, marked and deleted", async ({ page, isMobile }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(300_000);
    // A starter category no other spec uses, and amounts far above theirs.
    const category = "Personal care";
    const accounts = "E2S [0-9a-f]{8} ";
    await deleteBudgets(page, [category]);
    await deleteAccounts(page, accounts);
    const prefix = `E2S ${randomUUID().slice(0, 8)}`;
    const cash = `${prefix} Cash`;
    const large = `Large expense: ${prefix} laptop`;
    const row = (title: string) => page.getByRole("main").getByRole("listitem").filter({ hasText: title });

    try {
      const currency = await preferredCurrency(page);
      await addAccount(page, { name: cash, currency, openingBalance: "0" });
      await saveSettings(page, "90,000");
      await page.reload();
      await expect(settings(page).getByRole("switch", { name: "Large transactions" })).toBeChecked();
      await expect(settings(page).getByLabel("Amount")).toHaveValue(/^90000(\.00)?$/);
      await addBudget(page, category, "100000");

      // 85% of the limit, and under the large amount: nearing only, in the bell without a reload.
      await addExpense(page, cash, currency, "85000", `${prefix} soap`, category);
      await expect(bell(page, false)).toHaveAccessibleName(/unread/);
      await bell(page, false).click();
      const panel = page.getByRole("dialog", { name: "Notifications" });
      const nearing = panel.getByRole("listitem").filter({ hasText: `${category} is nearing its limit` });
      await expect(nearing).toContainText("85%");
      await page.keyboard.press("Escape");

      // Past both: over budget and large. The large one opens its transaction and is read.
      await addExpense(page, cash, currency, "95000", `${prefix} laptop`, category);
      await page.goto("/notifications");
      await expect(row(`${category} is over budget`)).toContainText("180%");
      await expect(row(`${prefix} soap`)).toHaveCount(0);
      await page.getByRole("link", { name: new RegExp(`^${large} ?, unread$`) }).click();
      await expect(heading(page)).toHaveText(`${prefix} laptop`);
      await page.goto("/notifications?show=read");
      await expect(row(large)).toBeVisible();

      // Marked as unread, it leaves Read; then it is deleted for good.
      await row(large).getByRole("button", { name: "Mark as unread" }).click();
      await expect(visibleStatus(page)).toHaveText("Marked as unread.");
      await page.goto("/notifications?show=unread");
      await row(large).getByRole("button", { name: "Delete" }).click();
      await expect(visibleStatus(page)).toHaveText("Notification deleted.");
      await page.reload();
      await expect(row(`${category} is over budget`)).toBeVisible();
      await expect(row(large)).toHaveCount(0);

      // The budget takes its alerts with it.
      await deleteBudgets(page, [category]);
      await page.goto("/notifications");
      await expect(page.getByRole("link", { name: "Notification settings" }).or(page.getByRole("navigation", { name: "Show" }))).toBeVisible();
      await expect(row(category)).toHaveCount(0);
    } finally {
      await saveSettings(page, null);
      await deleteBudgets(page, [category]);
      await deleteAccounts(page, accounts);
    }
  });
});
