import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { DashboardSummaryView } from "@/components/dashboard/dashboard-summary-view";
import { cardLinkName, emptyText, figureText, summaryNote } from "@/components/dashboard/dashboard-text";
import type { DashboardPeriod } from "@/lib/dashboard/period";
import type { DashboardSummary } from "@/lib/dashboard/summary";

// Unit 5.1 (and revision 1): the dashboard summary's wording and markup. Render tests use react-dom/server in
// Vitest's node environment (code-standards.md). See
// context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, Layout and UI, and The period, revision 1.

const TODAY = "2026-12-16";
const EARLIEST = "2025-11-20";
const THIS_MONTH: DashboardPeriod = { kind: "month", month: "2026-12" };
const NOVEMBER: DashboardPeriod = { kind: "month", month: "2026-11" };
const THIS_YEAR: DashboardPeriod = { kind: "year", year: 2026 };
const LAST_YEAR: DashboardPeriod = { kind: "year", year: 2025 };
const ALL: DashboardPeriod = { kind: "all" };
const NBSP = " ";
const RANGE = { from: "2026-12-01", to: "2026-12-16" };

function summary(overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  return {
    currency: "SGD",
    income: { kind: "amount", amount: "4210.00" },
    expenses: { kind: "amount", amount: "3118.45" },
    savings: { kind: "amount", amount: "1091.55" },
    totals: {
      currency: "SGD",
      income: "4210.00",
      expenses: "3118.45",
      rateDates: { first: "2026-12-02", last: "2026-12-15" },
      leftOut: 0,
      leftOutIncome: 0,
      leftOutExpenses: 0,
    },
    empty: false,
    ...overrides,
  };
}

// React escapes apostrophes and ampersands in attributes and text.
type ViewProps = Parameters<typeof DashboardSummaryView>[0];

function render(props: Omit<ViewProps, "today" | "earliest"> & Partial<Pick<ViewProps, "today" | "earliest">>): string {
  return renderToStaticMarkup(<DashboardSummaryView today={TODAY} earliest={EARLIEST} {...props} />).replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
}

describe("dashboard wording", () => {
  test("figures, negative savings and Not available", () => {
    expect(figureText({ kind: "amount", amount: "4210.00" }, "SGD")).toBe(`SGD${NBSP}4,210.00`);
    expect(figureText({ kind: "amount", amount: "-120.00" }, "SGD")).toBe(`-SGD${NBSP}120.00`);
    expect(figureText({ kind: "unavailable" }, "SGD")).toBe("Not available");
  });

  test("link names and the empty sentence per period", () => {
    expect(cardLinkName("Income", THIS_MONTH, TODAY, "SGD 4,210.00")).toBe(
      "Income this month, SGD 4,210.00. View transactions.",
    );
    expect(cardLinkName("Income", NOVEMBER, TODAY, "SGD 4,210.00")).toBe(
      "Income in November 2026, SGD 4,210.00. View transactions.",
    );
    expect(cardLinkName("Savings", THIS_YEAR, TODAY, "Not available")).toBe(
      "Savings this year, Not available. View transactions.",
    );
    expect(cardLinkName("Expenses", LAST_YEAR, TODAY, "SGD 1.00")).toBe("Expenses in 2025, SGD 1.00. View transactions.");
    expect(cardLinkName("Income", ALL, TODAY, "SGD 1.00")).toBe("Income all time, SGD 1.00. View transactions.");
    expect(emptyText(THIS_MONTH, TODAY)).toBe("No income or expenses recorded this month yet.");
    expect(emptyText(NOVEMBER, TODAY)).toBe("No income or expenses recorded in November 2026.");
    expect(emptyText(THIS_YEAR, TODAY)).toBe("No income or expenses recorded this year yet.");
    expect(emptyText(LAST_YEAR, TODAY)).toBe("No income or expenses recorded in 2025.");
    expect(emptyText(ALL, TODAY)).toBe("No income or expenses recorded yet.");
  });

  test("the note: the empty sentence, the rates used, or nothing", () => {
    expect(summaryNote(summary({ empty: true, totals: null }), NOVEMBER, TODAY)).toBe(
      "No income or expenses recorded in November 2026.",
    );
    expect(summaryNote(summary(), THIS_MONTH, TODAY)).toBe("In SGD at each entry's ECB rate, 2 Dec 2026 to 15 Dec 2026");
    const sameCurrency = summary();
    sameCurrency.totals = { ...sameCurrency.totals!, rateDates: null };
    expect(summaryNote(sameCurrency, THIS_MONTH, TODAY)).toBeNull();
  });
});

