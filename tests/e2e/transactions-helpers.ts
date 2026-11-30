import { expect, type Page } from "@playwright/test";

// Add transaction opens a dialog on the Transactions list (owner's UI change of 2026-11-30; it was the
// /transactions/new page, which now redirects to the list). Shared by the signed-in tests.

// Opens the list (unless it is already open) and the Add dialog; returns the dialog.
export async function openAddTransaction(page: Page, { stay = false }: { stay?: boolean } = {}) {
  if (!stay) {
    await page.goto("/transactions");
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transactions");
  await page.getByRole("main").getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Add transaction" })).toBeVisible();
  return dialog;
}
