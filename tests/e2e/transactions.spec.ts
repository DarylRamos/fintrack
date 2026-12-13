import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// Transactions: add, edit and delete (unit 2.2). See
// context/feature-specs/phase-2/2.2-transaction-create-edit-delete.md, step 7. The signed-out tests run
// everywhere, including CI. The signed-in ones use the development test account; saving runs at
// desktop width only (the desktop and phone runs share the account), and every transaction a test adds
// is deleted afterwards, even if a step fails. Descriptions are unique per run, so other data on the
// account doesn't matter. Since unit 2.4 every transaction needs an account: the saving tests add their
// own ("E2E <id> ...", this file's prefix) and delete them, with their transactions, at the end. Since
// the owner's UI change of 2026-11-29 a row opens the transaction's own page, where Edit opens the form
// in a dialog and Delete asks first; status messages hide after a few seconds and never come back. Since
// 2026-11-30 Add transaction opens the form in a dialog on the list too (/transactions/new redirects).

const NBSP = " ";

test.describe("signed out", () => {
  for (const path of ["/transactions", `/transactions/${randomUUID()}`]) {
    test(`${path.replace(/[0-9a-f-]{36}/, "<id>")} goes to sign-in with next`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);
    });
  }
});

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

function rowLink(page: Page, description: string) {
  return page.getByRole("link", { name: new RegExp(`^${description},`) });
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

// The transaction page's Delete, then the dialog's.
async function deleteOpenTransaction(page: Page) {
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL("/transactions", { timeout: SAVE_TIMEOUT });
}

// Opens a row's page and its Edit dialog.
async function openEdit(page: Page, description: string) {
  await rowLink(page, description).click();
  await expect(heading(page)).toHaveText(description);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Edit transaction" })).toBeVisible();
  return dialog;
}

// Deletes every listed transaction whose description starts with `prefix`, through the pages.
async function deleteAll(page: Page, prefix: string) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await page.goto("/transactions");
    await expect(heading(page)).toHaveText("Transactions");
    const link = rowLink(page, `${prefix}[^,]*`).first();
    if ((await link.count()) === 0) {
      return;
    }
    await link.click();
    await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]{36}$/);
    await deleteOpenTransaction(page);
  }
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("the list page and the empty Add dialog fit, with the right defaults", async ({ page }) => {
    await page.goto("/transactions");
    await expect(heading(page)).toHaveText("Transactions");
    await expect(page.getByRole("button", { name: "Add transaction" })).toBeVisible();
    await noHorizontalScroll(page);

    const add = await openAddTransaction(page, { stay: true });
    await expect(page).toHaveURL("/transactions");
    await expect(add.getByRole("radio", { name: "Expense" })).toBeChecked();
    // Unit 2.4: the account comes first, with New account beside it, and there's no Currency select.
    await expect(add.getByLabel("Account", { exact: true })).toBeVisible();
    await expect(add.getByRole("button", { name: "New account" })).toBeVisible();
    await expect(add.getByLabel("Currency")).toHaveCount(0);
    // Today, in the browser's own time zone.
    const today = await page.evaluate(() => {
      const now = new Date();
      const pad = (value: number) => String(value).padStart(2, "0");
      return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    });
    await expect(add.getByLabel("Date", { exact: true }).filter({ visible: true })).toHaveValue(today);
    await noHorizontalScroll(page);

    // Cancel closes it; the old page's address comes back to the list.
    await add.getByRole("button", { name: "Cancel" }).click();
    await expect(add).toBeHidden();
    await page.goto("/transactions/new");
    await expect(page).toHaveURL("/transactions");
    await expect(heading(page)).toHaveText("Transactions");
  });

  test("an empty form shows every error at once", async ({ page }) => {
    const add = await openAddTransaction(page);
    await expect(add.getByLabel("Date", { exact: true }).filter({ visible: true })).not.toHaveValue("");
    // With exactly one active account the form starts with it chosen (unit 2.4); other tests on the
    // shared account may have added some.
    const noAccount = (await add.getByLabel("Account", { exact: true }).inputValue()) === "";
    await add.getByLabel("Date", { exact: true }).filter({ visible: true }).fill("");
    await add.getByRole("button", { name: "Add transaction" }).click();

    await expect(add.getByText("Enter an amount.")).toBeVisible();
    await expect(add.getByText("Enter a date.")).toBeVisible();
    await expect(add.getByText("Enter a description.")).toBeVisible();
    await expect(add.getByLabel("Amount", { exact: true }).filter({ visible: true })).toHaveAttribute("aria-invalid", "true");
    if (noAccount) {
      await expect(add.getByText("Choose an account.", { exact: true })).toBeVisible();
    }
    // Nothing was saved, and the dialog stays open.
    await expect(add).toBeVisible();
  });

  test("adds, edits and deletes a transaction", async ({ page, isMobile }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(90_000);
    // Accounts and rows an earlier, interrupted run left behind.
    await deleteAccounts(page, "E2E [0-9a-f]{8} ");
    const prefix = `E2E ${randomUUID().slice(0, 8)}`;
    const first = `${prefix} groceries`;
    const renamed = `${prefix} freelance fee`;
    const sgd = `${prefix} SGD`;
    const jpy = `${prefix} JPY`;

    try {
      await addAccount(page, { name: sgd, currency: "SGD" });
      await addAccount(page, { name: jpy, currency: "JPY" });

      // Add an expense, in the dialog: it closes, and the list shows the new row with the message.
      const add = await openAddTransaction(page);
      await add.getByLabel("Account", { exact: true }).selectOption({ label: `${sgd} · SGD` });
      await add.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("1,234.5");
      await add.getByLabel("Description").fill(first);
      await add.getByRole("button", { name: "Add transaction" }).click();

      await expect(add).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page).toHaveURL("/transactions");
      await expect(page.getByRole("status")).toHaveText("Transaction added.");
      const row = rowLink(page, first);
      await expect(row).toHaveAccessibleName(new RegExp(`^${first}, expense, ${sgd}, -SGD${NBSP}1,234\\.50, `));
      await expect(row).toContainText(`-SGD${NBSP}1,234.50`);

      // Leaving the page and coming back (a client-side visit, which keeps the page mounted) and a
      // reload both start without the old message.
      const nav = page.locator("[data-sidebar='sidebar']").first();
      await nav.getByRole("link", { name: "Accounts", exact: true }).click();
      await expect(heading(page)).toHaveText("Accounts");
      await nav.getByRole("link", { name: "Transactions", exact: true }).click();
      await expect(heading(page)).toHaveText("Transactions");
      await expect(row).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("");
      await expect(page).toHaveURL("/transactions");

      // The transaction's own page shows it, with its account linked.
      await row.click();
      await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]{36}$/);
      const transactionUrl = page.url();
      await expect(heading(page)).toHaveText(first);
      await expect(page.getByText(`-SGD${NBSP}1,234.50`).filter({ visible: true })).toBeVisible();
      await expect(page.getByRole("link", { name: sgd, exact: true })).toHaveAttribute("href", /^\/accounts\//);
      await noHorizontalScroll(page);

      // Change it to an income in JPY, dated in the past, in the Edit dialog.
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const form = page.getByRole("dialog");
      await expect(form.getByRole("heading", { name: "Edit transaction" })).toBeVisible();
      await expect(form.getByLabel("Amount", { exact: true }).filter({ visible: true })).toHaveValue("1234.50");
      // The radio itself is visually hidden behind its styled label, which is what people click.
      await form.getByRole("group", { name: "Type" }).getByText("Income", { exact: true }).click();
      await expect(form.getByRole("radio", { name: "Income" })).toBeChecked();
      // Unit 2.4: the JPY account makes the amount JPY, so decimals are refused.
      await form.getByLabel("Account", { exact: true }).selectOption({ label: `${jpy} · JPY` });
      await form.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("12.50");
      await form.getByRole("button", { name: "Save changes" }).click();
      await expect(form.getByText("JPY amounts have no decimal places.")).toBeVisible();
      await form.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("150,000");
      await form.getByLabel("Date", { exact: true }).filter({ visible: true }).fill("2026-11-02");
      await form.getByLabel("Description").fill(renamed);
      await form.getByRole("button", { name: "Save changes" }).click();

      // The dialog closes and the page shows the saved values; the message then goes by itself.
      await expect(form).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Changes saved.");
      await expect(heading(page)).toHaveText(renamed);
      await expect(page.getByText("+¥150,000").filter({ visible: true })).toBeVisible();
      await expect(page.getByText("2 Nov 2026", { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(page).toHaveURL(transactionUrl);
      await expect(page.getByRole("status")).toHaveText("", { timeout: 10_000 });

      await page.goto("/transactions");
      await expect(rowLink(page, first)).toHaveCount(0);
      const changed = rowLink(page, renamed);
      await expect(changed).toHaveAccessibleName(`${renamed}, income, ${jpy}, +¥150,000, 2 Nov 2026`);

      // Delete: Cancel keeps it, Delete removes it.
      await changed.click();
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Delete this transaction?" })).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();
      await expect(heading(page)).toHaveText(renamed);

      await deleteOpenTransaction(page);
      await expect(page.getByRole("status")).toHaveText("Transaction deleted.");
      await expect(rowLink(page, renamed)).toHaveCount(0);

      // A reload doesn't show the message again.
      await page.reload();
      await expect(heading(page)).toHaveText("Transactions");
      await expect(page.getByRole("status")).toHaveText("");
    } finally {
      await deleteAll(page, prefix);
      await deleteAccounts(page, prefix);
    }
  });

  // Unit 2.3. See context/feature-specs/phase-2/2.3-categories-and-tags.md, step 7.
  test("saves a category and tags, suggests earlier tags, and follows the type", async ({ page, isMobile }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(120_000);
    await deleteAccounts(page, "E2E [0-9a-f]{8} ");
    const short = randomUUID().slice(0, 8);
    const prefix = `E2E ${short}`;
    const wallet = `${prefix} wallet`;
    // Every form is in a dialog, and only one is open at a time.
    const dialog = page.getByRole("dialog");
    const chooseWallet = () => dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${wallet} · SGD` });
    const first = `${prefix} market`;
    const second = `${prefix} bakery`;
    const weekly = `e2e-${short}-weekly`;
    const family = `e2e-${short}-family`;
    const tags = dialog.getByLabel("Tags", { exact: true });
    const category = dialog.getByLabel("Category");

    try {
      await addAccount(page, { name: wallet, currency: "SGD", kind: "E-wallet" });

      // A new expense with a category and two tags: one ended by a comma, one by Enter.
      await openAddTransaction(page);
      await chooseWallet();
      await expect(category).toHaveValue("");
      await expect(category.locator("option")).toContainText(["No category", "Bills and utilities"]);
      await expect(category.locator("option").last()).toHaveText("Other");
      await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("23.40");
      await category.selectOption({ label: "Groceries" });
      await dialog.getByLabel("Description").fill(first);
      await tags.fill(`${weekly},`);
      await tags.fill(family);
      await tags.press("Enter");
      // Enter adds the tag and doesn't submit.
      await expect(dialog.getByRole("heading", { name: "Add transaction" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: `Remove tag ${weekly}` })).toBeVisible();
      await expect(dialog.getByRole("button", { name: `Remove tag ${family}` })).toBeVisible();
      await expect(tags).toHaveValue("");
      await dialog.getByRole("button", { name: "Add transaction" }).click();

      await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });
      const row = rowLink(page, first);
      await expect(row).toHaveAccessibleName(new RegExp(`^${first}, expense, Groceries, ${wallet}, -SGD${NBSP}23\\.40, `));
      await expect(row).toContainText(`· Expense · Groceries · ${wallet}`);
      // Tags show on the transaction's page, not the list (Question F).
      await expect(row).not.toContainText(weekly);

      // A second transaction, from the same list: the dialog starts empty, not with the first one's
      // values, the earlier tags are suggested, and a different spelling reuses the tag.
      await openAddTransaction(page, { stay: true });
      await expect(dialog.getByLabel("Description")).toHaveValue("");
      await expect(category).toHaveValue("");
      await expect(dialog.getByRole("button", { name: /^Remove tag / })).toHaveCount(0);
      await chooseWallet();
      await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("5");
      await dialog.getByLabel("Description").fill(second);
      // Typing part of an earlier tag suggests it; Escape closes the list (not the dialog) and keeps the text.
      await tags.fill(weekly.slice(0, -2).toUpperCase());
      const suggestion = page.getByRole("option", { name: weekly });
      await expect(suggestion).toBeVisible();
      await tags.press("Escape");
      await expect(suggestion).toBeHidden();
      // Escape closed only the list: the dialog and the draft stay.
      await expect(dialog.getByLabel("Description")).toHaveValue(second);
      await tags.fill(weekly.toUpperCase());
      await tags.press("Enter");
      await dialog.getByRole("button", { name: "Add transaction" }).click();
      await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Transaction added.");
      const secondEdit = await openEdit(page, second);
      // The page lists the reused tag, and the form holds it.
      await expect(page.locator("dd").getByText(weekly, { exact: true })).toBeVisible();
      await expect(secondEdit.getByRole("button", { name: `Remove tag ${weekly}` })).toBeVisible();
      await expect(category).toHaveValue("");
      // Nothing changed yet, so there's nothing to save.
      await expect(secondEdit.getByRole("button", { name: "Save changes" })).toBeDisabled();
      await secondEdit.getByRole("button", { name: "Cancel" }).click();
      await expect(secondEdit).toBeHidden();

      // Edit the first: its category and tags are there; switching to Income resets the category.
      await page.goto("/transactions");
      const firstEdit = await openEdit(page, first);
      await expect(category.locator("option:checked")).toHaveText("Groceries");
      await expect(firstEdit.getByRole("button", { name: `Remove tag ${family}` })).toBeVisible();
      await firstEdit.getByRole("group", { name: "Type" }).getByText("Income", { exact: true }).click();
      await expect(category).toHaveValue("");
      await expect(category.locator("option")).not.toContainText(["Groceries"]);
      await category.selectOption({ label: "Salary" });
      await firstEdit.getByRole("button", { name: `Remove tag ${family}` }).click();
      await expect(firstEdit.getByRole("button", { name: `Remove tag ${family}` })).toHaveCount(0);
      await firstEdit.getByRole("button", { name: "Save changes" }).click();
      await expect(firstEdit).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Changes saved.");

      await page.goto("/transactions");
      await expect(rowLink(page, first)).toHaveAccessibleName(new RegExp(`^${first}, income, Salary, `));
      const again = await openEdit(page, first);
      await expect(category.locator("option:checked")).toHaveText("Salary");
      await expect(again.getByRole("button", { name: `Remove tag ${weekly}` })).toBeVisible();
      await expect(again.getByRole("button", { name: /^Remove tag / })).toHaveCount(1);
      await again.getByRole("button", { name: "Cancel" }).click();

      // The removed tag was used nowhere else, so it is no longer suggested.
      await openAddTransaction(page);
      await tags.fill(family);
      await expect(page.locator("#transaction-tags-suggestions [role=option]")).toHaveCount(0);
      await expect(tags).toHaveAttribute("aria-expanded", "false");
      // A picked suggestion is added at once.
      await tags.fill(weekly.slice(0, -3));
      await page.getByRole("option", { name: weekly }).click();
      await expect(dialog.getByRole("button", { name: `Remove tag ${weekly}` })).toBeVisible();
      await expect(tags).toHaveValue("");
      await dialog.getByRole("button", { name: "Cancel" }).click();
    } finally {
      await deleteAll(page, prefix);
      await deleteAccounts(page, prefix);
    }
  });

  test("ten tags fit at any width, and an eleventh is refused", async ({ page }) => {
    const add = await openAddTransaction(page);
    const tags = add.getByLabel("Tags", { exact: true });
    for (let index = 0; index < 10; index += 1) {
      await tags.fill(`a-long-tag-name-number-${index}`);
      await tags.press("Enter");
    }
    await expect(add.getByRole("button", { name: /^Remove tag / })).toHaveCount(10);
    await noHorizontalScroll(page);
    await tags.fill("eleven");
    await tags.press("Enter");
    await expect(add.getByText("Use at most 10 tags.")).toBeVisible();
    await expect(add.getByRole("button", { name: /^Remove tag / })).toHaveCount(10);
    // Backspace in the empty field removes the last tag.
    await tags.fill("");
    await tags.press("Backspace");
    await expect(add.getByRole("button", { name: /^Remove tag / })).toHaveCount(9);
  });

  test("an unknown or malformed ID shows the 404 inside the app", async ({ page, isMobile }) => {
    for (const id of [randomUUID(), "not-a-uuid"]) {
      // The old edit address goes to the transaction's page (next.config.ts).
      await page.goto(`/transactions/${id}/edit`);
      await expect(page).toHaveURL(`/transactions/${id}`);
      await expect(heading(page)).toHaveText("Page not found");
      await expect(page.getByText("Error 404")).toBeVisible();
      // The shell stays: the sidebar (desktop) or the phone menu button.
      if (isMobile) {
        await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
      } else {
        await expect(page.locator("[data-sidebar='sidebar']").first().getByRole("link", { name: "Transactions" })).toBeVisible();
      }
    }
  });
});
