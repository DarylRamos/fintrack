import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, openAccount, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// Changing the preferred currency (unit 3.3, success criterion 4): converted figures follow it, and no
// entry's own amount changes. It runs in its own Playwright project after the desktop and phone runs,
// because the preferred currency is shared by every spec on the one test account (it is also the default
// for a new account). The account's previous currency is put back, and the "E2P <id>" account deleted with
// its history, even if a step fails. See context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md,
// step 5.

function currencyField(page: Page) {
  return page.getByRole("region", { name: "Personal details" }).getByLabel("Preferred currency");
}

async function setPreferred(page: Page, currency: string) {
  await page.goto("/profile");
  await currencyField(page).selectOption(currency);
  const details = page.getByRole("region", { name: "Personal details" });
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByRole("status")).toHaveText("Saved", { timeout: SAVE_TIMEOUT });
}

function convertedLine(page: Page) {
  return page.getByRole("main").locator("p", { hasText: /ECB rate of \d{1,2} [A-Z][a-z]{2} \d{4}$/ }).filter({ visible: true });
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("converted figures follow the preferred currency; stored amounts never change", async ({ page }) => {
    test.setTimeout(180_000);
    await deleteAccounts(page, "E2P [0-9a-f]{8}");
    const name = `E2P ${randomUUID().slice(0, 8)}`;
    const description = `${name} taxi`;
    await page.goto("/profile");
    const original = await currencyField(page).inputValue();

    try {
      await setPreferred(page, "SGD");
      await addAccount(page, { name, currency: "CHF", openingBalance: "100" });
      const dialog = await openAddTransaction(page);
      await dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${name} · CHF` });
      await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("12.50");
      await dialog.getByLabel("Description").fill(description);
      await dialog.getByRole("button", { name: "Add transaction" }).click();
      await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });
      await page.getByRole("link", { name: new RegExp(`^${description}`) }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(description);
      const transactionUrl = page.url();

      // In SGD.
      await expect(page.getByText("-CHF\u00a012.50", { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(convertedLine(page)).toContainText("-SGD\u00a0");

      // In NOK: the converted line follows; the transaction's own amount doesn't move.
      await setPreferred(page, "NOK");
      await page.goto(transactionUrl);
      await expect(page.getByText("-CHF\u00a012.50", { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(convertedLine(page)).toContainText("-NOK\u00a0");
      await page.goto("/accounts");
      await openAccount(page, name);
      await expect(page.getByText("CHF\u00a087.50", { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(convertedLine(page)).toContainText("NOK\u00a0");

      // In CHF itself: nothing to convert, so no line.
      await setPreferred(page, "CHF");
      await page.goto(transactionUrl);
      await expect(page.getByText("-CHF\u00a012.50", { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(convertedLine(page)).toHaveCount(0);
    } finally {
      await setPreferred(page, original);
      await deleteAccounts(page, "E2P [0-9a-f]{8}");
    }
  });
});
