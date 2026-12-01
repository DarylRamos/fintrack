import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { accountLink, addAccount, deleteAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// The phone Back button on sub-pages and the back gesture on dialogs (owner's UI change of 2026-12-01).
// See context/ui-context.md → Back Button and context/architecture.md → Navigation History. Playwright's
// goBack() is the browser's Back, which is what the phone's back gesture does. This file's accounts
// start with "E2N " (each spec file has its own prefix; see accounts-helpers.ts).

test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
test.use({ storageState: SIGNED_IN_STATE });

const PHONE = { width: 375, height: 812 };

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

function backButton(page: Page) {
  return page.getByRole("button", { name: "Back", exact: true });
}

// From the dashboard to Transactions through the navigation, so the list has an app page before it.
async function transactionsFromDashboard(page: Page, isMobile: boolean) {
  await page.goto("/dashboard");
  await expect(heading(page)).toHaveText("Dashboard");
  if (isMobile) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("dialog", { name: "Sidebar" }).getByRole("link", { name: "Transactions", exact: true }).click();
  } else {
    await page.locator("[data-sidebar='sidebar']").first().getByRole("link", { name: "Transactions", exact: true }).click();
  }
  await expect(heading(page)).toHaveText("Transactions");
}

test("Back closes a dialog, the top one first, and a closed dialog leaves no entry", async ({ page, isMobile }) => {
  await transactionsFromDashboard(page, isMobile);

  // Back with Add transaction open closes it and stays on the list.
  let add = await openAddTransaction(page, { stay: true });
  await page.goBack();
  await expect(add).toBeHidden();
  await expect(page).toHaveURL("/transactions");
  await expect(heading(page)).toHaveText("Transactions");

  // New account over it: Back closes New account only, then Add transaction.
  add = await openAddTransaction(page, { stay: true });
  await add.getByRole("button", { name: "New account" }).click();
  const newAccount = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Add account" }) });
  await expect(newAccount).toBeVisible();
  await page.goBack();
  await expect(newAccount).toBeHidden();
  await expect(page.getByRole("heading", { name: "Add transaction" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL("/transactions");

  // Closed with Cancel (and New account with its ✕), the dialogs leave nothing behind: the next Back
  // leaves the page.
  add = await openAddTransaction(page, { stay: true });
  await add.getByRole("button", { name: "New account" }).click();
  await expect(newAccount).toBeVisible();
  await newAccount.getByRole("button", { name: "Close" }).click();
  await expect(newAccount).toBeHidden();
  await add.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL("/dashboard");
  await expect(heading(page)).toHaveText("Dashboard");
});

test("on phones the account menu sits in the top bar", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only; app-shell.spec.ts checks wider screens");
  await page.goto("/transactions");
  await expect(heading(page)).toHaveText("Transactions");
  const menuButton = page.getByRole("button", { name: "Account menu" });
  await expect(menuButton).toBeVisible();
  const buttonBox = await menuButton.boundingBox();
  const viewport = page.viewportSize();
  expect(buttonBox && viewport).toBeTruthy();
  // Inside the 64px top bar, on the FinTrack line, at its right end.
  const brand = await page.getByRole("link", { name: "FinTrack" }).filter({ visible: true }).boundingBox();
  expect(buttonBox!.y).toBeGreaterThanOrEqual(0);
  expect(buttonBox!.y + buttonBox!.height).toBeLessThanOrEqual(64);
  expect(Math.abs(buttonBox!.y + buttonBox!.height / 2 - (brand!.y + brand!.height / 2))).toBeLessThanOrEqual(2);
  expect(viewport!.width - (buttonBox!.x + buttonBox!.width)).toBeLessThanOrEqual(16);
  // The title has the full width: nothing of it runs under the button.
  const title = await heading(page).boundingBox();
  expect(title!.y).toBeGreaterThan(buttonBox!.y + buttonBox!.height);

  // It stays in the top bar when the page scrolls.
  await page.evaluate(() => window.scrollTo(0, 400));
  const scrolled = await menuButton.boundingBox();
  expect(scrolled!.y).toBeCloseTo(buttonBox!.y, 0);
  // The visible circle is 36px on phones; the button around it stays a 44px touch target.
  expect(buttonBox!.width).toBeCloseTo(44, 0);
  const circle = await menuButton.locator("span").first().boundingBox();
  expect(circle!.width).toBeCloseTo(36, 0);
  // A page from the navigation has no Back button, and on phones no breadcrumb either.
  await expect(backButton(page)).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toBeHidden();
});

test("Back on a sub-page goes to the page before it, or to its parent", async ({ page, isMobile, browser }) => {
  test.skip(isMobile, "Saves at desktop width only; the runs share one account. Resized to a phone below.");
  test.setTimeout(120_000);
  // Accounts an earlier, interrupted run left behind.
  await deleteAccounts(page, "E2N [0-9a-f]{8} ");
  const prefix = `E2N ${randomUUID().slice(0, 8)}`;
  const cash = `${prefix} Cash`;
  const description = `${prefix} commute`;
  const rowLink = () => page.getByRole("link", { name: new RegExp(`^${description},`) });

  try {
    await addAccount(page, { name: cash, currency: "SGD" });
    const add = await openAddTransaction(page);
    await add.getByLabel("Account", { exact: true }).selectOption({ label: `${cash} · SGD` });
    await add.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("12.50");
    await add.getByLabel("Description").fill(description);
    await add.getByRole("button", { name: "Add transaction" }).click();
    await expect(add).toBeHidden({ timeout: SAVE_TIMEOUT });

    // Wider screens show the breadcrumb and no Back button.
    await rowLink().click();
    await expect(heading(page)).toHaveText(description);
    const transactionUrl = page.url();
    await expect(backButton(page)).toBeHidden();
    await expect(page.getByRole("navigation", { name: "breadcrumb" })).toBeVisible();

    await page.setViewportSize(PHONE);

    // From the list: Back shows Back in place of the breadcrumb, and returns to the list.
    await page.goto("/transactions");
    await rowLink().click();
    await expect(heading(page)).toHaveText(description);
    await expect(page.getByRole("navigation", { name: "breadcrumb" })).toBeHidden();
    await backButton(page).click();
    await expect(page).toHaveURL("/transactions");
    await expect(heading(page)).toHaveText("Transactions");

    // Transaction → its account → Back → the transaction → Back → the list.
    await rowLink().click();
    await expect(heading(page)).toHaveText(description);
    await page.getByRole("link", { name: cash, exact: true }).click();
    await expect(heading(page)).toHaveText(cash);
    await backButton(page).click();
    await expect(page).toHaveURL(transactionUrl);
    await expect(heading(page)).toHaveText(description);
    await backButton(page).click();
    await expect(page).toHaveURL("/transactions");

    // After an Edit dialog saves, the phone's back gesture leaves the page (the dialog's entry is gone).
    await rowLink().click();
    await expect(heading(page)).toHaveText(description);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const form = page.getByRole("dialog");
    // Save changes stays off until something changes.
    await form.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("13.00");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form).toBeHidden({ timeout: SAVE_TIMEOUT });
    await expect(page.getByRole("status")).toHaveText("Changes saved.");
    await page.goBack();
    await expect(page).toHaveURL("/transactions");

    // Opened straight from an address in a new tab, Back goes to the parent list.
    const context = await browser.newContext({ storageState: SIGNED_IN_STATE, viewport: PHONE });
    try {
      const fresh = await context.newPage();
      await fresh.goto(transactionUrl);
      await expect(heading(fresh)).toHaveText(description);
      await backButton(fresh).click();
      await expect(fresh).toHaveURL("/transactions");

      await fresh.goto("/accounts");
      const accountUrl = await accountLink(fresh, cash).getAttribute("href");
      const other = await context.newPage();
      await other.goto(accountUrl!);
      await expect(heading(other)).toHaveText(cash);
      await backButton(other).click();
      await expect(other).toHaveURL("/accounts");
    } finally {
      await context.close();
    }
  } finally {
    await page.setViewportSize({ width: 1440, height: 900 });
    await deleteAccounts(page, prefix);
  }
});
