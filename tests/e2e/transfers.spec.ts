import { randomUUID } from "node:crypto";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { accountLink, addAccount, deleteAccounts, openAccount, openAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// Transfers between the user's own accounts (unit 2.5). See context/feature-specs/phase-2/2.5-transfers.md,
// step 7. The signed-out test runs everywhere, including CI. The signed-in ones use the development test
// account; saving runs at desktop width only (the desktop and phone runs share the account). Every
// account this file adds is named "E2X <id> …" (its own prefix) and deleted afterwards with its history,
// even if a step fails.

const NBSP = " ";

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

// A list row by the start of its accessible name (a regular expression source). Accessible names turn
// the money's non-breaking space into a plain one.
function row(page: Page, start: string) {
  return page.getByRole("link", { name: new RegExp(`^${start.replaceAll(NBSP, " ")}`) });
}

// The Add dialog's tabs: the radio is visually hidden behind its label, which is what people click.
async function chooseTab(dialog: Locator, name: "Expense" | "Income" | "Transfer") {
  await dialog.getByRole("group", { name: "Type" }).getByText(name, { exact: true }).click();
  await expect(dialog.getByRole("radio", { name })).toBeChecked();
}

async function expectBalance(page: Page, name: string, balance: string) {
  await openAccounts(page);
  await expect(accountLink(page, name)).toContainText(balance);
}

test.describe("signed out", () => {
  test("a transfer's page goes to sign-in with next", async ({ page }) => {
    const path = `/transactions/transfers/${randomUUID()}`;
    await page.goto(path);
    await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);
  });
});

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("the Transfer tab fits, and an unknown transfer is a 404", async ({ page }) => {
    const add = await openAddTransaction(page);
    for (const tab of ["Expense", "Income", "Transfer"]) {
      await expect(add.getByRole("radio", { name: tab })).toHaveCount(1);
    }
    await chooseTab(add, "Transfer");
    for (const id of ["transfer-from", "transfer-to", "transfer-amount", "transfer-fee", "transfer-date", "transfer-note"]) {
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    await expect(page.locator("#transaction-description")).toBeHidden();
    await expect(add.getByRole("button", { name: "Add transfer" })).toBeVisible();
    await noHorizontalScroll(page);
    await add.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();
    await expect(add).toBeHidden();

    for (const id of [randomUUID(), "not-a-uuid"]) {
      await page.goto(`/transactions/transfers/${id}`);
      await expect(heading(page)).toHaveText("Page not found");
    }
  });

  test("adds, edits and deletes transfers; deleting an account keeps the other account's balance", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(300_000);
    await deleteAccounts(page, "E2X [0-9a-f]{8} ");
    const prefix = `E2X ${randomUUID().slice(0, 8)}`;
    const cash = `${prefix} Cash`;
    const bank = `${prefix} Bank`;
    const yen = `${prefix} Yen`;

    try {
      // 1. Two SGD accounts and a JPY one.
      await addAccount(page, { name: cash, currency: "SGD", openingBalance: "100" });
      await addAccount(page, { name: bank, currency: "SGD" });
      await addAccount(page, { name: yen, currency: "JPY" });

      // 2. An amount typed on Expense carries to Transfer, with the date.
      const add = await openAddTransaction(page);
      await add.getByLabel("Account", { exact: true }).selectOption({ label: `${cash} · SGD` });
      await page.locator("#transaction-amount").fill("25.50");
      await chooseTab(add, "Transfer");
      await expect(page.locator("#transfer-amount")).toHaveValue("25.50");
      await expect(page.locator("#transfer-from option:checked")).toHaveText(`${cash} · SGD`);
      await expect(page.locator("#transfer-date")).not.toHaveValue("");
      // To never offers From's account.
      await expect(page.locator("#transfer-to option", { hasText: cash })).toHaveCount(0);

      // 3. 25.50 from Cash to Bank with a 1.00 fee and a note.
      await page.locator("#transfer-to").selectOption({ label: `${bank} · SGD` });
      await expect(page.locator("#transfer-to-amount")).toHaveCount(0);
      await page.locator("#transfer-fee").fill("1.00");
      await page.locator("#transfer-note").fill("Top-up");
      await add.getByRole("button", { name: "Add transfer" }).click();
      await expect(add).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Transfer added.");
      await expect(row(page, `Sent to ${bank}, transfer, ${cash}, -SGD${NBSP}25.50`)).toBeVisible();
      await expect(row(page, `Received from ${cash}, transfer, ${bank}, \\+SGD${NBSP}25.50`)).toBeVisible();
      await expect(row(page, `Transfer fee, expense, ${cash}, -SGD${NBSP}1.00`)).toBeVisible();
      await expectBalance(page, cash, `SGD${NBSP}73.50`);
      await expectBalance(page, bank, `SGD${NBSP}25.50`);

      // 4. Across currencies: Amount received appears, in To's currency.
      const second = await openAddTransaction(page);
      await chooseTab(second, "Transfer");
      await page.locator("#transfer-from").selectOption({ label: `${cash} · SGD` });
      await page.locator("#transfer-to").selectOption({ label: `${yen} · JPY` });
      await page.locator("#transfer-amount").fill("10");
      await expect(page.getByText(`What arrived in ${yen}, after any conversion.`)).toBeVisible();
      await page.locator("#transfer-to-amount").fill("1125");
      await second.getByRole("button", { name: "Add transfer" }).click();
      await expect(second).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(row(page, `Received from ${cash}, transfer, ${yen}, \\+¥1,125`)).toBeVisible();
      await expectBalance(page, cash, `SGD${NBSP}63.50`);
      await expectBalance(page, yen, "¥1,125");

      // 5. Edit the first transfer from its page: both balances move; the fee links back.
      await page.goto("/transactions");
      await row(page, `Sent to ${bank}, `).click();
      await expect(heading(page)).toHaveText("Transfer");
      await expect(page.getByRole("link", { name: cash, exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const edit = page.getByRole("dialog");
      await expect(edit.getByRole("heading", { name: "Edit transfer" })).toBeVisible();
      await page.locator("#edit-transfer-amount").fill("30");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(edit).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Changes saved.");
      await expect(page.getByText(`SGD${NBSP}30.00`).filter({ visible: true }).first()).toBeVisible();
      await page.getByRole("link", { name: `SGD${NBSP}1.00` }).click();
      await expect(heading(page)).toHaveText("Transfer fee");
      await expect(page.getByText("This fee belongs to a transfer.")).toBeVisible();
      await expect(page.getByRole("main").getByRole("button", { name: /^(Edit|Delete)$/ })).toHaveCount(0);
      await page.getByRole("link", { name: "View transfer" }).click();
      await expect(heading(page)).toHaveText("Transfer");
      await expectBalance(page, cash, `SGD${NBSP}59.00`);
      await expectBalance(page, bank, `SGD${NBSP}30.00`);

      // 6. Delete the JPY transfer from its received row: both balances go back.
      await page.goto("/transactions");
      await row(page, `Received from ${cash}, transfer, ${yen}, `).click();
      await expect(heading(page)).toHaveText("Transfer");
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      const confirmTransfer = page.getByRole("dialog");
      await expect(confirmTransfer).toContainText("both accounts' balances change");
      await confirmTransfer.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(page).toHaveURL("/transactions", { timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Transfer deleted.");
      await expect(row(page, `Sent to ${yen}, `)).toHaveCount(0);
      await expect(row(page, `Received from ${cash}, transfer, ${yen}, `)).toHaveCount(0);
      await expectBalance(page, cash, `SGD${NBSP}69.00`);
      await expectBalance(page, yen, "¥0");

      // 7 and 8. Bank has a transfer: archive it, then delete it. The name is asked with the box unticked
      // too (F4); ticked, only Bank's own entries go and Cash's balance stays exactly the same.
      await openAccount(page, bank);
      await expect(page.getByRole("main").getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Archive", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Account archived.", { timeout: SAVE_TIMEOUT });
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      const confirm = page.getByRole("dialog");
      await expect(confirm.getByRole("heading", { name: "Delete this account?" })).toBeVisible();
      await expect(confirm).toContainText("1 transfer");
      const keep = confirm.getByRole("button", { name: "Delete account", exact: true });
      await expect(keep).toBeDisabled();
      await confirm.getByLabel("Type the account's name to confirm").fill(bank);
      await expect(keep).toBeEnabled();
      await confirm.getByLabel("Also delete its transactions").check();
      await expect(confirm).toContainText("Transfers keep the other account");
      await confirm.getByRole("button", { name: "Delete account and transactions" }).click();
      await expect(page).toHaveURL("/accounts", { timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Account and its transactions deleted.");
      await expect(accountLink(page, bank)).toHaveCount(0);
      await expect(accountLink(page, cash)).toContainText(`SGD${NBSP}69.00`);

      await page.goto("/transactions");
      await expect(heading(page)).toHaveText("Transactions");
      await expect(row(page, `Sent to a deleted account, transfer, ${cash}, -SGD${NBSP}30.00`)).toBeVisible();
      await expect(row(page, `Received from ${cash}, transfer, ${bank}`)).toHaveCount(0);
      await expect(row(page, `Transfer fee, expense, ${cash}`)).toBeVisible();
      // Named with its own account: other files' rows on the shared test account can read the same (unit 2.6).
      await row(page, `Sent to a deleted account, transfer, ${cash}, `).click();
      await expect(page.getByText("Deleted account", { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(page.getByRole("main").getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    } finally {
      await deleteAccounts(page, prefix);
    }
  });
});
