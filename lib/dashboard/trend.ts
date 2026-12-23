import { chartValue } from "@/lib/dashboard/breakdown";
import { lastDayOfMonth, type DashboardPeriod } from "@/lib/dashboard/period";
import { convertGroups, type GroupSum, type HistorySum } from "@/lib/fx/conversion";
import type { RateLookup } from "@/lib/fx/rates";
import { compareAmounts, niceTicks, shareOf, subtractAmounts, sumConverted } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";

// The dashboard's trend (unit 5.3): Income and Expenses per month (or per year), ending at the chosen period.
// Pure: the sums come in from lib/db/history.ts's sumHistory (the cards' own query) and the conversion is
// lib/fx/conversion.ts's convertGroups, each entry at its own date's rate and one rounding per bucket, so a
// month's figures here are that month's cards to the cent. The lookup is passed in, so the tests use a fake.
// Every amount stays a string; a point's height is its exact share of the axis's top tick, made a `number`
// only by chartValue (code-standards.md → the drawing exception).
// See context/feature-specs/phase-5/5.3-spending-and-income-trends.md.

// A window longer than this many months is shown by year (All time only).
export const MAX_MONTHS = 24;
// A Month period shows this many months, ending with it.
export const MONTH_SPAN = 12;
// Fewer buckets than this: a table, no chart (ui-context.md → Charts).
export const MIN_CHART_POINTS = 4;

export type TrendUnit = "month" | "year";

export interface TrendBucket {
  // "2026-11" or "2026".
  key: string;
  from: string;
  to: string;
  // The bucket holding today, which ends today: "to date".
  current: boolean;
}

export interface TrendWindow {
  unit: TrendUnit;
  // Oldest first.
  buckets: TrendBucket[];
  from: string;
  to: string;
  // The chosen month (a Month period), or null.
  highlight: string | null;
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

// Months counted from year 0, so month arithmetic is integer arithmetic.
function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
}

