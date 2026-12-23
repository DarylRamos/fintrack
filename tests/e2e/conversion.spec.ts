import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, openAccount, openAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// Converted figures (unit 3.3): an account and a transaction in another currency show their value in the
// preferred currency (no rate date: the Profile page names the rates), the Accounts page shows the active accounts' total, and the
// history shows totals for its filters. See context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md,
// step 5. Signed in with the development test account; saving runs at desktop width only (the desktop and
// phone runs share the account), then resizes to a phone. Every account this file adds is named "E2C <id>"
// and deleted afterwards with its history, even if a step fails. Changing the preferred currency is
// conversion-currency.spec.ts, in its own project after this one.
//
// profile.spec.ts switches the shared account's preferred currency to SGD or EUR and back while other
// files run, so the account here is in a currency that is never the preferred one, and the checks accept
// any preferred currency.

const CANDIDATES = ["CHF", "NOK", "SEK"];

async function foreignCurrency(page: Page): Promise<string> {
  await page.goto("/profile");
  const preferred = await page.getByRole("region", { name: "Personal details" }).getByLabel("Preferred currency").inputValue();
  return CANDIDATES.find((code) => code !== preferred)!;
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

// The muted line under an amount: "≈ SGD 1,234.50", read as "About …", with no rate date.
function convertedLine(page: Page) {
  return page.getByRole("main").locator('[data-slot="converted-amount"]').filter({ visible: true });
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("converted amounts, the Accounts total and the history's totals show no rate line", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(180_000);
    await deleteAccounts(page, "E2C [0-9a-f]{8}");
    const name = `E2C ${randomUUID().slice(0, 8)}`;
    const description = `${name} dinner`;
    const currency = await foreignCurrency(page);

    try {
      await addAccount(page, { name, currency, openingBalance: "250" });

      // The Accounts page: the active accounts' total, with no rate line (the Profile page says which rates).
      await openAccounts(page);
      const total = page.getByRole("region", { name: "Total of active accounts" });
      await expect(total).toBeVisible();
      await expect(total.locator("p")).toHaveCount(1);
      await expect(total.getByText(/ECB/)).toHaveCount(0);

      // The account's page: the balance in its own currency, then its value in the preferred one.
      await openAccount(page, name);
      // The balance (the opening balance below it reads the same).
      await expect(page.getByText(`${currency}\u00a0250.00`, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await expect(convertedLine(page)).toBeVisible();
      await expect(convertedLine(page)).toContainText("About");
      await expect(convertedLine(page)).not.toContainText("ECB");

      // A transaction on it, dated today.
      const dialog = await openAddTransaction(page);
      await dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${name} · ${currency}` });
      await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("40");
      await dialog.getByLabel("Description").fill(description);
      await dialog.getByRole("button", { name: "Add transaction" }).click();
      await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });

      // The history filtered to the account: its totals, then the transaction's own page.
      await openAccounts(page);
      await openAccount(page, name);
      await page.getByRole("link", { name: "View transactions" }).click();
      await expect(page).toHaveURL(/\/transactions\?account=/);
      const totals = page.getByRole("region", { name: "Totals" });
      await expect(totals.getByText("Expenses", { exact: true })).toBeVisible();
      await expect(totals.getByText("Income", { exact: true })).toHaveCount(0);
      await expect(totals.getByText(/ECB/)).toHaveCount(0);

      await page.getByRole("link", { name: new RegExp(`^${description}`) }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(description);
      // The original amount stays as entered; the converted one follows it, with the same sign.
      await expect(page.getByText(`-${currency}\u00a040.00`, { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(convertedLine(page)).toContainText(/About -/);

      // At phone width the figures fit without a horizontal scroll.
      await page.setViewportSize({ width: 375, height: 812 });
      await expect(convertedLine(page)).toBeVisible();
      await noHorizontalScroll(page);
      await openAccounts(page);
      await expect(page.getByRole("region", { name: "Total of active accounts" })).toBeVisible();
      await noHorizontalScroll(page);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await deleteAccounts(page, "E2C [0-9a-f]{8}");
    }
  });
});
