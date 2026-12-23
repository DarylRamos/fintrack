import { describe, expect, test } from "vitest";

import {
  axisLabel,
  rowName,
  tableOnlyText,
  tooltipLabel,
  trendNote,
  trendRangeLabel,
  trendSummary,
  trendTitle,
} from "@/components/dashboard/trend-text";
import { buildSummary } from "@/lib/dashboard/summary";
import { bucketSums, buildTrend, trendWindow, type Trend, type TrendWindow } from "@/lib/dashboard/trend";
import type { HistorySum } from "@/lib/fx/conversion";

import { fakeLookup, NOW, TABLE } from "./fx-rate-lookup-fake";

// Unit 5.3: the dashboard's trend. "Today" is 10 Dec 2026 (the fake's NOW). See
// context/feature-specs/phase-5/5.3-spending-and-income-trends.md.

const TODAY = "2026-12-10";
const NBSP = "\u00a0";
const lookup = () => fakeLookup(TABLE);

function sum(type: HistorySum["type"], currency: string, occurredOn: string, amount: string, count = 1): HistorySum {
  return { type, currency, occurredOn, amount, count };
}

function keys(window: TrendWindow | null): string[] {
  return window === null ? [] : window.buckets.map((bucket) => bucket.key);
}

type Shown = Extract<Trend, { kind: "chart" | "table-only" }>;

function shown(trend: Trend): Shown {
  if (trend.kind !== "chart" && trend.kind !== "table-only") {
    throw new Error(`Expected a chart or a table, got ${trend.kind}.`);
  }
  return trend;
}

