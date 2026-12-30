import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { addBudget, budgetLink, deleteBudgets, openBudgets } from "./budgets-helpers";
import { openAddTransaction } from "./transactions-helpers";

// The dashboard's summary (unit 5.1 and its revision 1): the Month, Year and All time tabs with their dropdowns,
// Income, Expenses and Savings, the Investments card,
// and each card's link to the Transactions page for the same dates. See
// context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, step 5. Signed in with the development test
// account; saving runs at desktop width only (the runs share the account), then resizes to a phone. Other
// files add entries dated today in parallel, so the figures are checked for what always holds (Savings is
// Income minus Expenses as shown), not for exact amounts. Every account this file adds is named "E2D <id>"
// and deleted afterwards with its history, even if a step fails.

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

// "Today" in the app's time zone (Asia/Singapore), as the server works it out.
function appToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
  }).format(new Date());
}

async function preferredCurrency(page: Page): Promise<string> {
  await page.goto("/profile");
  return page.getByRole("region", { name: "Personal details" }).getByLabel("Preferred currency").inputValue();
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

// A card's link: "Income this month, SGD 1,234.50. View transactions."
function cardLink(page: Page, label: string) {
  return page
    .getByRole("link", {
      name: new RegExp(`^${label} (this month|this year|all time|in [A-Z][a-z]+ \\d{4}|in \\d{4}), `),
    })
    .filter({ visible: true });
}

// "-SGD 1,234.50" → -123450 (in the currency's smallest unit), or null for "Not available". Test code only:
// it compares the figures the page printed.
function minorUnits(text: string): bigint | null {
  if (text === "Not available") {
    return null;
  }
  const negative = text.trim().startsWith("-");
  const digits = text.replace(/[^0-9]/g, "");
  return BigInt(negative ? -1 : 1) * BigInt(digits);
}

async function addEntry(
  page: Page,
  account: string,
  currency: string,
  type: "Expense" | "Income",
  amount: string,
  description: string,
  category: string | null = null,
) {
  const dialog = await openAddTransaction(page);
  if (type === "Income") {
    await dialog.getByRole("group", { name: "Type" }).getByText("Income", { exact: true }).click();
  }
  await dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${account} · ${currency}` });
  await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill(amount);
  if (category !== null) {
    await dialog.getByLabel("Category").selectOption({ label: category });
  }
  await dialog.getByLabel("Description").fill(description);
  await dialog.getByRole("button", { name: "Add transaction" }).click();
  await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });
}

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("the summary for each period, its links, and phone width", async ({ page, isMobile }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(180_000);
    await deleteAccounts(page, "E2D [0-9a-f]{8}");
    const name = `E2D ${randomUUID().slice(0, 8)}`;
    const income = `${name} pay`;
    const currency = await preferredCurrency(page);
    const today = appToday();
    const monthStart = `${today.slice(0, 7)}-01`;

    try {
      await addAccount(page, { name, currency });
      await addEntry(page, name, currency, "Income", "1000", income);
      await addEntry(page, name, currency, "Expense", "1", `${name} coffee`);

      // This month by default: the Month tab, the month and year dropdowns below it, the range beside them, four cards.
      await page.goto("/dashboard");
      await expect(heading(page)).toHaveText("Dashboard");
      const picker = page.getByRole("navigation", { name: "Period" });
      await expect(picker.getByRole("link", { name: "Month" })).toHaveAttribute("aria-current", "true");
      const monthSelect = page.getByLabel("Month", { exact: true }).filter({ visible: true });
      const yearSelect = page.getByLabel("Year", { exact: true }).filter({ visible: true });
      await expect(monthSelect).toHaveValue(today.slice(5, 7));
      await expect(yearSelect).toHaveValue(today.slice(0, 4));
      const values = (select: typeof monthSelect) =>
        select.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
      // This year's months up to this one, January first, never a future month; years newest first.
      const months = await values(monthSelect);
      expect(months.at(-1)).toBe(today.slice(5, 7));
      expect([...months].sort()).toEqual(months);
      const years = await values(yearSelect);
      expect(years[0]).toBe(today.slice(0, 4));
      expect([...years].sort().reverse()).toEqual(years);
      // The tabs above; the dates on the dropdowns' row, beside them.
      const range = page
        .getByRole("main")
        .getByText(/^\d{1,2}\s–\s\d{1,2} [A-Z][a-z]{2} \d{4}$/)
        .filter({ visible: true })
        .first();
      const [tabsBox, yearBox, rangeBox] = await Promise.all([
        picker.boundingBox(),
        yearSelect.boundingBox(),
        range.boundingBox(),
      ]);
      expect(yearBox!.y).toBeGreaterThan(tabsBox!.y + tabsBox!.height - 1);
      expect(rangeBox!.x).toBeGreaterThan(yearBox!.x + yearBox!.width - 1);
      expect(Math.abs(rangeBox!.y + rangeBox!.height / 2 - (yearBox!.y + yearBox!.height / 2))).toBeLessThan(4);
      await expect(cardLink(page, "Income")).toBeVisible();
      await expect(cardLink(page, "Expenses")).toBeVisible();
      await expect(cardLink(page, "Savings")).toBeVisible();
      await expect(page.getByText("No investments yet", { exact: true }).filter({ visible: true })).toBeVisible();

      // Savings is Income minus Expenses as shown.
      const [incomeText, expensesText, savingsText] = await Promise.all(
        ["Income", "Expenses", "Savings"].map((label) => cardLink(page, label).innerText()),
      );
      const [incomeValue, expensesValue, savingsValue] = [incomeText, expensesText, savingsText].map(minorUnits);
      expect(incomeValue).not.toBeNull();
      expect(expensesValue).not.toBeNull();
      expect(savingsValue).toBe(incomeValue! - expensesValue!);
      // At least the 1,000 just added.
      expect(incomeValue! > BigInt(0)).toBe(true);

      // The Income card opens the history for this month's incomes, which lists the new one.
      await cardLink(page, "Income").click();
      await expect(page).toHaveURL(`/transactions?from=${monthStart}&to=${today}&type=income`);
      await expect(heading(page)).toHaveText("Transactions");
      await expect(page.getByRole("link", { name: new RegExp(`^${income},`) }).filter({ visible: true })).toBeVisible();

      // The Year tab: this year, with the year dropdown.
      await page.goto("/dashboard");
      await picker.getByRole("link", { name: "Year" }).click();
      await expect(page).toHaveURL(`/dashboard?year=${today.slice(0, 4)}`);
      await expect(picker.getByRole("link", { name: "Year" })).toHaveAttribute("aria-current", "true");
      await expect(page.getByLabel("Year", { exact: true }).filter({ visible: true })).toHaveValue(today.slice(0, 4));
      await expect(
        page
          .getByRole("main")
          .getByText(/^1 Jan/)
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      await expect(cardLink(page, "Income")).toHaveAccessibleName(/^Income this year, /);
      await expect(cardLink(page, "Income")).toHaveAttribute(
        "href",
        `/transactions?from=${today.slice(0, 4)}-01-01&to=${today}&type=income`,
      );

      // All time: no dropdown, from the earliest entry to today.
      await picker.getByRole("link", { name: "All time" }).click();
      await expect(page).toHaveURL("/dashboard?period=all");
      await expect(page.getByLabel(/^(Month|Year)$/).filter({ visible: true })).toHaveCount(0);
      await expect(cardLink(page, "Income")).toHaveAccessibleName(/^Income all time, /);
      await expect(cardLink(page, "Income")).toHaveAttribute(
        "href",
        new RegExp(`^/transactions\\?from=\\d{4}-\\d{2}-\\d{2}&to=${today}&type=income$`),
      );

      // A past month from the dropdowns, when the account has one: its whole range.
      if (months.length > 1 || years.length > 1) {
        await picker.getByRole("link", { name: "Month" }).click();
        await expect(page).toHaveURL("/dashboard");
        let past: string;
        if (months.length > 1) {
          past = `${today.slice(0, 4)}-${months.at(-2)}`;
          await monthSelect.selectOption(months.at(-2)!);
        } else {
          // January with a past year: the previous year keeps January when it can.
          await yearSelect.selectOption(years[1]);
          await expect(page).toHaveURL(new RegExp(`/dashboard\\?month=${years[1]}-\\d{2}$`));
          past = new URL(page.url()).searchParams.get("month")!;
        }
        await expect(page).toHaveURL(`/dashboard?month=${past}`);
        await expect(monthSelect).toHaveValue(past.slice(5, 7));
        await expect(yearSelect).toHaveValue(past.slice(0, 4));
        await expect(cardLink(page, "Expenses")).toHaveAccessibleName(/^Expenses in [A-Z][a-z]+ \d{4}, /);
        await expect(cardLink(page, "Expenses")).toHaveAttribute(
          "href",
          new RegExp(`^/transactions\\?from=${past}-01&to=${past}-\\d{2}&type=expense$`),
        );
      }

      // 5.1's first addresses still work; an unknown period or a future month shows this month.
      await page.goto("/dashboard?period=this-year");
      await expect(picker.getByRole("link", { name: "Year" })).toHaveAttribute("aria-current", "true");
      await page.goto("/dashboard?period=yesterday");
      await expect(picker.getByRole("link", { name: "Month" })).toHaveAttribute("aria-current", "true");
      await expect(monthSelect).toHaveValue(today.slice(5, 7));
      await page.goto(`/dashboard?month=${Number(today.slice(0, 4)) + 1}-01`);
      await expect(monthSelect).toHaveValue(today.slice(5, 7));
      await expect(yearSelect).toHaveValue(today.slice(0, 4));

      // Phone width: the cards stack, with no horizontal scroll.
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto("/dashboard");
      await expect(cardLink(page, "Income")).toBeVisible();
      const [tabs, dropdown, yearDropdown] = await Promise.all([
        picker.boundingBox(),
        monthSelect.boundingBox(),
        yearSelect.boundingBox(),
      ]);
      expect(dropdown!.y).toBeGreaterThan(tabs!.y);
      // The two dropdowns side by side.
      expect(Math.abs(yearDropdown!.y - dropdown!.y)).toBeLessThan(2);
      const [first, second] = await Promise.all([
        cardLink(page, "Income").boundingBox(),
        cardLink(page, "Expenses").boundingBox(),
      ]);
      expect(second!.y).toBeGreaterThan(first!.y);
      await noHorizontalScroll(page);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await deleteAccounts(page, "E2D [0-9a-f]{8}");
    }
  });
});

// Unit 5.2: the Breakdown. Its own "E2B <id>" accounts, so it never deletes the summary test's. Other files add
// entries in parallel, so the amounts here are large enough to always be among the five named slices, and the
// figures are checked for what always holds.
test.describe("signed in, the breakdown", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("category lists with Others, the labelled assets ring with links, the owing note, keyboard, phone width and hiding", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(240_000);
    await deleteAccounts(page, "E2B [0-9a-f]{8}");
    const id = randomUUID().slice(0, 8);
    const bank = `E2B ${id} bank`;
    const card = `E2B ${id} card`;
    const currency = await preferredCurrency(page);
    const today = appToday();
    const monthStart = `${today.slice(0, 7)}-01`;

    try {
      await addAccount(page, {
        name: bank,
        currency,
        openingBalance: "9000000",
      });
      await addAccount(page, { name: card, currency, openingBalance: "-250" });
      // A second account with money in it, so the assets ring has at least two slices for the keyboard checks.
      await addAccount(page, { name: `E2B ${id} wallet`, currency, openingBalance: "8000000" });
      await addEntry(page, bank, currency, "Expense", "900000", `${bank} course`, "Education");
      await addEntry(page, bank, currency, "Expense", "800000", `${bank} spa`, "Personal care");
      await addEntry(page, bank, currency, "Expense", "5", `${bank} no category`);

      await page.goto("/dashboard");
      const breakdown = page.getByRole("region", { name: "Breakdown" });
      await expect(breakdown).toBeVisible();
      const expenses = breakdown.getByRole("region", { name: "Expenses", exact: true });
      const assets = breakdown.getByRole("region", {
        name: "Assets by account",
      });
      await expect(breakdown.getByRole("region", { name: "Income", exact: true })).toBeVisible();

      // The categories are bars, not a chart figure. The trend beside Assets, Income beside Goals, then Expenses beside
      // Budgets, Goals and Budgets wider (owner's changes of 2026-12-30); no rate line.
      await expect(expenses.getByRole("figure")).toHaveCount(0);
      const income = breakdown.getByRole("region", { name: "Income", exact: true });
      const goals = breakdown.getByRole("region", { name: "Goals", exact: true });
      const budgets = breakdown.getByRole("region", { name: "Budgets", exact: true });
      await expect(goals).toContainText("Coming soon.");
      await expect(budgets).toBeVisible();
      const trend = breakdown.getByRole("region", { name: /^Income and expenses by / });
      await expect(trend).toBeVisible();
      await expect(async () => {
        const [assetsBox, trendBox, incomeBox, goalsBox, expensesBox, budgetsBox] = await Promise.all(
          [assets, trend, income, goals, expenses, budgets].map((card) => card.boundingBox()),
        );
        expect(goalsBox!.y).toBe(incomeBox!.y);
        expect(goalsBox!.x).toBeGreaterThan(incomeBox!.x + incomeBox!.width - 1);
        expect(expensesBox!.y).toBeGreaterThan(incomeBox!.y + incomeBox!.height - 1);
        expect(budgetsBox!.y).toBe(expensesBox!.y);
        expect(budgetsBox!.x).toBeGreaterThan(expensesBox!.x + expensesBox!.width - 1);
        expect(trendBox!.y).toBe(assetsBox!.y);
        expect(assetsBox!.x).toBeGreaterThan(trendBox!.x + trendBox!.width - 1);
        expect(goalsBox!.width).toBeGreaterThan(incomeBox!.width * 1.3);
        expect(budgetsBox!.width).toBeGreaterThan(expensesBox!.width * 1.3);
        expect(incomeBox!.y).toBeGreaterThan(assetsBox!.y + assetsBox!.height - 1);
      }).toPass({ timeout: 10_000 });
      // On a tablet, one column.
      await page.setViewportSize({ width: 768, height: 1024 });
      await expect(async () => {
        const [incomeBox, goalsBox] = await Promise.all([income.boundingBox(), goals.boundingBox()]);
        expect(goalsBox!.y).toBeGreaterThan(incomeBox!.y + incomeBox!.height - 1);
      }).toPass({ timeout: 10_000 });
      await noHorizontalScroll(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(breakdown.getByText(/ECB rate/)).toHaveCount(0);

      // The two categories' rows link to the filtered history; Others (no category) is a plain row, last.
      const education = expenses.getByRole("link", {
        name: /^Education, .+%\. View transactions\.$/,
      });
      await expect(education).toBeVisible();
      await expect(expenses.getByRole("link", { name: /^Personal care, / })).toBeVisible();
      // A horizontal bar per category, the longest first, "Others" (no category) last and not a link.
      const rows = expenses.getByRole("listitem");
      await expect(rows.filter({ has: page.getByRole("link", { name: /^Education, / }) })).toContainText("%");
      await expect(rows.last()).toContainText("Others");
      await expect(rows.last().getByRole("link")).toHaveCount(0);
      const bars = expenses.locator("[data-slot=category-bar]");
      expect((await bars.first().boundingBox())!.width).toBeGreaterThan((await bars.last().boundingBox())!.width);

      // Assets: the bank is a slice linking to its page; the card that owes is a note, not a slice.
      const bankLink = assets.getByRole("link", {
        name: new RegExp(`^${bank}, `),
      });
      await expect(bankLink).toHaveAttribute("href", /^\/accounts\/[0-9a-f-]{36}$/);
      await expect(assets.getByRole("link", { name: new RegExp(`^${card}, `) })).toHaveCount(0);
      await expect(assets.getByText(/^Doesn't count \d+ accounts? that owes? /)).toBeVisible();
      await expect(assets.getByText("As of today", { exact: true })).toBeVisible();

      // Keyboard: Tab reaches the assets chart, which pops its largest slice out. No percentage is printed on
      // the ring itself; every slice is labelled beside it.
      const chart = assets.getByRole("figure");
      await expect(chart).toHaveAccessibleName(new RegExp(`^Assets by account, .+ in total: .*${bank} \\d+%`));
      await expect(chart.locator("svg text").filter({ hasText: "%" })).toHaveCount(0);
      await expect(chart.locator("[data-slot=slice-label]").first()).toBeVisible();
      // The trend card comes first, with a chart and its table's button once it has four months.
      await cardLink(page, "Savings").focus();
      await expect(async () => {
        await page.keyboard.press("Tab");
        await expect(chart).toBeFocused({ timeout: 200 });
      }).toPass({ timeout: 5_000 });
      const active = chart.locator("[data-active=true]");
      await expect(active).toHaveAttribute("data-index", "0");
      // The arrow keys move to the next slice; Escape puts it back; Tab moves on to the labels' links.
      await page.keyboard.press("ArrowRight");
      await expect(active).toHaveAttribute("data-index", "1");
      await page.keyboard.press("Escape");
      await expect(active).toHaveCount(0);
      await page.keyboard.press("Tab");
      await expect(chart.getByRole("link").first()).toBeFocused();
      await expect(active).toHaveAttribute("data-index", "0");
      // Hovering a label pops its slice too.
      await chart.locator("[data-slot=slice-label]").nth(1).hover();
      await expect(active).toHaveAttribute("data-index", "1");

      // A category's link opens the history for this month's expenses in it, which lists the entry.
      await education.click();
      await expect(page).toHaveURL(
        new RegExp(`^.*/transactions\\?from=${monthStart}&to=${today}&type=expense&category=[0-9a-f-]{36}$`),
      );
      await expect(
        page.getByRole("link", { name: new RegExp(`^${bank} course,`) }).filter({ visible: true }),
      ).toBeVisible();

      // Another period changes the category charts, never the assets chart.
      await page.goto(`/dashboard?year=${today.slice(0, 4)}`);
      await expect(page.getByRole("region", { name: "Expenses", exact: true }).getByText(/^1 Jan/)).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Assets by account" }).getByText("As of today", { exact: true }),
      ).toBeVisible();

      // Phone width: the cards stack (Assets, Income, Expenses, with the others between), nothing scrolls sideways.
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto("/dashboard");
      const [first, second, third] = await Promise.all([
        page.getByRole("region", { name: "Assets by account" }).boundingBox(),
        page.getByRole("region", { name: "Income", exact: true }).boundingBox(),
        page.getByRole("region", { name: "Expenses", exact: true }).boundingBox(),
      ]);
      expect(second!.y).toBeGreaterThan(first!.y + first!.height - 1);
      expect(third!.y).toBeGreaterThan(second!.y + second!.height - 1);
      await noHorizontalScroll(page);

      // Hidden for a moment (a browser's device toolbar switching views), the charts step aside instead of
      // drawing at 0x0, which made Recharts warn, and come back once the page shows again.
      const sizeWarnings: string[] = [];
      page.on("console", (message) => {
        if (message.text().includes("should be greater than 0")) {
          sizeWarnings.push(message.text());
        }
      });
      const charts = page.locator("[data-slot=chart]");
      await expect(charts.first()).toBeVisible();
      const drawn = await charts.count();
      await page.evaluate(() => {
        document.body.style.display = "none";
      });
      await expect(charts).toHaveCount(0);
      await page.evaluate(() => {
        document.body.style.display = "";
      });
      await expect(charts).toHaveCount(drawn);
      expect(sizeWarnings).toEqual([]);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await deleteAccounts(page, "E2B [0-9a-f]{8}");
    }
  });
});

// Unit 5.3: the Trends. Its own "E2T <id>" accounts. Other files add entries in parallel (mostly dated today),
// so the amounts are checked against the cards for the same month rather than as fixed figures. See
// context/feature-specs/phase-5/5.3-spending-and-income-trends.md, step 5.

// "2026-08" for four months before today's month ("count" months), in the app's time zone.
function monthsBefore(today: string, count: number): string {
  const index = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 - count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

// "October 2026".
function monthName(month: string): string {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00.000Z`),
  );
}