function monthAt(index: number): string {
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1, 2)}`;
}

function monthBucket(month: string, today: string): TrendBucket {
  const end = lastDayOfMonth(month);
  const current = today.slice(0, 7) === month;
  return { key: month, from: `${month}-01`, to: current ? today : end, current };
}

function yearBucket(year: number, today: string): TrendBucket {
  const key = pad(year, 4);
  const current = today.slice(0, 4) === key;
  return { key, from: `${key}-01-01`, to: current ? today : `${key}-12-31`, current };
}

// The buckets for a period (Question A): a Month → the 12 months ending with it; a Year → its months (to this
// month for this year); All time → every month from the first entry's, by year past 24 months. Never before
// the first entry's month. Null with no entry dated up to today (the empty state).
export function trendWindow(period: DashboardPeriod, today: string, earliest: string | null): TrendWindow | null {
  if (earliest === null || earliest > today) {
    return null;
  }
  const first = monthIndex(earliest.slice(0, 7));
  const thisMonth = monthIndex(today.slice(0, 7));
  let start: number;
  let end: number;
  switch (period.kind) {
    case "month":
      end = monthIndex(period.month);
      start = Math.max(end - (MONTH_SPAN - 1), first);
      break;
    case "year": {
      const january = period.year * 12;
      start = Math.max(january, first);
      end = Math.min(january + 11, thisMonth);
      break;
    }
    case "all":
      start = first;
      end = thisMonth;
      if (end - start + 1 > MAX_MONTHS) {
        const buckets: TrendBucket[] = [];
        for (let year = Number(earliest.slice(0, 4)); year <= Number(today.slice(0, 4)); year += 1) {
          buckets.push(yearBucket(year, today));
        }
        return { unit: "year", buckets, from: buckets[0]!.from, to: buckets[buckets.length - 1]!.to, highlight: null };
      }
      break;
  }
  if (start > end) {
    return null;
  }
  const buckets: TrendBucket[] = [];
  for (let index = start; index <= end; index += 1) {
    buckets.push(monthBucket(monthAt(index), today));
  }
  return {
    unit: "month",
    buckets,
    from: buckets[0]!.from,
    to: buckets[buckets.length - 1]!.to,
    highlight: period.kind === "month" ? period.month : null,
  };
}

function bucketKeyOf(date: string, unit: TrendUnit): string {
  return unit === "month" ? date.slice(0, 7) : date.slice(0, 4);
}

function groupKey(type: HistorySum["type"], bucket: string): string {
  return `${type}:${bucket}`;
}

// The history's sums keyed by type and bucket ("expense:2026-11"), for convertGroups. Sums outside the window
// are dropped (the query's range is the window's, so there are none).
export function bucketSums(sums: readonly HistorySum[], window: TrendWindow): GroupSum[] {
  return sums
    .filter((sum) => sum.occurredOn >= window.from && sum.occurredOn <= window.to)
    .map((sum) => ({
      key: groupKey(sum.type, bucketKeyOf(sum.occurredOn, window.unit)),
      currency: sum.currency,
      occurredOn: sum.occurredOn,
      amount: sum.amount,
      count: sum.count,
    }));
}

export type TrendFigure = { kind: "amount"; amount: string } | { kind: "unavailable" };

export interface TrendPoint {
  key: string;
  current: boolean;
  highlighted: boolean;
  income: TrendFigure;
  expenses: TrendFigure;
  savings: TrendFigure;
  // Drawing only: the figure's exact share of the top tick, 0 to 1; null draws a gap.
  incomeValue: number | null;
  expensesValue: number | null;
}

export interface TrendTick {
  // A canonical amount, for the label.
  amount: string;
  // Drawing only: its share of the top tick.
  value: number;
}

export type Trend =
  | { kind: "empty" }
  | { kind: "unavailable"; window: TrendWindow; leftOut: number }
  | {
      // "chart" from four buckets; "table-only" under that.
      kind: "chart" | "table-only";
      window: TrendWindow;
      currency: CurrencyCode;
      points: TrendPoint[];
      ticks: TrendTick[];
      leftOut: number;
    };

interface ConvertedFigure {
  figure: TrendFigure;
  // The exact value behind an amount, for the drawing; null when unavailable.
  exact: string | null;
}

// A bucket's figure for one type: its converted amount; zero with no entries; unavailable when it had entries
// and every one was left out (no usable rate).
function figureFor(
  key: string,
  converted: ReadonlyMap<string, { exact: string; amount: string }>,
  hadEntries: ReadonlySet<string>,
  zero: string,
): ConvertedFigure {
  const found = converted.get(key);
  if (found !== undefined) {
    return { figure: { kind: "amount", amount: found.amount }, exact: found.exact };
  }
  return hadEntries.has(key) ? { figure: { kind: "unavailable" }, exact: null } : { figure: { kind: "amount", amount: zero }, exact: zero };
}

function drawn(exact: string | null, top: string): number | null {
  return exact === null ? null : chartValue(shareOf(exact, top));
}

export async function buildTrend(
  lookup: RateLookup,
  sums: readonly HistorySum[],
  window: TrendWindow | null,
  currency: CurrencyCode,
  now: Date,
): Promise<Trend> {
  if (window === null) {
    return { kind: "empty" };
  }
  const groups = bucketSums(sums, window);
  const converted = await convertGroups(lookup, groups, currency, now);
  if (groups.length > 0 && converted.total === null) {
    return { kind: "unavailable", window, leftOut: converted.leftOut };
  }
  const byKey = new Map(converted.groups.map((group) => [group.key, group]));
  const hadEntries = new Set(groups.map((group) => group.key));
  const zero = sumConverted([], currency);
  const figures = window.buckets.map((bucket) => ({
    bucket,
    income: figureFor(groupKey("income", bucket.key), byKey, hadEntries, zero),
    expenses: figureFor(groupKey("expense", bucket.key), byKey, hadEntries, zero),
  }));
  // The largest exact value drawn sets the axis.
  let max = "0";
  for (const { income, expenses } of figures) {
    for (const exact of [income.exact, expenses.exact]) {
      if (exact !== null && compareAmounts(exact, max) > 0) {
        max = exact;
      }
    }
  }
  const tickAmounts = niceTicks(max, currency);
  const top = tickAmounts[tickAmounts.length - 1]!;
  const points = figures.map(({ bucket, income, expenses }): TrendPoint => {
    const savings: TrendFigure =
      income.figure.kind === "amount" && expenses.figure.kind === "amount"
        ? { kind: "amount", amount: subtractAmounts(income.figure.amount, expenses.figure.amount, currency) }
        : { kind: "unavailable" };
    return {
      key: bucket.key,
      current: bucket.current,
      highlighted: bucket.key === window.highlight,
      income: income.figure,
      expenses: expenses.figure,
      savings,
      incomeValue: drawn(income.exact, top),
      expensesValue: drawn(expenses.exact, top),
    };
  });
  return {
    kind: points.length >= MIN_CHART_POINTS ? "chart" : "table-only",
    window,
    currency,
    points,
    ticks: tickAmounts.map((amount) => ({ amount, value: chartValue(shareOf(amount, top)) })),
    leftOut: converted.leftOut,
  };
}