describe("trendWindow", () => {
  test("a month: the 12 months ending with it, across a year boundary; the chosen month highlighted", () => {
    const window = trendWindow({ kind: "month", month: "2026-11" }, TODAY, "2020-03-15")!;
    expect(keys(window)).toEqual([
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(window).toMatchObject({ unit: "month", from: "2025-12-01", to: "2026-11-30", highlight: "2026-11" });
    expect(window.buckets.every((bucket) => !bucket.current)).toBe(true);
  });

  test("a month: cut at the first entry's month", () => {
    expect(keys(trendWindow({ kind: "month", month: "2026-11" }, TODAY, "2026-08-20"))).toEqual([
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
  });

  test("this month: the current bucket ends today and is marked", () => {
    const window = trendWindow({ kind: "month", month: "2026-12" }, TODAY, "2026-01-05")!;
    expect(window.to).toBe(TODAY);
    expect(window.buckets.at(-1)).toEqual({ key: "2026-12", from: "2026-12-01", to: TODAY, current: true });
    expect(window.buckets.at(0)!.key).toBe("2026-01");
  });

  test("a past year: January to December; this year: January to this month; both cut at the first entry", () => {
    expect(keys(trendWindow({ kind: "year", year: 2025 }, TODAY, "2024-06-01"))).toHaveLength(12);
    expect(trendWindow({ kind: "year", year: 2025 }, TODAY, "2024-06-01")).toMatchObject({
      from: "2025-01-01",
      to: "2025-12-31",
      highlight: null,
    });
    expect(keys(trendWindow({ kind: "year", year: 2025 }, TODAY, "2025-10-09"))).toEqual(["2025-10", "2025-11", "2025-12"]);
    const thisYear = trendWindow({ kind: "year", year: 2026 }, TODAY, "2024-06-01")!;
    expect(keys(thisYear)).toHaveLength(12);
    expect(thisYear.to).toBe(TODAY);
  });

  test("All time: every month up to 24; by year past that", () => {
    const months = trendWindow({ kind: "all" }, TODAY, "2025-01-31")!;
    expect(months.unit).toBe("month");
    expect(months.buckets).toHaveLength(24);
    expect(months.highlight).toBeNull();
    const years = trendWindow({ kind: "all" }, TODAY, "2024-12-31")!;
    expect(years.unit).toBe("year");
    expect(years.buckets).toEqual([
      { key: "2024", from: "2024-01-01", to: "2024-12-31", current: false },
      { key: "2025", from: "2025-01-01", to: "2025-12-31", current: false },
      { key: "2026", from: "2026-01-01", to: TODAY, current: true },
    ]);
  });

  test("no entries, or entries only in the future: no window", () => {
    expect(trendWindow({ kind: "month", month: "2026-12" }, TODAY, null)).toBeNull();
    expect(trendWindow({ kind: "all" }, TODAY, "2026-12-11")).toBeNull();
  });
});

describe("bucketSums", () => {
  test("each sum goes to its bucket by date, keyed by type; a month's first and last day included", () => {
    const window = trendWindow({ kind: "month", month: "2026-11" }, TODAY, "2026-09-01")!;
    const groups = bucketSums(
      [
        sum("income", "SGD", "2026-10-01", "1.0000"),
        sum("expense", "SGD", "2026-10-31", "2.0000"),
        sum("expense", "SGD", "2026-11-01", "3.0000"),
        // Outside the window (the query never returns these).
        sum("expense", "SGD", "2026-12-01", "4.0000"),
      ],
      window,
    );
    expect(groups.map((group) => group.key)).toEqual(["income:2026-10", "expense:2026-10", "expense:2026-11"]);
  });

  test("by year", () => {
    const window = trendWindow({ kind: "all" }, TODAY, "2023-05-01")!;
    expect(bucketSums([sum("income", "SGD", "2024-07-04", "1.0000")], window)[0]!.key).toBe("income:2024");
  });
});

// September to December 2026, December highlighted and current.
const window = trendWindow({ kind: "month", month: "2026-12" }, TODAY, "2026-09-01")!;

describe("buildTrend", () => {

  test("no window: empty, and no lookup", async () => {
    const fake = lookup();
    expect(await buildTrend(fake, [], null, "SGD", NOW)).toEqual({ kind: "empty" });
    expect(fake.calls).toEqual([]);
  });

  test("months with nothing are zero; savings is income minus expenses as shown", async () => {
    const trend = shown(
      await buildTrend(
        lookup(),
        [sum("income", "SGD", "2026-10-15", "4000.0000"), sum("expense", "SGD", "2026-12-02", "1250.5000")],
        window,
        "SGD",
        NOW,
      ),
    );
    expect(trend.kind).toBe("chart");
    expect(trend.points.map((point) => [point.key, point.income, point.expenses, point.savings])).toEqual([
      ["2026-09", { kind: "amount", amount: "0.00" }, { kind: "amount", amount: "0.00" }, { kind: "amount", amount: "0.00" }],
      [
        "2026-10",
        { kind: "amount", amount: "4000.00" },
        { kind: "amount", amount: "0.00" },
        { kind: "amount", amount: "4000.00" },
      ],
      ["2026-11", { kind: "amount", amount: "0.00" }, { kind: "amount", amount: "0.00" }, { kind: "amount", amount: "0.00" }],
      [
        "2026-12",
        { kind: "amount", amount: "0.00" },
        { kind: "amount", amount: "1250.50" },
        { kind: "amount", amount: "-1250.50" },
      ],
    ]);
    expect(trend.points.map((point) => point.current)).toEqual([false, false, false, true]);
    expect(trend.points.map((point) => point.highlighted)).toEqual([false, false, false, true]);
    expect(trend.leftOut).toBe(0);
  });

  test("a month's figures equal that month's cards: each entry at its own date's rate, one rounding per bucket", async () => {
    const december = [
      sum("income", "SGD", "2026-12-01", "2500.0000"),
      sum("expense", "USD", "2026-12-04", "30.0000", 2),
      sum("expense", "USD", "2026-12-09", "10.8000"),
      sum("expense", "SGD", "2026-12-02", "5.0000"),
    ];
    const trend = shown(
      await buildTrend(lookup(), [...december, sum("expense", "SGD", "2026-11-03", "9.0000")], window, "SGD", NOW),
    );
    const cards = await buildSummary(lookup(), december, "SGD", NOW);
    const last = trend.points.at(-1)!;
    expect(last.income).toEqual(cards.income);
    expect(last.expenses).toEqual(cards.expenses);
    expect(last.savings).toEqual(cards.savings);
    expect(last.expenses).toEqual({ kind: "amount", amount: "59.30" });
  });

  test("a type whose every entry has no rate is unavailable (a gap), and counted; savings with it", async () => {
    const trend = shown(
      await buildTrend(
        lookup(),
        [
          sum("income", "SGD", "2026-11-02", "100.0000"),
          // PHP has no rate within 14 days of 10 Dec.
          sum("expense", "PHP", "2026-12-08", "500.0000", 3),
        ],
        window,
        "SGD",
        NOW,
      ),
    );
    const last = trend.points.at(-1)!;
    expect(last.expenses).toEqual({ kind: "unavailable" });
    expect(last.expensesValue).toBeNull();
    expect(last.savings).toEqual({ kind: "unavailable" });
    expect(last.income).toEqual({ kind: "amount", amount: "0.00" });
    expect(last.incomeValue).toBe(0);
    expect(trend.leftOut).toBe(3);
  });

  test("every entry without a rate: unavailable", async () => {
    const trend = await buildTrend(lookup(), [sum("expense", "PHP", "2026-12-08", "500.0000", 2)], window, "SGD", NOW);
    expect(trend).toMatchObject({ kind: "unavailable", leftOut: 2 });
  });

  test("ticks and drawing values: shares of the top tick, 0 to 1, only numbers made from amounts", async () => {
    const trend = shown(
      await buildTrend(
        lookup(),
        [sum("income", "SGD", "2026-10-15", "4210.5500"), sum("expense", "SGD", "2026-12-02", "1500.0000")],
        window,
        "SGD",
        NOW,
      ),
    );
    expect(trend.ticks).toEqual([
      { amount: "0.00", value: 0 },
      { amount: "2000.00", value: 0.333333 },
      { amount: "4000.00", value: 0.666667 },
      { amount: "6000.00", value: 1 },
    ]);
    expect(trend.points.map((point) => point.incomeValue)).toEqual([0, 0.701758, 0, 0]);
    expect(trend.points.map((point) => point.expensesValue)).toEqual([0, 0, 0, 0.25]);
    for (const point of trend.points) {
      for (const value of [point.incomeValue, point.expensesValue]) {
        expect(value === null || (value >= 0 && value <= 1)).toBe(true);
      }
    }
  });

  test("all zero in the window: still an axis", async () => {
    const trend = shown(await buildTrend(lookup(), [], window, "SGD", NOW));
    expect(trend.ticks.map((tick) => tick.amount)).toEqual(["0.00", "0.01"]);
    expect(trend.points.every((point) => point.incomeValue === 0 && point.expensesValue === 0)).toBe(true);
  });

  test("fewer than four buckets: table only", async () => {
    const short = trendWindow({ kind: "month", month: "2026-12" }, TODAY, "2026-11-20");
    expect((await buildTrend(lookup(), [], short, "SGD", NOW)).kind).toBe("table-only");
  });
});

describe("trend wording", () => {
  test("titles, the table-only line", () => {
    expect(trendTitle("month")).toBe("Income and expenses by month");
    expect(trendTitle("year")).toBe("Income and expenses by year");
    expect(tableOnlyText("month")).toBe("The chart appears once there are four months to compare.");
    expect(tableOnlyText("year")).toBe("The chart appears once there are four years to compare.");
  });

  test("axis labels: the year on January and on the first; years plain", () => {
    expect(axisLabel("2025-12", 0, "month")).toBe("Dec 2025");
    expect(axisLabel("2026-01", 1, "month")).toBe("Jan 2026");
    expect(axisLabel("2026-02", 2, "month")).toBe("Feb");
    expect(axisLabel("2024", 0, "year")).toBe("2024");
  });

  test("the bucket's names: tooltip and table, with 'to date' on the current one", () => {
    expect(tooltipLabel({ key: "2026-11", current: false }, "month")).toBe("November 2026");
    expect(tooltipLabel({ key: "2026-12", current: true }, "month")).toBe("December 2026, to date");
    expect(rowName({ key: "2026-12", current: true }, "month")).toBe("December 2026 (to date)");
    expect(rowName({ key: "2026-12", current: true }, "month", true)).toBe("Dec 2026 (to date)");
    expect(rowName({ key: "2025", current: false }, "year")).toBe("2025");
  });

  test("the range, from Intl's formatRange", () => {
    const thin = "\u2009";
    expect(trendRangeLabel(trendWindow({ kind: "year", year: 2026 }, TODAY, "2020-01-01")!)).toBe(`Jan${thin}–${thin}Dec 2026`);
    expect(trendRangeLabel(trendWindow({ kind: "month", month: "2026-11" }, TODAY, "2020-01-01")!)).toBe(
      `Dec 2025${thin}–${thin}Nov 2026`,
    );
    expect(trendRangeLabel(trendWindow({ kind: "month", month: "2026-12" }, TODAY, "2026-12-01")!)).toBe("Dec 2026");
    expect(trendRangeLabel(trendWindow({ kind: "all" }, TODAY, "2023-01-01")!)).toBe(`2023${thin}–${thin}2026`);
  });

  test("the accessible summary names the highest months", async () => {
    const trend = shown(
      await buildTrend(
        lookup(),
        [
          sum("income", "SGD", "2026-09-15", "5200.0000"),
          sum("expense", "SGD", "2026-10-15", "3410.0000"),
          sum("expense", "SGD", "2026-11-15", "3410.0000"),
        ],
        window,
        "SGD",
        NOW,
      ),
    );
    expect(trendSummary(trend)).toBe(
      `Income and expenses by month, September 2026 to December 2026. Highest expenses: October 2026, SGD${NBSP}3,410.00. Highest income: September 2026, SGD${NBSP}5,200.00.`,
    );
    const empty = shown(await buildTrend(lookup(), [], window, "SGD", NOW));
    expect(trendSummary(empty)).toBe("Income and expenses by month, September 2026 to December 2026.");
  });

  test("the note: only what was left out, never the rates used", async () => {
    const trend = await buildTrend(
      lookup(),
      [sum("expense", "USD", "2026-12-04", "30.0000"), sum("expense", "PHP", "2026-12-08", "1.0000")],
      window,
      "SGD",
      NOW,
    );
    expect(trendNote(trend)).toBe("Leaves out 1 entry with no exchange rate.");
    expect(trendNote({ kind: "empty" })).toBeNull();
  });
});
