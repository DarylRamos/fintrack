import { expect, test, type Page } from "@playwright/test";

import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";

// Saving the Profile page (unit 1.5), with the development test account. In its own project, after the desktop and
// phone runs: it changes the preferred currency, which every spec shares, and budgets and alerts are in it. The
// account's previous values are put back afterwards, even if a step fails.

function details(page: Page) {
  return page.getByRole("region", { name: "Personal details" });
}

function nameField(page: Page) {
  return details(page).getByLabel("Display name");
}

function currencyField(page: Page) {
  return details(page).getByLabel("Preferred currency");
}

async function save(page: Page) {
  await details(page).getByRole("button", { name: "Save" }).click();
  await expect(details(page).getByRole("status")).toHaveText("Saved");
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("saves a name and currency, shows the name in the account menu, and keeps them", async ({ page }) => {
    await page.goto("/profile");
    const originalName = await nameField(page).inputValue();
    const originalCurrency = await currencyField(page).inputValue();
    const newCurrency = originalCurrency === "SGD" ? "EUR" : "SGD";

    try {
      await nameField(page).fill("  Playwright Tester  ");
      await currencyField(page).selectOption(newCurrency);
      await save(page);
      // The stored, trimmed name.
      await expect(nameField(page)).toHaveValue("Playwright Tester");

      // The account menu updates without a reload.
      const menuButton = page.getByRole("button", { name: "Account menu" });
      await expect(menuButton).toHaveText("P");
      await menuButton.click();
      await expect(page.getByRole("menu").getByText("Playwright Tester", { exact: true })).toBeVisible();
      await page.keyboard.press("Escape");

      await page.reload();
      await expect(nameField(page)).toHaveValue("Playwright Tester");
      await expect(currencyField(page)).toHaveValue(newCurrency);

      // A name that is too long shows the field error and isn't saved. maxLength stops typing past 50,
      // so it is removed to reach the rule itself.
      await nameField(page).evaluate((input) => input.removeAttribute("maxlength"));
      await nameField(page).fill("a".repeat(51));
      await details(page).getByRole("button", { name: "Save" }).click();
      await expect(details(page).getByText("Use at most 50 characters.")).toBeVisible();
      await page.reload();
      await expect(nameField(page)).toHaveValue("Playwright Tester");

      // Clearing the name saves "no name": the menu goes back to the email's letter.
      await nameField(page).fill("");
      await save(page);
      await expect(nameField(page)).toHaveValue("");
      await expect(page.getByRole("button", { name: "Account menu" })).not.toHaveText("P");
    } finally {
      await page.goto("/profile");
      await nameField(page).fill(originalName);
      await currencyField(page).selectOption(originalCurrency);
      await save(page);
    }
  });
});
