import { expect, type Page } from "@playwright/test";

import { SAVE_TIMEOUT } from "./accounts-helpers";
import { openAddTransaction } from "./transactions-helpers";

// Budgets in the browser tests, shared by the budgets (unit 6.1) and notifications (unit 6.3) specs. Each spec uses its
// own starter categories, because the runs share one test account.

export function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

// The visible status: a page that Cache Components keep hidden has its own (code-standards.md).
export function visibleStatus(page: Page) {
  return page.getByRole("status").filter({ visible: true });
}

export async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

export async function preferredCurrency(page: Page): Promise<string> {
  await page.goto("/profile");
  return page.getByRole("region", { name: "Personal details" }).getByLabel("Preferred currency").inputValue();
}

// The Budgets page once its list has streamed in: the toolbar's or the empty state's Add button.
export async function openBudgets(page: Page) {
  await page.goto("/budgets");
  await expect(heading(page)).toHaveText("Budgets");
  await expect(page.getByRole("button", { name: "Add budget" })).toBeVisible();
}

export function budgetLink(page: Page, category: string) {
  return page.getByRole("link", { name: new RegExp(`^${category}, `) }).filter({ visible: true });
}

// Deletes the budgets of these categories, on their own pages.
export async function deleteBudgets(page: Page, categories: readonly string[]) {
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

export async function addBudget(page: Page, category: string, limit: string) {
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

export async function addExpense(page: Page, account: string, currency: string, amount: string, description: string, category: string) {
  const dialog = await openAddTransaction(page);
  await dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${account} · ${currency}` });
  await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill(amount);
  await dialog.getByLabel("Category").selectOption({ label: category });
  await dialog.getByLabel("Description").fill(description);
  await dialog.getByRole("button", { name: "Add transaction" }).click();
  await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });
}
