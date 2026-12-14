import { randomUUID } from "node:crypto";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, openAccount, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// The transaction history's filters (unit 2.6). See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, step 7. Signed in with the development test
// account; saving runs at desktop width only (the desktop and phone runs share the account). Every account
// this file adds is named "E2H <id> …" (its own prefix) and deleted afterwards with its history, even if a
// step fails. Each check searches for the run's prefix first, so other files' rows on the shared account
// never count. Paging past 50 rows is covered by the database and render tests: adding 51 rows through the
// pages would take minutes.

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

// The list's rows (links to each item's page), by the start of their labels. Hidden ones count:
// the open Filters sheet hides the page behind it from assistive technology.
function rows(page: Page): Locator {
  return page.getByRole("region", { name: "Transaction history", includeHidden: true }).getByRole("link", { includeHidden: true });
}

async function expectRows(page: Page, starts: string[]) {
  await expect(rows(page)).toHaveCount(starts.length);
  for (const [index, start] of starts.entries()) {
    await expect(rows(page).nth(index)).toHaveAttribute("aria-label", new RegExp(`^${start}`));
  }
}

function resultLine(page: Page): Locator {
  return page.locator("main p.text-xs").filter({ hasText: /transfer|match/ });
}

function filtersButton(page: Page): Locator {
  return page.getByRole("main").getByRole("button", { name: /^Filters/ });
}

// The sheet from the right that holds the fields (owner's UI change of 2026-12-02).
function sheet(page: Page): Locator {
  return page.getByRole("dialog", { name: "Filters" });
}

async function openFilters(page: Page) {
  await filtersButton(page).click();
  await expect(sheet(page)).toBeVisible();
}

async function closeFilters(page: Page) {
  await sheet(page).getByRole("button", { name: "Show results" }).click();
  await expect(sheet(page)).toBeHidden();
}

