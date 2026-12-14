import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, openAccount, openAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { openAddTransaction } from "./transactions-helpers";

// Recurring rules (unit 4.1a). See context/feature-specs/phase-4/4.1a-recurring-rules.md, Tests. The
// signed-out test runs everywhere, including CI. The signed-in ones use the development test account;
// saving runs at desktop width only (the desktop and phone runs share the account). Every account and rule
// this file adds is named "E2U <id> …" (its own prefix) and deleted afterwards, rules first, then the
// accounts with their history, even if a step fails. Unit 4.2 (Question C): a rule starting today gets
// today's entry as it is saved; the daily job itself is covered by the database tests.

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

// The visible status: a page that Cache Components keep hidden has its own (code-standards.md).
function visibleStatus(page: Page) {
  return page.getByRole("status").filter({ visible: true });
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
    await expect(visibleStatus(page)).toHaveText("Recurring transaction deleted.");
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

  test("adds a rule with today's entry, pauses, resumes, edits and deletes it; its account names it", async ({ page, isMobile }) => {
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

      // 1. Add: every 3 days from today, 5 times. The preview shows the next dates and the last one. It is
      // due today, so today's entry is added with it (unit 4.2), and its next date moves on.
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
      await expect(visibleStatus(page)).toHaveText("Recurring transaction added. Today's entry is added too.", {
        timeout: SAVE_TIMEOUT,
      });
      await expect(dialog).toBeHidden();
      const row = ruleLink(page, gym);
      await expect(row).toHaveAccessibleName(
        new RegExp(`every 3 days, ${cash}, -SGD[ \\u00a0]12\\.50, next ${shown(plusDays(today, 3))}$`),
      );

      // 2. Its page: details and next dates.
      await row.click();
      await expect(heading(page)).toHaveText(gym);
      await expect(page.getByText("Every 3 days", { exact: true })).toBeVisible();
      await expect(page.getByText("After 5 times (1 added)")).toBeVisible();

      // 3. Pause, then resume.
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await expect(visibleStatus(page)).toHaveText("Paused.", { timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Resume", exact: true }).click();
      await expect(visibleStatus(page)).toHaveText(`Resumed. Next on ${shown(plusDays(today, 3))}.`, {
        timeout: SAVE_TIMEOUT,
      });

      // 4. Edit the amount: the next date stays.
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const edit = page.getByRole("dialog");
      await page.locator("#edit-recurring-amount").fill("15");
      await edit.getByRole("button", { name: "Save changes" }).click();
      await expect(visibleStatus(page)).toHaveText("Changes saved.", { timeout: SAVE_TIMEOUT });
      await expect(page.getByText(`-SGD${" "}15.00`).first()).toBeVisible();

      // 5. Its account's page links to it (unit 4.1b) and counts today's entry (unit 4.2). With history, the
      // account is archived before it can be deleted; the delete dialog's rule line is in the render tests.
      await openAccounts(page);
      await openAccount(page, cash);
      await expect(page.getByRole("link", { name: "1 recurring transaction", exact: true })).toBeVisible();
      await expect(page.getByText("1 transaction", { exact: true })).toBeVisible();

      // 6. Today's entry is in the history, dated today, and stays when the rule is deleted.
      await page.goto("/transactions");
      const entry = page.getByRole("link", { name: new RegExp(`^${gym}`) }).filter({ visible: true });
      await expect(entry).toHaveCount(1);
      await entry.click();
      await expect(heading(page)).toHaveText(gym);
      await expect(page.getByText(shown(today), { exact: true }).first()).toBeVisible();
      await expect(page.getByText("Repeats every 3 days.")).toBeVisible();
      // Editing the rule changed future entries only: this one keeps 12.50.
      await expect(page.getByText(`-SGD${"\u00a0"}12.50`).first()).toBeVisible();
      await deleteRules(page, `${prefix} `);
      await expect(ruleLink(page, prefix)).toHaveCount(0);
      await page.goto("/transactions");
      await expect(page.getByRole("link", { name: new RegExp(`^${gym}`) }).filter({ visible: true })).toHaveCount(1);
    } finally {
      await deleteRules(page, `${prefix} `);
      await deleteAccounts(page, `${prefix} `);
    }
  });

  // Unit 4.1b (Questions G and H).
  test("Repeat in Add transaction adds the entry and its rule; archiving pauses it; deleting the account deletes it", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(300_000);
    const prefix = `E2U ${randomUUID().slice(0, 8)}`;
    const bank = `${prefix} Bank`;
    const rent = `${prefix} Rent`;
    const today = todayInSingapore();
    const day = Number(today.slice(8));

    try {
      await addAccount(page, { name: bank, currency: "SGD", openingBalance: "0" });

      // 1. Add transaction with Repeat: every month, 3 times in all.
      const add = await openAddTransaction(page);
      await add.getByLabel("Account", { exact: true }).selectOption({ label: `${bank} · SGD` });
      await page.locator("#transaction-amount").fill("20");
      await page.locator("#transaction-date").fill(today);
      await page.locator("#transaction-description").fill(rent);
      await expect(page.locator("#transaction-repeat-repeats")).toHaveCount(0);
      await add.getByRole("checkbox", { name: "Repeat" }).check();
      await expect(page.locator("#transaction-repeat-repeats")).toHaveValue("month");
      await add.getByRole("radio", { name: "After" }).check();
      await page.locator("#transaction-repeat-ends-after").fill("3");
      await expect(add.getByText(/^Next: /)).toBeVisible();
      await noHorizontalScroll(page);
      await add.getByRole("button", { name: "Add transaction" }).filter({ visible: true }).click();
      await expect(visibleStatus(page)).toHaveText(`Transaction added. It repeats every month on day ${day}.`, {
        timeout: SAVE_TIMEOUT,
      });

      // 2. The entry's page names its rule and links to it.
      await page.getByRole("link", { name: new RegExp(`^${rent}`) }).first().click();
      await expect(heading(page)).toHaveText(rent);
      await expect(page.getByText(`Repeats every month on day ${day}.`)).toBeVisible();
      await page.getByRole("link", { name: "View recurring transaction" }).click();
      await expect(heading(page)).toHaveText(rent);
      await expect(page.getByText("After 3 times (1 added)")).toBeVisible();

      // 3. Archiving its account warns first, then pauses it.
      await openAccounts(page);
      await openAccount(page, bank);
      await page.getByRole("button", { name: "Archive", exact: true }).click();
      const notice = page.getByRole("dialog");
      await expect(notice.getByRole("heading", { name: `Archive ${bank}?` })).toBeVisible();
      await expect(notice.getByText("It has 1 active recurring transaction. Archiving pauses it;", { exact: false })).toBeVisible();
      await notice.getByRole("button", { name: "Archive", exact: true }).click();
      await expect(visibleStatus(page)).toHaveText("Account archived. 1 recurring transaction paused.", {
        timeout: SAVE_TIMEOUT,
      });
      await openRecurring(page);
      await expect(ruleLink(page, rent)).toHaveAccessibleName(/, paused$/);

      // 4. Deleting the account, with its history, deletes the rule too.
      await deleteAccounts(page, `${prefix} `);
      await openRecurring(page);
      await expect(ruleLink(page, prefix)).toHaveCount(0);
    } finally {
      await deleteRules(page, `${prefix} `);
      await deleteAccounts(page, `${prefix} `);
    }
  });
});