test.describe("signed in, the trends", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("the trend card, its table against the month's cards, keyboard and phone width", async ({ page, isMobile }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(180_000);
    await deleteAccounts(page, "E2T [0-9a-f]{8}");
    const name = `E2T ${randomUUID().slice(0, 8)}`;
    const currency = await preferredCurrency(page);
    const today = appToday();
    // Four months back, so the trend has at least five months and draws its chart even on an account with no
    // older entries (under four months it shows the table only, checked in tests/unit/trend-render.test.tsx).
    const earlier = monthsBefore(today, 4);

    try {
      await addAccount(page, { name, currency, openingBalance: "100000" });
      await addEntry(page, name, currency, "Income", "1000", `${name} pay`);
      await addEntry(page, name, currency, "Expense", "12", `${name} lunch`);
      // An expense four months ago.
      const dialog = await openAddTransaction(page);
      await dialog.getByLabel("Account", { exact: true }).selectOption({ label: `${name} · ${currency}` });
      await dialog.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("1234.56");
      await dialog.getByLabel("Date", { exact: true }).filter({ visible: true }).fill(`${earlier}-15`);
      await dialog.getByLabel("Description").fill(`${name} repair`);
      await dialog.getByRole("button", { name: "Add transaction" }).click();
      await expect(dialog).toBeHidden({ timeout: SAVE_TIMEOUT });

      // This month: the card in the Breakdown, one chart, the table closed.
      await page.goto("/dashboard");
      const card = page
        .getByRole("region", { name: "Breakdown" })
        .getByRole("region", { name: "Income and expenses by month" });
      await expect(card).toBeVisible();
      const chart = card.getByRole("figure");
      await expect(chart).toHaveAccessibleName(/^Income and expenses by month, .+ to .+\./);
      await expect(card.getByText("Income", { exact: true }).first()).toBeVisible();
      const table = card.getByRole("table");
      await expect(table).toBeHidden();

      // "Show as table": the months newest first, this one "to date", no links.
      await card.getByText("Show as table").click();
      await expect(table).toBeVisible();
      await expect(table.getByRole("columnheader")).toHaveText(["Month", "Income", "Expenses", "Savings"]);
      const rowHeaders = table.getByRole("rowheader");
      // The accessible name: the short form ("Dec 2026") is hidden in a wide card.
      await expect(rowHeaders.first()).toHaveAccessibleName(`${monthName(today.slice(0, 7))} (to date)`);
      await expect(table.getByRole("link")).toHaveCount(0);
      const earlierRow = table.getByRole("row", { name: new RegExp(`^${monthName(earlier)} `) });
      const cells = earlierRow.getByRole("cell");
      const [rowIncome, rowExpenses] = [await cells.nth(0).innerText(), await cells.nth(1).innerText()];
      expect(minorUnits(rowExpenses)!).toBeGreaterThanOrEqual(BigInt(123456));

      // Half of a small desktop: every column still shows, with no scrolling inside the card.
      await page.setViewportSize({ width: 1024, height: 800 });
      await expect(async () => {
        const [cardBox, savingsBox] = await Promise.all([
          card.boundingBox(),
          table.getByRole("columnheader", { name: "Savings" }).boundingBox(),
        ]);
        expect(savingsBox!.x + savingsBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width);
      }).toPass({ timeout: 10_000 });
      await page.setViewportSize({ width: 1440, height: 900 });

      // That month in the period picker: its cards show the same Income and Expenses.
      await page.goto(`/dashboard?month=${earlier}`);
      const figure = async (label: string) => {
        const accessible = (await cardLink(page, label).getAttribute("aria-label")) ?? "";
        return accessible.replace(/^[^,]+, /, "").replace(/\. View transactions\.$/, "");
      };
      expect(await figure("Income")).toBe(rowIncome);
      expect(await figure("Expenses")).toBe(rowExpenses);

      // Keyboard on this month's trend: focus shows the last month, Left moves, Home jumps, Escape hides.
      await page.goto("/dashboard");
      const tooltip = page.locator("[data-slot=trend-tooltip]");
      await chart.focus();
      await expect(tooltip).toContainText(`${monthName(today.slice(0, 7))}, to date`);
      await page.keyboard.press("ArrowLeft");
      await expect(tooltip).toContainText(monthName(monthsBefore(today, 1)));
      await expect(tooltip).toContainText("Savings");
      await page.keyboard.press("Escape");
      await expect(tooltip).toBeHidden();
      await page.keyboard.press("End");
      await expect(tooltip).toContainText(`${monthName(today.slice(0, 7))}, to date`);

      // Phone width: the chart fits, the opened table never scrolls the page sideways.
      await page.setViewportSize({ width: 375, height: 812 });
      await expect(chart).toBeVisible();
      await card.getByText("Show as table").click();
      await expect(table).toBeVisible();
      await noHorizontalScroll(page);
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await deleteAccounts(page, "E2T [0-9a-f]{8}");
    }
  });
});

