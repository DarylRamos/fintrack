import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { accountLink, addAccount, deleteAccounts, openAccount, openAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// Accounts and balances (unit 2.4). See context/feature-specs/phase-2/2.4-accounts.md, step 7. The signed-out
// tests run everywhere, including CI. The signed-in ones use the development test account; saving runs
// at desktop width only (the desktop and phone runs share the account). Every account this file adds is
// named "E2A <id> …" (its own prefix, so transactions.spec.ts's clean-up never touches it) and deleted
// afterwards, with its transactions, even if a step fails. Since the owner's UI change of 2026-11-29 a
// row opens the account's own page, which holds Edit, Archive, Restore and Delete.

const NBSP = " ";

test.describe("signed out", () => {
  for (const path of ["/accounts", `/accounts/${randomUUID()}`]) {
    test(`${path.replace(/[0-9a-f-]{36}/, "<id>")} goes to sign-in with next`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);
    });
  }
});

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

function rowLink(page: Page, description: string) {
  return page.getByRole("link", { name: new RegExp(`^${description},`) });
}

// The account page's toolbar buttons, in order.
function toolbarButtons(page: Page) {
  return page.getByRole("main").getByRole("button", { name: /^(Edit|Archive|Restore|Delete)$/ });
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("the Accounts page opens from the navigation and fits", async ({ page, isMobile }) => {
    await page.goto("/dashboard");
    if (isMobile) {
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("dialog", { name: "Sidebar" }).getByRole("link", { name: "Accounts", exact: true }).click();
    } else {
      await page
        .locator("[data-sidebar='sidebar']")
        .first()
        .getByRole("link", { name: "Accounts", exact: true })
        .click();
    }
    await expect(page).toHaveURL("/accounts");
    await expect(heading(page)).toHaveText("Accounts");
    await expect(page.getByRole("button", { name: "Add account" })).toBeVisible();
    await noHorizontalScroll(page);

    // The add dialog fits too, with every field.
    await page.getByRole("button", { name: "Add account" }).click();
    const dialog = page.getByRole("dialog");
    for (const label of ["Name", "Kind", "Currency", "Opening balance"]) {
      await expect(dialog.getByLabel(label)).toBeVisible();
    }
    await expect(dialog.getByLabel("Kind")).toHaveValue("bank");
    await noHorizontalScroll(page);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  test("an unknown or malformed account ID shows the 404 inside the app", async ({ page }) => {
    for (const id of [randomUUID(), "not-a-uuid"]) {
      await page.goto(`/accounts/${id}`);
      await expect(heading(page)).toHaveText("Page not found");
      await expect(page.getByText("Error 404")).toBeVisible();
    }
  });

  test("adds accounts, uses one from the transaction form, archives, restores and deletes", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(180_000);
    await deleteAccounts(page, "E2A [0-9a-f]{8} ");
    const prefix = `E2A ${randomUUID().slice(0, 8)}`;
    const savings = `${prefix} Savings`;
    const yen = `${prefix} Yen`;
    const wallet = `${prefix} Wallet`;
    const lunch = `${prefix} lunch`;

    try {
      // Two accounts, with their balances.
      await addAccount(page, { name: savings, currency: "SGD", openingBalance: "100" });
      await expect(accountLink(page, savings)).toContainText("Bank account · SGD · No transactions");
      await expect(accountLink(page, savings)).toContainText(`SGD${NBSP}100.00`);
      await addAccount(page, { name: yen, currency: "JPY", kind: "Cash" });
      await expect(accountLink(page, yen)).toContainText("Cash · JPY · No transactions");
      await expect(accountLink(page, yen)).toContainText("¥0");
      // Rows have no menu any more.
      await expect(page.getByRole("button", { name: /^Actions for / })).toHaveCount(0);

      // A second "savings", in any case, is refused on the name.
      await page.getByRole("button", { name: "Add account" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Name").fill(savings.toLowerCase());
      await dialog.getByRole("button", { name: "Add account" }).click();
      await expect(dialog.getByText("You already have an account called that.")).toBeVisible({ timeout: SAVE_TIMEOUT });
      await dialog.getByRole("button", { name: "Cancel" }).click();

      // The account's own page: the balance and the details, and Delete while it's unused.
      await openAccount(page, savings);
      await expect(page).toHaveURL(/\/accounts\/[0-9a-f-]{36}$/);
      await expect(page.getByText(`SGD${NBSP}100.00`).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText("SGD – Singapore Dollar")).toBeVisible();
      await expect(toolbarButtons(page)).toHaveText(["Edit", "Archive", "Delete"]);
      await noHorizontalScroll(page);

      // Edit it there: the dialog saves, the page follows, and the message goes by itself.
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const edit = page.getByRole("dialog");
      await expect(edit.getByRole("heading", { name: "Edit account" })).toBeVisible();
      await edit.getByLabel("Opening balance").fill("150");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(edit).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Changes saved.");
      await expect(page.getByText(`SGD${NBSP}150.00`).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("", { timeout: 10_000 });
      await page.getByRole("link", { name: "Accounts", exact: true }).first().click();
      await expect(heading(page)).toHaveText("Accounts");

      // New account from inside the Add dialog keeps the draft and is selected (its dialog opens on top).
      const add = await openAddTransaction(page);
      await add.getByLabel("Description").fill(lunch);
      await add.getByRole("button", { name: "New account" }).click();
      const newAccount = page.getByRole("dialog", { name: "Add account" });
      await newAccount.getByLabel("Name").fill(wallet);
      await newAccount.getByLabel("Kind").selectOption({ label: "E-wallet" });
      await newAccount.getByLabel("Currency").selectOption("SGD");
      await newAccount.getByRole("button", { name: "Add account" }).click();
      await expect(newAccount).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(add.getByLabel("Account", { exact: true }).locator("option:checked")).toHaveText(`${wallet} · SGD`);
      await expect(add.getByLabel("Description")).toHaveValue(lunch);
      await expect(page.locator("#transaction-amount + span")).toHaveText("SGD");
      await add.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("12.50");
      await add.getByRole("button", { name: "Add transaction" }).click();
      await expect(add).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(rowLink(page, lunch)).toContainText(`· Expense · ${wallet}`);

      await openAccounts(page);
      await expect(accountLink(page, wallet)).toContainText("E-wallet · SGD · 1 transaction");
      await expect(accountLink(page, wallet)).toContainText(`-SGD${NBSP}12.50`);

      // A used account's currency can't change.
      await openAccount(page, wallet);
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(page.getByRole("dialog").getByLabel("Currency")).toBeDisabled();
      await expect(page.getByRole("dialog").getByText("Used by transactions or transfers, so it can't change.")).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

      // Move the transaction to Savings (same currency), from the transaction's page: both balances follow.
      await page.goto("/transactions");
      await rowLink(page, lunch).click();
      await expect(heading(page)).toHaveText(lunch);
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const form = page.getByRole("dialog");
      await form.getByLabel("Account", { exact: true }).selectOption({ label: `${savings} · SGD` });
      await form.getByRole("button", { name: "Save changes" }).click();
      await expect(form).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("link", { name: savings, exact: true })).toBeVisible();
      await openAccounts(page);
      await expect(accountLink(page, savings)).toContainText(`SGD${NBSP}137.50`);
      await expect(accountLink(page, savings)).toContainText("1 transaction");
      await expect(accountLink(page, wallet)).toContainText("No transactions");

      // Savings is used and active: no Delete, and the page says how.
      await openAccount(page, savings);
      await expect(toolbarButtons(page)).toHaveText(["Edit", "Archive"]);
      await expect(page.getByText("To delete this account, archive it first.")).toBeVisible();

      // Archive it: it moves to Archived, leaves the new-transaction form, and stays on its transaction.
      await page.getByRole("button", { name: "Archive", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Account archived.", { timeout: SAVE_TIMEOUT });
      await expect(toolbarButtons(page)).toHaveText(["Restore", "Delete"]);
      await openAccounts(page);
      await expect(page.getByRole("heading", { name: "Archived" })).toBeVisible();
      await expect(accountLink(page, savings)).toHaveAccessibleName(new RegExp(`^${savings}, archived, `));
      const addAgain = await openAddTransaction(page);
      await expect(addAgain.getByLabel("Account", { exact: true }).locator("option", { hasText: savings })).toHaveCount(0);
      await addAgain.getByRole("button", { name: "Cancel" }).click();
      await page.goto("/transactions");
      await rowLink(page, lunch).click();
      await expect(page.getByText("(archived)").filter({ visible: true })).toBeVisible();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      await expect(
        page.getByRole("dialog").getByLabel("Account", { exact: true }).locator("option:checked"),
      ).toHaveText(`${savings} · SGD (archived)`);
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

      // The transaction's account links to its page. Restore it, archive it again, and delete it with its
      // transaction: the name is asked either way, and the box deletes its history (unit 2.5).
      await page.getByRole("link", { name: savings, exact: true }).click();
      await expect(heading(page)).toHaveText(savings);
      await page.getByRole("button", { name: "Restore", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Account restored.", { timeout: SAVE_TIMEOUT });
      await page.getByRole("button", { name: "Archive", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Account archived.", { timeout: SAVE_TIMEOUT });
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      const confirm = page.getByRole("dialog");
      await expect(confirm.getByRole("heading", { name: "Delete this account?" })).toBeVisible();
      await expect(confirm).toContainText(`${savings} is removed from your accounts.`);
      await expect(confirm).toContainText("1 transaction");
      const keepButton = confirm.getByRole("button", { name: "Delete account", exact: true });
      await expect(keepButton).toBeDisabled();
      await expect(confirm).toContainText(`shown as “${savings} (deleted)”`);
      await confirm.getByLabel("Also delete its transactions").check();
      const deleteButton = confirm.getByRole("button", { name: "Delete account and transactions" });
      await expect(deleteButton).toBeDisabled();
      await confirm.getByLabel("Type the account's name to confirm").fill("not the name");
      await expect(deleteButton).toBeDisabled();
      await confirm.getByLabel("Type the account's name to confirm").fill(`  ${savings.toLowerCase()} `);
      await deleteButton.click();
      await expect(page).toHaveURL("/accounts", { timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Account and its transactions deleted.");
      await expect(accountLink(page, savings)).toHaveCount(0);
      // A reload doesn't show the message again.
      await page.reload();
      await expect(heading(page)).toHaveText("Accounts");
      await expect(accountLink(page, yen)).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("");
      await page.goto("/transactions");
      await expect(heading(page)).toHaveText("Transactions");
      await expect(rowLink(page, lunch)).toHaveCount(0);

      // An unused account is deleted with one confirmation; Cancel keeps it.
      await openAccounts(page);
      await openAccount(page, yen);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page.getByRole("dialog").getByRole("heading", { name: "Delete this account?" })).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(heading(page)).toHaveText(yen);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page).toHaveURL("/accounts", { timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Account deleted.");
      await expect(accountLink(page, yen)).toHaveCount(0);
    } finally {
      await deleteAccounts(page, prefix);
    }
  });
});
