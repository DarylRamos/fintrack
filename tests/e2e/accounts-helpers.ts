import { expect, type Page } from "@playwright/test";

// Accounts through the pages (unit 2.4), shared by the signed-in tests: every transaction now needs an
// account, so a test adds its own and removes them afterwards. Each spec file uses its own name prefix,
// because files run in parallel on the one test account and one file's clean-up must never touch
// another's accounts. Since the owner's UI change of 2026-11-29 each row is a link to the account's own
// page, which holds Edit, Archive, Restore and Delete. See context/feature-specs/phase-2/2.4-accounts.md, step 7.

// A save is a few database round trips, each about 300ms from a laptop to the development pooler.
export const SAVE_TIMEOUT = 15_000;

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

// The Accounts page once its list has streamed in: the toolbar's or the empty state's Add account.
export async function openAccounts(page: Page) {
  await page.goto("/accounts");
  await expect(heading(page)).toHaveText("Accounts");
  await expect(page.getByRole("button", { name: "Add account" })).toBeVisible();
}

// An account's row: one link, named "<name>, [archived, ]<kind> · <CUR> · <count>, <balance>". `name`
// is a regular expression source.
export function accountLink(page: Page, name: string) {
  return page.getByRole("link", { name: new RegExp(`^${name}, `) });
}

// From the Accounts page to the account's own page.
export async function openAccount(page: Page, name: string) {
  await accountLink(page, name).click();
  await expect(heading(page)).toHaveText(name);
}

export async function addAccount(
  page: Page,
  account: { name: string; currency: string; kind?: string; openingBalance?: string },
) {
  await openAccounts(page);
  await page.getByRole("button", { name: "Add account" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Add account" })).toBeVisible();
  await dialog.getByLabel("Name").fill(account.name);
  if (account.kind) {
    await dialog.getByLabel("Kind").selectOption({ label: account.kind });
  }
  await dialog.getByLabel("Currency").selectOption(account.currency);
  if (account.openingBalance) {
    await dialog.getByLabel("Opening balance").fill(account.openingBalance);
  }
  await dialog.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByRole("status")).toHaveText("Account added.", { timeout: SAVE_TIMEOUT });
  await expect(accountLink(page, account.name)).toBeVisible();
}

// Deletes every account whose name matches `pattern` (a regular expression source, anchored at the
// start), with its transactions, on its own page: an unused one at once, a used one archived first and
// then deleted with its history, "Also delete its transactions" ticked and its name typed (unit 2.5).
// Unticked, the account would only be hidden and its test data would stay in development.
export async function deleteAccounts(page: Page, pattern: string) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await openAccounts(page);
    // A prefix of the name, so not `accountLink`, which expects the whole name.
    const link = page.getByRole("link", { name: new RegExp(`^${pattern}`) }).first();
    if ((await link.count()) === 0) {
      return;
    }
    const label = (await link.getAttribute("aria-label")) ?? "";
    const name = label.slice(0, label.indexOf(", "));
    await link.click();
    await expect(heading(page)).toHaveText(name);
    const remove = page.getByRole("button", { name: "Delete", exact: true });
    if ((await remove.count()) === 0) {
      await page.getByRole("button", { name: "Archive", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Account archived.", { timeout: SAVE_TIMEOUT });
    }
    await remove.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: /^Delete this account/ })).toBeVisible();
    const confirm = dialog.getByLabel("Type the account's name to confirm");
    if ((await confirm.count()) > 0) {
      await dialog.getByLabel("Also delete its transactions").check();
      await confirm.fill(name);
    }
    await dialog.getByRole("button", { name: /^Delete/ }).click();
    await expect(page).toHaveURL("/accounts", { timeout: SAVE_TIMEOUT });
    await expect(page.getByRole("status")).toHaveText(/deleted\.$/);
  }
}
