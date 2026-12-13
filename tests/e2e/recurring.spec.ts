import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, openAccount, openAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";

// Recurring rules (unit 4.1a). See context/feature-specs/phase-4/4.1a-recurring-rules.md, Tests. The
// signed-out test runs everywhere, including CI. The signed-in ones use the development test account;
// saving runs at desktop width only (the desktop and phone runs share the account). Every account and rule
// this file adds is named "E2U <id> …" (its own prefix) and deleted afterwards, rules first (until unit
// 4.1b, an account with rules can't be deleted), even if a step fails. Nothing here posts a transaction.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Today in the app's time zone (Question D), as YYYY-MM-DD.
function todayInSingapore(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(new Date());
}

function plusDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// The app's date wording: "5 Jan 2027".
function shown(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

// The Recurring page once its list has streamed in: the toolbar's or the empty state's Add button.
async function openRecurring(page: Page) {
  await page.goto("/transactions/recurring");
  await expect(heading(page)).toHaveText("Recurring");
  await expect(page.getByRole("button", { name: "Add recurring transaction" })).toBeVisible();
}

function ruleLink(page: Page, pattern: string) {
  return page.getByRole("link", { name: new RegExp(`^${pattern}`) });
}

// Deletes every rule whose description matches `pattern` (a regular expression source).
async function deleteRules(page: Page, pattern: string) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await openRecurring(page);
    const link = ruleLink(page, pattern).first();
    if ((await link.count()) === 0) {
      return;
    }
    const label = (await link.getAttribute("aria-label")) ?? "";
    await link.click();
    // The rule's page is titled with its description.
    await expect(heading(page)).toHaveText(label.slice(0, label.indexOf(", ")));
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Delete this recurring transaction?" })).toBeVisible();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page).toHaveURL("/transactions/recurring", { timeout: SAVE_TIMEOUT });
    await expect(page.getByRole("status")).toHaveText("Recurring transaction deleted.");
  }
}

test.describe("signed out", () => {
  test("the Recurring page and a rule's page go to sign-in with next", async ({ page }) => {
    for (const path of ["/transactions/recurring", `/transactions/recurring/${randomUUID()}`]) {
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);
    }
  });
});

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  // A stuck click fails fast, so the step that stuck is reported (not the clean-up's timeout).
  test.use({ storageState: SIGNED_IN_STATE, actionTimeout: SAVE_TIMEOUT });

  test("Transactions links to Recurring, the page fits, and an unknown rule is a 404", async ({ page }) => {
    await page.goto("/transactions");
    await page.getByRole("link", { name: "Recurring", exact: true }).click();
    await expect(page).toHaveURL("/transactions/recurring");
    await expect(heading(page)).toHaveText("Recurring");
    await expect(page.getByRole("button", { name: "Add recurring transaction" })).toBeVisible();
    await noHorizontalScroll(page);

    await page.getByRole("button", { name: "Add recurring transaction" }).click();
    const dialog = page.getByRole("dialog");
    for (const id of ["recurring-account", "recurring-amount", "recurring-description", "recurring-starts-on", "recurring-repeats"]) {
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    await expect(page.locator("#recurring-starts-on")).toHaveValue(todayInSingapore());
    await noHorizontalScroll(page);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    for (const id of [randomUUID(), "not-a-uuid"]) {
      await page.goto(`/transactions/recurring/${id}`);
      await expect(heading(page)).toHaveText("Page not found");
    }
  });

  test("adds, pauses, resumes, edits and deletes a rule; its account can't be deleted meanwhile", async ({ page, isMobile }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(300_000);
    await deleteRules(page, "E2U [0-9a-f]{8} ");
    await deleteAccounts(page, "E2U [0-9a-f]{8} ");
    const prefix = `E2U ${randomUUID().slice(0, 8)}`;
    const cash = `${prefix} Cash`;
    const gym = `${prefix} Gym`;
    const today = todayInSingapore();

    try {
      await addAccount(page, { name: cash, currency: "SGD", openingBalance: "0" });

      // 1. Add: every 3 days from today, 5 times. The preview shows the next dates and the last one.
      await openRecurring(page);
      await page.getByRole("button", { name: "Add recurring transaction" }).click();
      const dialog = page.getByRole("dialog");
      await page.locator("#recurring-account").selectOption({ label: `${cash} · SGD` });
      await page.locator("#recurring-amount").fill("12.50");
      await page.locator("#recurring-description").fill(gym);
      await page.locator("#recurring-repeats").selectOption("custom");
      await page.locator("#recurring-count").fill("3");
      await page.locator("#recurring-custom-unit").selectOption("day");
      await dialog.getByRole("radio", { name: "After" }).check();
      await page.locator("#recurring-ends-after").fill("5");
      await expect(dialog.getByText(`Next: ${shown(today)}, ${shown(plusDays(today, 3))}, ${shown(plusDays(today, 6))}`)).toBeVisible();
      await expect(dialog.getByText(`Last on ${shown(plusDays(today, 12))} if never paused.`)).toBeVisible();
      await dialog.getByRole("button", { name: "Add recurring transaction" }).click();
      await expect(page.getByRole("status")).toHaveText("Recurring transaction added.", { timeout: SAVE_TIMEOUT });
      await expect(dialog).toBeHidden();
      const row = ruleLink(page, gym);
      await expect(row).toHaveAccessibleName(new RegExp(`every 3 days, ${cash}, -SGD[ \\u00a0]12\\.50, next ${shown(today)}$`));

      // 2. Its page: details and next dates.
      await row.click();
      await expect(heading(page)).toHaveText(gym);
      await expect(page.getByText("Every 3 days", { exact: true })).toBeVisible();
      await expect(page.getByText("After 5 times (0 added)")).toBeVisible();

      // 3. Pause, then resume.
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Paused.", { timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Resume", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText(`Resumed. Next on ${shown(today)}.`, { timeout: SAVE_TIMEOUT });

      // 4. Edit the amount: the next date stays.
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const edit = page.getByRole("dialog");
      await page.locator("#edit-recurring-amount").fill("15");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByRole("status")).toHaveText("Changes saved.", { timeout: SAVE_TIMEOUT });
      await expect(page.getByText(`-SGD${" "}15.00`).first()).toBeVisible();

      // 5. Its account can't be deleted while it has the rule.
      await openAccounts(page);
      await openAccount(page, cash);
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      const remove = page.getByRole("dialog");
      await remove.getByRole("button", { name: /^Delete/ }).click();
      await expect(remove.getByText("This account has recurring transactions. Delete them first.")).toBeVisible({
        timeout: SAVE_TIMEOUT,
      });
      await remove.getByRole("button", { name: "Cancel" }).click();

      // 6. Delete the rule; no transaction was ever added.
      await deleteRules(page, `${prefix} `);
      await expect(ruleLink(page, prefix)).toHaveCount(0);
      await page.goto("/transactions");
      await expect(page.getByRole("link", { name: new RegExp(`^${gym}`) })).toHaveCount(0);
    } finally {
      await deleteRules(page, `${prefix} `);
      await deleteAccounts(page, `${prefix} `);
    }
  });
});