// The Budgets message (unit 6.4): a budget far over its limit, in a category no other spec budgets or spends in, so
// it ranks among the first three whatever else the shared account holds. The congratulation is checked in
// tests/unit/dashboard-budgets-render.test.tsx, because other specs' budgets can be over at the same time.
test.describe("signed in, the budgets message", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("names where it went over and why, as the Budgets page does, for any period, and fits a phone", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(240_000);
    const category = "Insurance";
    await deleteBudgets(page, [category]);
    await deleteAccounts(page, "E2W [0-9a-f]{8}");
    const name = `E2W ${randomUUID().slice(0, 8)}`;
    const currency = await preferredCurrency(page);

    try {
      await addAccount(page, { name, currency, openingBalance: "0" });
      await addBudget(page, category, "1");
      await addEntry(page, name, currency, "Expense", "5000", `${name} policy`, category);

      // The Budgets page's own figures: "Insurance, SGD 5,000.00 of SGD 1.00, 500000%, over budget, this month only".
      await openBudgets(page);
      const label = (await budgetLink(page, category).getAttribute("aria-label")) ?? "";
      expect(label).toMatch(/^Insurance, .+, [\d,]+%, over budget, this month only$/);

      await page.goto("/dashboard");
      const budgets = page.getByRole("region", { name: "Budgets", exact: true });
      await expect(budgets.getByText(/^You're over budget in /)).toBeVisible();
      const row = budgets.getByRole("listitem").filter({ has: page.getByRole("link", { name: category, exact: true }) });
      // SGD 5,000.00 spent of SGD 1.00.
      await expect(row.getByText(/4,999(\.00)? over$/)).toBeVisible();
      await expect(row.getByText(/^Went over on \d{1,2} [A-Z][a-z]+/)).toBeVisible();
      await expect(budgets.getByText(/^Well done!|^Congratulations!/)).toHaveCount(0);

      // The month's total, and an expense in no category isn't part of it (unit 6.5).
      await expect(budgets.getByRole("meter", { name: "Total spent" })).toBeVisible();
      await addEntry(page, name, currency, "Expense", "3", `${name} other`);
      await page.goto("/dashboard");
      await expect(budgets.getByText(/^Not part of your budget: .+ in categories without a budget\.$/)).toBeVisible();

      // This year: this month is over, in the chart's words and its table.
      const year = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" }).slice(0, 4);
      await page.goto(`/dashboard?year=${year}`);
      const chart = budgets.getByRole("figure", { name: /^Spending against budget by month, / });
      await expect(chart).toHaveAccessibleName(/Over budget in /);
      await expect(chart.locator('[data-slot="over-sign"]').first()).toBeAttached();
      await chart.focus();
      await expect(chart.locator('[data-slot="budgets-tooltip"]')).toContainText(/Over in .*Insurance/);
      await budgets.getByText("Show as table").click();
      await expect(budgets.getByRole("table")).toContainText(/Over in .*Insurance/);
      await page.setViewportSize({ width: 375, height: 812 });
      await noHorizontalScroll(page);
      await page.setViewportSize({ width: 1440, height: 900 });

      // All time: a bar per year.
      await page.goto("/dashboard?period=all");
      await expect(budgets.getByRole("figure", { name: /^Spending against budget by year, All time/ })).toBeVisible();
      await budgets.getByText("Show as table").click();
      await expect(budgets.getByRole("table")).toContainText(/Over budget in \d+ of \d+ months?/);
      await page.goto("/dashboard");

      // Phone width, then the links.
      await page.setViewportSize({ width: 375, height: 812 });
      await expect(row).toBeVisible();
      await noHorizontalScroll(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await row.getByRole("link", { name: category, exact: true }).click();
      await expect(heading(page)).toHaveText(category);
      await page.goto("/dashboard");
      await budgets.getByRole("link", { name: "View all budgets" }).click();
      await expect(page).toHaveURL("/budgets");
    } finally {
      await page.setViewportSize({ width: 1440, height: 900 });
      await deleteBudgets(page, [category]);
      await deleteAccounts(page, "E2W [0-9a-f]{8}");
    }
  });
});

test("signed out, the dashboard goes to sign-in", async ({ page }) => {
  await page.goto("/dashboard?period=this-year");
  await expect(page).toHaveURL(/\/sign-in/);
});
