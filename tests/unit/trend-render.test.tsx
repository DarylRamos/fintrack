import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { TrendCard } from "@/components/dashboard/trend-card";
import { buildTrend, trendWindow, type Trend } from "@/lib/dashboard/trend";
import type { HistorySum } from "@/lib/fx/conversion";

import { fakeLookup, NOW, TABLE } from "./fx-rate-lookup-fake";

// Unit 5.3: the trend card's markup. Render tests use react-dom/server in Vitest's node environment
// (code-standards.md); the lines themselves are Recharts' and are checked in the browser
// (tests/e2e/dashboard.spec.ts). See context/feature-specs/phase-5/5.3-spending-and-income-trends.md.

const TODAY = "2026-12-10";
const NBSP = "\u00a0";

function sum(type: HistorySum["type"], currency: string, occurredOn: string, amount: string, count = 1): HistorySum {
  return { type, currency, occurredOn, amount, count };
}

async function trendFor(earliest: string, sums: HistorySum[], period = { kind: "month" as const, month: "2026-12" }): Promise<Trend> {
  return buildTrend(fakeLookup(TABLE), sums, trendWindow(period, TODAY, earliest), "SGD", NOW);
}

function render(trend: Trend): string {
  return renderToStaticMarkup(<TrendCard trend={trend} />);
}

const SUMS = [
  sum("income", "SGD", "2026-10-15", "4000.0000"),
  sum("expense", "SGD", "2026-11-03", "1200.0000"),
  sum("expense", "SGD", "2026-12-02", "310.5000"),
];

describe("TrendCard", () => {
  test("the title, the range, the chart with its accessible summary, and the closed table", async () => {
    const html = render(await trendFor("2026-09-01", SUMS));
    expect(html).toContain(">Income and expenses by month</h3>");
    expect(html).toContain('aria-labelledby="dashboard-trend-title"');
    // en-GB abbreviates September as "Sept", as 5.1's range label does.
    expect(html).toContain(">Sept\u2009–\u2009Dec 2026</p>");
    expect(html).toContain(
      `aria-label="Income and expenses by month, September 2026 to December 2026. Highest expenses: November 2026, SGD${NBSP}1,200.00. Highest income: October 2026, SGD${NBSP}4,000.00."`,
    );
    expect(html).toContain("<figure");
    expect(html).toMatch(/<details class="[^"]*"><summary[^>]*>.*Show as table<\/summary>/);
    expect(html).not.toContain("<details open");
  });

  test("the table: columns, newest first, 'to date', row headers, amounts, and no links", async () => {
    const html = render(await trendFor("2026-09-01", SUMS));
    const table = html.slice(html.indexOf("<table"));
    expect(table).toContain('<caption class="sr-only">Income and expenses by month</caption>');
    expect(table).toMatch(/>Month<\/th><th scope="col"[^>]*>Income<\/th><th scope="col"[^>]*>Expenses<\/th><th scope="col"[^>]*>Savings<\/th>/);
    const rows = [...table.matchAll(/<th scope="row"[^>]*>(.*?)<\/th>/g)].map((match) => match[1]);
    expect(rows).toEqual([
      '<span class="@md:hidden">Dec 2026 (to date)</span><span class="hidden @md:inline">December 2026 (to date)</span>',
      '<span class="@md:hidden">Nov 2026</span><span class="hidden @md:inline">November 2026</span>',
      '<span class="@md:hidden">Oct 2026</span><span class="hidden @md:inline">October 2026</span>',
      '<span class="@md:hidden">Sep 2026</span><span class="hidden @md:inline">September 2026</span>',
    ]);
    expect(table).toContain(`>SGD${NBSP}1,200.00</td>`);
    expect(table).toContain(`>-SGD${NBSP}310.50</td>`);
    expect(html).not.toContain("<a ");
  });

  test("fewer than four months: the table shown, no chart", async () => {
    const html = render(await trendFor("2026-11-01", SUMS.slice(1)));
    expect(html).not.toContain("<figure");
    expect(html).not.toContain("<details");
    expect(html).toContain(">The chart appears once there are four months to compare.</p>");
    expect(html).toContain("<table");
  });

  test("by year: the title and the Year column", async () => {
    const html = render(await trendFor("2021-03-01", SUMS, { kind: "all" } as never));
    expect(html).toContain(">Income and expenses by year</h3>");
    expect(html).toContain(">Year</th>");
  });

  test("no entries; every entry without a rate; the left-out note", async () => {
    expect(render({ kind: "empty" })).toContain('<p class="text-sm text-ink-muted">No income or expenses recorded yet.</p>');
    const unavailable = render(await trendFor("2026-09-01", [sum("expense", "PHP", "2026-12-08", "5.0000", 2)]));
    expect(unavailable).toContain(">Not available</p>");
    expect(unavailable).toContain(">Leaves out 2 entries with no exchange rate.</p>");
    expect(unavailable).not.toContain("<table");
  });
});