describe("DashboardSummaryView", () => {
  test("the four cards as a definition list, with figures, links and the rate line", () => {
    const html = render({ period: THIS_MONTH, range: RANGE, summary: summary() });
    expect(html).toContain("<dl");
    expect(html).toMatch(/<dt[^>]*>Income<span/);
    expect(html).toMatch(/<dt[^>]*>Expenses<span/);
    expect(html).toMatch(/<dt[^>]*>Savings<span/);
    expect(html).toMatch(/<dt[^>]*>Investments<span/);
    expect(html).toContain(`>SGD${NBSP}4,210.00</a>`);
    expect(html).toContain(`>SGD${NBSP}3,118.45</a>`);
    expect(html).toContain(`>SGD${NBSP}1,091.55</a>`);
    expect(html).toContain('href="/transactions?from=2026-12-01&to=2026-12-16&type=income"');
    expect(html).toContain('href="/transactions?from=2026-12-01&to=2026-12-16&type=expense"');
    expect(html).toContain('href="/transactions?from=2026-12-01&to=2026-12-16"');
    expect(html).toContain(`aria-label="Income this month, SGD${NBSP}4,210.00. View transactions."`);
    expect(html).toContain("In SGD at each entry's ECB rate, 2 Dec 2026 to 15 Dec 2026");
    expect(html).toContain("Summary for December 2026");
  });

  test("the Investments card reads No investments yet and isn't a link", () => {
    const html = render({ period: THIS_MONTH, range: RANGE, summary: summary() });
    expect(html).toContain(">No investments yet</dd>");
    expect(html.match(/<a /g)?.length).toBe(3 + 3); // three tabs and three cards
  });

  test("the Month tab is current, with month and year dropdowns for the months that can be picked", () => {
    const html = render({ period: THIS_MONTH, range: RANGE, summary: summary() });
    expect(html).toContain('aria-label="Period"');
    expect(html).toMatch(/<a aria-current="true" class="[^"]*" href="\/dashboard">Month<\/a>/);
    expect(html).toMatch(/<a class="[^"]*" href="\/dashboard\?year=2026">Year<\/a>/);
    expect(html).toMatch(/<a class="[^"]*" href="\/dashboard\?period=all">All time<\/a>/);
    expect(html.match(/aria-current/g)?.length).toBe(1);
    expect(html).toContain('<label for="dashboard-month" class="sr-only">Month</label>');
    expect(html).toContain('<label for="dashboard-month-year" class="sr-only">Year</label>');
    expect(html).toMatch(/<select[^>]*name="m"/);
    expect(html).toMatch(/<select[^>]*name="y"/);
    expect(html).toMatch(/<option[^>]*value="12" selected="">December<\/option>/);
    expect(html).toMatch(/<option[^>]*value="2026" selected="">2026<\/option>/);
    expect(html).toContain(">January</option>");
    expect(html).toContain(">2025</option>");
    expect(html).not.toContain(">2027</option>");
    // Twelve months of 2026 and two years.
    expect(html.match(/<option/g)?.length).toBe(14);
    expect(html).toContain('action="/dashboard"');
    expect(html).toContain(">1\u2009–\u200916 Dec 2026</p>");
    // The tabs come first, then the dropdowns, then the dates beside them.
    expect(html.indexOf('aria-label="Period"')).toBeLessThan(html.indexOf("<select"));
    expect(html.lastIndexOf("</select>")).toBeLessThan(html.indexOf(">1\u2009–\u200916 Dec 2026</p>"));
  });

  test("the earliest entry's year offers only its months from the earliest one", () => {
    const html = render({ period: { kind: "month", month: "2025-12" }, range: { from: "2025-12-01", to: "2025-12-31" }, summary: summary() });
    expect(html).toMatch(/<option[^>]*value="12" selected="">December<\/option>/);
    expect(html).toMatch(/<option[^>]*value="2025" selected="">2025<\/option>/);
    expect(html).toContain(">November</option>");
    expect(html).not.toContain(">October</option>");
  });

  test("a past month: its whole range, its wording, and the month selected", () => {
    const html = render({ period: NOVEMBER, range: { from: "2026-11-01", to: "2026-11-30" }, summary: summary() });
    expect(html).toMatch(/<option[^>]*value="11" selected="">November<\/option>/);
    expect(html).toContain("Summary for November 2026");
    expect(html).toContain("Income in November 2026,");
    expect(html).toContain('href="/transactions?from=2026-11-01&to=2026-11-30&type=income"');
    expect(html).toContain(">1\u2009–\u200930 Nov 2026</p>");
  });

  test("the Year tab, with the year dropdown", () => {
    const html = render({ period: LAST_YEAR, range: { from: "2025-01-01", to: "2025-12-31" }, summary: summary() });
    expect(html).toMatch(/<a aria-current="true" class="[^"]*" href="\/dashboard\?year=2026">Year<\/a>/);
    expect(html).toMatch(/<select[^>]*name="year"/);
    expect(html).toMatch(/<option[^>]*value="2025" selected="">2025<\/option>/);
    expect(html).toContain(">2026</option>");
    expect(html.match(/<option/g)?.length).toBe(2);
    expect(html).toContain("Income in 2025,");
    expect(html).toContain('href="/transactions?from=2025-01-01&to=2025-12-31&type=income"');
  });

  test("All time: no dropdown; with nothing recorded, no range and links to the whole history", () => {
    const withEntries = render({ period: ALL, range: { from: EARLIEST, to: TODAY }, summary: summary() });
    expect(withEntries).toMatch(/<a aria-current="true" class="[^"]*" href="\/dashboard\?period=all">All time<\/a>/);
    expect(withEntries).not.toContain("<select");
    expect(withEntries).toContain(">20 Nov 2025\u2009–\u200916 Dec 2026</p>");
    expect(withEntries).toContain("Summary for All time");
    expect(withEntries).toContain("Income all time,");

    const zero = { kind: "amount" as const, amount: "0.00" };
    const empty = render({
      period: ALL,
      range: null,
      earliest: null,
      summary: summary({ income: zero, expenses: zero, savings: zero, totals: null, empty: true }),
    });
    expect(empty).not.toMatch(/tabular-nums">[^<]*\d{4}<\/p>/);
    expect(empty).toContain('href="/transactions?type=income"');
    expect(empty).toContain('href="/transactions"');
    expect(empty).toContain("No income or expenses recorded yet.");
  });

  test("negative savings carry a minus sign and no state colour", () => {
    const html = render({
      period: THIS_MONTH,
      range: RANGE,
      summary: summary({ savings: { kind: "amount", amount: "-120.50" } }),
    });
    expect(html).toContain(`>-SGD${NBSP}120.50</a>`);
    expect(html).not.toMatch(/text-(error|warning|success)/);
  });

  test("empty: zeros and the empty sentence, no rate line", () => {
    const zero = { kind: "amount" as const, amount: "0.00" };
    const html = render({
      period: THIS_MONTH,
      range: { from: "2026-12-01", to: "2026-12-01" },
      summary: summary({ income: zero, expenses: zero, savings: zero, totals: null, empty: true }),
    });
    expect(html.match(new RegExp(`>SGD${NBSP}0.00</a>`, "g"))?.length).toBe(3);
    expect(html).toContain("No income or expenses recorded this month yet.");
    expect(html).not.toContain("ECB");
    expect(html).toContain(">1 Dec 2026</p>");
  });

  test("Not available, with what was left out; the card still links", () => {
    const html = render({
      period: NOVEMBER,
      range: { from: "2026-11-01", to: "2026-11-30" },
      summary: summary({
        income: { kind: "unavailable" },
        savings: { kind: "unavailable" },
        totals: {
          currency: "SGD",
          income: null,
          expenses: "3118.45",
          rateDates: null,
          leftOut: 2,
          leftOutIncome: 2,
          leftOutExpenses: 0,
        },
      }),
    });
    expect(html.match(/>Not available<\/a>/g)?.length).toBe(2);
    expect(html).toContain('aria-label="Income in November 2026, Not available. View transactions."');
    expect(html).toContain("Leaves out 2 entries with no exchange rate.");
  });
});
