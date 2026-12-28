import { expect, test, type Page } from "@playwright/test";

import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";

// The Profile page (unit 1.5). See context/feature-specs/phase-1/1.5-profile-and-preferred-currency.md, step 6.
// The signed-out test runs everywhere, including CI. The signed-in one uses the development test
// account. Saving, which changes the preferred currency every spec shares, is in profile-currency.spec.ts.

test.describe("signed out", () => {
  test("/profile goes to sign-in with next", async ({ page }) => {
    await page.goto("/profile");
    await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent("/profile")}`);
  });
});

function details(page: Page) {
  return page.getByRole("region", { name: "Personal details" });
}

function nameField(page: Page) {
  return details(page).getByLabel("Display name");
}

function currencyField(page: Page) {
  return details(page).getByLabel("Preferred currency");
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("shows the email, the name field and the currency picker", async ({ page }) => {
    await page.goto("/profile");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Profile");
    await expect(details(page).getByText("You sign in with this email.")).toBeVisible();
    await expect(nameField(page)).toBeVisible();
    await expect(currencyField(page)).toHaveValue(/^[A-Z]{3}$/);
    await expect(currencyField(page).locator("option")).toHaveCount(30);
    await expect(currencyField(page).locator('option[value="SGD"]')).toHaveText("SGD – Singapore Dollar");
    // The one place that says which rates FinTrack converts with (totals elsewhere carry no rate line).
    await expect(currencyField(page)).toHaveAccessibleDescription(/European Central Bank's daily reference rates/);
    const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(scrolls).toBe(false);
  });
});
