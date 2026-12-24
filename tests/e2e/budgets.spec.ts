import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// Budgets (unit 6.1). See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Tests. The
// signed-out test runs everywhere, including CI. The signed-in one uses the development test account and saves
// at desktop width only (the desktop and phone runs share the account), resizing to a phone for the phone
// checks. Its accounts are named "E2G <id> …" (its own prefix) and deleted afterwards with their history. It
// budgets two starter categories no other spec uses ("Gifts and donations" and "Entertainment"), and deletes
// their budgets before and after, even if a step fails. Amounts are in the test account's preferred currency,
// so nothing is converted; the checks read the percentages and the words, not the currency's symbol.

const GIFTS = "Gifts and donations";
const FUN = "Entertainment";

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

// The visible status: a page that Cache Components keep hidden has its own (code-standards.md).
function visibleStatus(page: Page) {
  return page.getByRole("status").filter({ visible: true });
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

async function preferredCurrency(page: Page): Promise<string> {
  await page.goto("/profile");
  return page.getByRole("region", { name: "Personal details" }).getByLabel("Preferred currency").inputValue();
}

// The Budgets page once its list has streamed in: the toolbar's or the empty state's Add button.
async function openBudgets(page: Page) {
  await page.goto("/budgets");
  await expect(heading(page)).toHaveText("Budgets");
  await expect(page.getByRole("button", { name: "Add budget" })).toBeVisible();
}

function budgetLink(page: Page, category: string) {
  return page.getByRole("link", { name: new RegExp(`^${category}, `) }).filter({ visible: true });
}

// Deletes the budgets of these categories, on their own pages.
async function deleteBudgets(page: Page, categories: readonly string[]) {
  for (const category of categories) {
    await openBudgets(page);
    const link = budgetLink(page, category);
    if ((await link.count()) === 0) {
      continue;
    }
    await link.click();
    await expect(heading(page)).toHaveText(category);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Delete this budget?" })).toBeVisible();
    await dialog.getByRole("button", { name: "Delete budget" }).click();
    await expect(page).toHaveURL("/budgets", { timeout: SAVE_TIMEOUT });
    await expect(visibleStatus(page)).toHaveText("Budget deleted.");
  }
}

async function addBudget(page: Page, category: string, limit: string) {
  await openBudgets(page);
  await page.getByRole("button", { name: "Add budget" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Add budget" })).toBeVisible();
  await page.locator("#budget-category").selectOption({ label: category });
  await page.locator("#budget-amount").fill(limit);
  await dialog.getByRole("button", { name: "Add budget" }).click();
  await expect(visibleStatus(page)).toHaveText("Budget added.", { timeout: SAVE_TIMEOUT });
  await expect(dialog).toBeHidden();
}

async function addExpense(page: Page, account: string, currency: string, amount: string, description: string, category: string) {
  const dialog = await openAddTransaction(page);
  await dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${account} · ${currency}` });
  await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill(amount);
  await dialog.getByLabel("Category").selectOption({ label: category });
  await dialog.getByLabel("Description").fill(description);
  await dialog.getByRole("button", { name: "Add transaction" }).click();
  await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });
}

test.describe("signed out", () => {
  test("the Budgets page and a budget's page go to sign-in with next", async ({ page }) => {
    for (const path of ["/budgets", `/budgets/${randomUUID()}`]) {
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);
    }
  });
});

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  // A stuck click fails fast, so the step that stuck is reported (not the clean-up's timeout).
  test.use({ storageState: SIGNED_IN_STATE, actionTimeout: SAVE_TIMEOUT });

  test("an unknown budget is a 404, and the page fits", async ({ page }) => {
    await openBudgets(page);
    await noHorizontalScroll(page);
    for (const id of [randomUUID(), "not-a-uuid"]) {
      await page.goto(`/budgets/${id}`);
      await expect(heading(page)).toHaveText("Page not found");
    }
  });

  test("adds a budget, fills it past the alert level and the limit, edits, filters and deletes it", async ({ page, isMobile }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(300_000);
    await deleteBudgets(page, [GIFTS, FUN]);
    await deleteAccounts(page, "E2G [0-9a-f]{8} ");
    const prefix = `E2G ${randomUUID().slice(0, 8)}`;
    const cash = `${prefix} Cash`;
    const gift = `${prefix} gift`;

    try {
      const currency = await preferredCurrency(page);
      await addAccount(page, { name: cash, currency, openingBalance: "0" });

      // 1. Add: the dialog offers the categories without a budget, the limit in the preferred currency, 80%.
      await openBudgets(page);
      await page.getByRole("button", { name: "Add budget" }).click();
      const dialog = page.getByRole("dialog");
      await expect(page.locator("#budget-alert-percent")).toHaveValue("80");
      await expect(dialog.getByText(`In your preferred currency, ${currency}.`)).toBeVisible();
      await expect(page.locator("#budget-currency")).toHaveCount(0);
      await noHorizontalScroll(page);
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await addBudget(page, GIFTS, "100");
      await expect(budgetLink(page, GIFTS)).toHaveAccessibleName(new RegExp(`^${GIFTS}, .+ of .+, 0%$`));

      // 2. A second budget can't take the same category.
      await page.getByRole("button", { name: "Add budget" }).click();
      const options = page.locator("#budget-category option");
      await expect(options.filter({ hasText: FUN })).toHaveCount(1);
      await expect(options.filter({ hasText: GIFTS })).toHaveCount(0);
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

      // 3. Spending 85 of 100: past the 80% alert level, "Nearing limit".
      await addExpense(page, cash, currency, "85", gift, GIFTS);
      await openBudgets(page);
      await expect(budgetLink(page, GIFTS)).toHaveAccessibleName(new RegExp(`, 85%, nearing limit$`));
      await expect(budgetLink(page, GIFTS).getByText("Nearing limit")).toBeVisible();

      // 4. Its page: the meter, the details; lowering the limit to 80 puts it over.
      await budgetLink(page, GIFTS).click();
      await expect(heading(page)).toHaveText(GIFTS);
      await expect(page).toHaveTitle(/^Budget/);
      const meter = page.getByRole("meter");
      await expect(meter).toHaveAttribute("aria-valuenow", "85");
      await expect(page.getByText(/^80%, at /)).toBeVisible();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const edit = page.getByRole("dialog");
      await expect(page.locator("#edit-budget-category")).toHaveValue(/.+/);
      await page.locator("#edit-budget-amount").fill("80");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(visibleStatus(page)).toHaveText("Changes saved.", { timeout: SAVE_TIMEOUT });
      await expect(page.getByText("Over budget")).toBeVisible();
      await expect(page.getByText(/ over · 106%$/)).toBeVisible();
      await expect(meter).toHaveAttribute("aria-valuenow", "100");

      // 5. View transactions: the history, filtered to the category, this month and expenses.
      await page.getByRole("link", { name: "View transactions" }).click();
      await expect(page).toHaveURL(/\/transactions\?.*category=/);
      await expect(page).toHaveURL(/type=expense/);
      await expect(page.getByRole("link", { name: new RegExp(`^${gift}`) }).filter({ visible: true })).toHaveCount(1);

      // 6. Phone width: the page fits, and the Back button returns to the budget.
      await page.goBack();
      await expect(heading(page)).toHaveText(GIFTS);
      await page.setViewportSize({ width: 375, height: 800 });
      await noHorizontalScroll(page);
      await openBudgets(page);
      await noHorizontalScroll(page);
      await budgetLink(page, GIFTS).click();
      await expect(heading(page)).toHaveText(GIFTS);
      await page.getByRole("button", { name: "Back" }).click();
      await expect(page).toHaveURL("/budgets");
      await page.setViewportSize({ width: 1280, height: 800 });

      // 7. Delete: the budget goes, the transaction stays.
      await deleteBudgets(page, [GIFTS]);
      await expect(budgetLink(page, GIFTS)).toHaveCount(0);
      await page.goto("/transactions");
      await expect(page.getByRole("link", { name: new RegExp(`^${gift}`) }).filter({ visible: true })).toHaveCount(1);
    } finally {
      await page.setViewportSize({ width: 1280, height: 800 });
      await deleteBudgets(page, [GIFTS, FUN]);
      await deleteAccounts(page, "E2G [0-9a-f]{8} ");
    }
  });
});