async function addEntry(
  page: Page,
  entry: { type: "Expense" | "Income"; account: string; amount: string; description: string; category: string; tag?: string },
) {
  const dialog = await openAddTransaction(page);
  if (entry.type === "Income") {
    await dialog.getByRole("group", { name: "Type" }).getByText("Income", { exact: true }).click();
    await expect(dialog.getByRole("radio", { name: "Income" })).toBeChecked();
  }
  await dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${entry.account} · SGD` });
  await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill(entry.amount);
  await dialog.getByLabel("Category").selectOption({ label: entry.category });
  await dialog.getByLabel("Description").fill(entry.description);
  if (entry.tag) {
    const tags = dialog.getByLabel("Tags", { exact: true });
    await tags.fill(entry.tag);
    await tags.press("Enter");
  }
  await dialog.getByRole("button", { name: "Add transaction" }).click();
  await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("filters by type, account, category, tag, search and date; keeps them in the address", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(300_000);
    await deleteAccounts(page, "E2H [0-9a-f]{8} ");
    const short = randomUUID().slice(0, 8);
    const prefix = `E2H ${short}`;
    const cash = `${prefix} Cash`;
    const bank = `${prefix} Bank`;
    const tag = `e2h-${short}`;
    const market = `${prefix} market`;
    const pay = `${prefix} pay`;
    const note = `${prefix} top-up`;

    try {
      // 1. Two accounts, an expense with a category and a tag, an income, and a transfer with a note.
      await addAccount(page, { name: cash, currency: "SGD", openingBalance: "100" });
      await addAccount(page, { name: bank, currency: "SGD" });
      await addEntry(page, { type: "Expense", account: cash, amount: "12.00", description: market, category: "Groceries", tag });
      await addEntry(page, { type: "Income", account: bank, amount: "500.00", description: pay, category: "Salary" });
      const add = await openAddTransaction(page);
      await add.getByRole("group", { name: "Type" }).getByText("Transfer", { exact: true }).click();
      await page.locator("#transfer-from").selectOption({ label: `${cash} · SGD` });
      await page.locator("#transfer-to").selectOption({ label: `${bank} · SGD` });
      await page.locator("#transfer-amount").fill("20");
      await page.locator("#transfer-note").fill(note);
      await add.getByRole("button", { name: "Add transfer" }).click();
      await expect(add).toBeHidden({ timeout: SAVE_TIMEOUT });

      // 2. Search for the run's prefix: its four rows, newest entry first.
      await page.goto("/transactions");
      await openFilters(page);
      await page.locator("#history-search").fill(prefix);
      await page.locator("#history-search").press("Enter");
      await expect(page).toHaveURL(/[?&]q=E2H/);
      await expectRows(page, [`Sent to ${bank}`, `Received from ${cash}`, pay, market]);
      await expect(resultLine(page)).toHaveText("4 match your filters");

      // Type.
      await page.locator("#history-type").selectOption("expense");
      await expect(page).toHaveURL(/type=expense/);
      await expectRows(page, [market]);
      await expect(resultLine(page)).toHaveText("1 matches your filters");
      await page.locator("#history-type").selectOption("transfer");
      await expectRows(page, [`Sent to ${bank}`, `Received from ${cash}`]);
      await expect(page.locator("#history-category")).toBeDisabled();
      await expect(page.locator("#history-tag")).toBeDisabled();
      await page.locator("#history-type").selectOption("");

      // Account: only Cash's own side of the transfer.
      await page.locator("#history-account").selectOption({ label: `${cash} · SGD` });
      await expect(page).toHaveURL(/account=[0-9a-f-]{36}/);
      await expectRows(page, [`Sent to ${bank}`, market]);
      await page.locator("#history-account").selectOption("");
      await expect(page).not.toHaveURL(/account=/);

      // Category and tag: transactions only.
      await page.locator("#history-category").selectOption({ label: "Groceries" });
      await expectRows(page, [market]);
      await page.locator("#history-category").selectOption("");
      await page.locator("#history-tag").selectOption({ label: tag });
      await expectRows(page, [market]);
      await page.locator("#history-tag").selectOption("");
      await expectRows(page, [`Sent to ${bank}`, `Received from ${cash}`, pay, market]);

      // Search a description, in another case, and a transfer's note (both rows).
      await page.locator("#history-search").fill(`${prefix} PAY`);
      await page.locator("#history-search").press("Enter");
      await expectRows(page, [pay]);
      await page.locator("#history-search").fill(note.toUpperCase());
      await page.locator("#history-search").press("Enter");
      await expectRows(page, [`Sent to ${bank}`, `Received from ${cash}`]);
      await page.locator("#history-search").fill(prefix);
      await page.locator("#history-search").press("Enter");
      await expectRows(page, [`Sent to ${bank}`, `Received from ${cash}`, pay, market]);

      // 3. This month fills From and To; editing From makes it a custom range.
      await page.locator("#history-date").selectOption("this-month");
      await expect(page).toHaveURL(/from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}/);
      await expect(page.locator("#history-from")).not.toHaveValue("");
      await expectRows(page, [`Sent to ${bank}`, `Received from ${cash}`, pay, market]);
      await page.locator("#history-from").fill("2000-01-02");
      await expect(page).toHaveURL(/from=2000-01-02/);
      await expect(page.locator("#history-date")).toHaveValue("custom");

      // 4. A reload keeps the filters and rows; Clear filters returns the full list.
      await page.locator("#history-type").selectOption("income");
      await expectRows(page, [pay]);
      await expect(sheet(page).locator("p[aria-live=polite]")).toHaveText("1 matches your filters");
      const filtered = page.url();
      await closeFilters(page);
      await expect(filtersButton(page)).toBeFocused();
      await expect(page).toHaveURL(filtered);
      await page.reload();
      await expect(page).toHaveURL(filtered);
      await openFilters(page);
      await expect(page.locator("#history-type")).toHaveValue("income");
      await expect(page.locator("#history-search")).toHaveValue(prefix);
      await closeFilters(page);
      await expectRows(page, [pay]);
      // Opening a row and coming back keeps them too.
      await rows(page).first().click();
      await expect(heading(page)).toHaveText(pay);
      await page.goBack();
      await expect(page).toHaveURL(filtered);
      await expectRows(page, [pay]);
      await page.getByRole("button", { name: "Clear filters" }).click();
      await expect(page).toHaveURL("/transactions");
      await expect(filtersButton(page)).toBeFocused();
      await expect(filtersButton(page)).toHaveText("Filters");
      await expect(resultLine(page)).toHaveText(/transactions? (and|or) transfers?$/);

      // Filters that match nothing.
      await page.goto(`/transactions?q=${encodeURIComponent(`${prefix} nothing`)}`);
      await expect(page.getByText("No transactions match these filters.")).toBeVisible();

      // 5. View transactions on an account's page opens its filtered history.
      await page.goto("/accounts");
      await openAccount(page, cash);
      await page.getByRole("link", { name: "View transactions" }).click();
      await expect(page).toHaveURL(/\/transactions\?account=[0-9a-f-]{36}$/);
      await expectRows(page, [`Sent to ${bank}`, market]);
      await openFilters(page);
      await expect(page.locator("#history-account option:checked")).toHaveText(`${cash} · SGD`);
    } finally {
      await deleteAccounts(page, `${prefix} `);
    }
  });

  test("the Filters sheet opens from the right, and Back closes it with the filters kept", async ({ page }) => {
    await page.goto("/accounts");
    await expect(heading(page)).toHaveText("Accounts");
    await page.goto("/transactions?type=expense");
    await expect(heading(page)).toHaveText("Transactions");
    await expect(filtersButton(page)).toHaveText("Filters · 1 active");
    // On the result line, at the right edge of the list.
    const button = (await filtersButton(page).boundingBox())!;
    const line = (await resultLine(page).boundingBox())!;
    expect(Math.abs(button.y + button.height / 2 - (line.y + line.height / 2))).toBeLessThan(12);
    expect(button.x).toBeGreaterThan(line.x + line.width);
    expect(button.height).toBeLessThan(40);

    await openFilters(page);
    const width = page.viewportSize()!.width;
    await expect
      .poll(async () => {
        const box = (await sheet(page).boundingBox())!;
        return Math.round(box.x + box.width);
      })
      .toBe(width);
    for (const id of ["search", "type", "account", "date", "from", "to", "category", "tag"]) {
      await expect(page.locator(`#history-${id}`)).toBeVisible();
    }
    await noHorizontalScroll(page);
    // Only the sheet's own result line announces while it is open.
    await expect(page.locator("main p[aria-live=polite]").filter({ hasText: /transfer|match/ })).toHaveCount(0);
    await expect(sheet(page).locator("p[aria-live=polite]")).toHaveCount(1);
    const close = (await sheet(page).getByRole("button", { name: "Close" }).boundingBox())!;
    expect(Math.round(close.width)).toBe(width < 640 ? 44 : 32);

    // A change applies at once; Back closes the sheet and keeps it.
    await page.locator("#history-type").selectOption("income");
    await expect(page).toHaveURL("/transactions?type=income");
    await page.goBack();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL("/transactions?type=income");
    await expect(filtersButton(page)).toHaveText("Filters · 1 active");

    // Search still focused when Escape closes the sheet: it applies.
    await openFilters(page);
    await expect(page.locator("#history-type")).toHaveValue("income");
    await page.locator("#history-search").fill("no such row");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL("/transactions?type=income&q=no+such+row");
    await expect(filtersButton(page)).toHaveText("Filters · 2 active");
    await noHorizontalScroll(page);

    // The sheet left nothing behind: the next Back leaves the page.
    await page.goBack();
    await expect(heading(page)).toHaveText("Accounts");
  });
});
