import { leftOutNote } from "@/components/money/conversion-text";
import { monthLabel } from "@/lib/dashboard/period";
import type { Trend, TrendFigure, TrendPoint, TrendUnit, TrendWindow } from "@/lib/dashboard/trend";
import { compareAmounts } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

import { NOT_AVAILABLE } from "./dashboard-text";

// The dashboard trend's wording (unit 5.3), kept apart from the components so it is unit-tested directly. No
// hooks or data access. See context/feature-specs/phase-5/5.3-spending-and-income-trends.md.

export const TRENDS_HEADING = "Trends";
export const NO_ENTRIES = "No income or expenses recorded yet.";
export const SHOW_TABLE = "Show as table";
export const SERIES_LABELS = { income: "Income", expenses: "Expenses", savings: "Savings" } as const;

export function trendTitle(unit: TrendUnit): string {
  return unit === "month" ? "Income and expenses by month" : "Income and expenses by year";
}

// The table's first column.
export function bucketColumn(unit: TrendUnit): string {
  return unit === "month" ? "Month" : "Year";
}

// "The chart appears once there are four months to compare." ("years").
export function tableOnlyText(unit: TrendUnit): string {
  return `The chart appears once there are four ${unit === "month" ? "months" : "years"} to compare.`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function shortMonth(key: string): string {
  return SHORT_MONTHS[Number(key.slice(5, 7)) - 1]!;
}

// "Dec 2026", or "2024" for a year.
export function shortBucketName(key: string, unit: TrendUnit): string {
  return unit === "month" ? `${shortMonth(key)} ${key.slice(0, 4)}` : key;
}

// "November 2026", or "2024" for a year.
export function bucketName(key: string, unit: TrendUnit): string {
  return unit === "month" ? monthLabel(key) : key;
}

// The x-axis: "Jan", with the year on January and on the first bucket ("Jan 2026"); years as "2024".
export function axisLabel(key: string, index: number, unit: TrendUnit): string {
  if (unit === "year") {
    return key;
  }
  return index === 0 || key.endsWith("-01") ? `${shortMonth(key)} ${key.slice(0, 4)}` : shortMonth(key);
}

// The tooltip's heading: "November 2026", "December 2026, to date".
export function tooltipLabel(point: Pick<TrendPoint, "key" | "current">, unit: TrendUnit): string {
  const name = bucketName(point.key, unit);
  return point.current ? `${name}, to date` : name;
}

// The table's row header: "November 2026", "December 2026 (to date)" (short: "Dec 2026 (to date)").
export function rowName(point: Pick<TrendPoint, "key" | "current">, unit: TrendUnit, short = false): string {
  const name = short ? shortBucketName(point.key, unit) : bucketName(point.key, unit);
  return point.current ? `${name} (to date)` : name;
}

// "SGD 4,210.00", "-SGD 120.00", or "Not available".
export function trendFigureText(figure: TrendFigure, currency: CurrencyCode): string {
  return figure.kind === "amount" ? formatMoney(figure.amount, currency) : NOT_AVAILABLE;
}

const monthRangeFormat = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const yearRangeFormat = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "UTC" });

// "Jan – Dec 2026", "Dec 2025 – Nov 2026", "Dec 2026" for one month; "2024 – 2026" by year: Intl's
// formatRange (thin spaces around the dash), as 5.1's range label. Calendar dates, formatted in UTC.
export function trendRangeLabel(window: TrendWindow): string {
  const from = new Date(`${window.buckets[0]!.from}T00:00:00.000Z`);
  const to = new Date(`${window.buckets[window.buckets.length - 1]!.from}T00:00:00.000Z`);
  return (window.unit === "month" ? monthRangeFormat : yearRangeFormat).formatRange(from, to);
}

// The bucket with the largest amount of one figure (the earliest on a tie), or null when none is above zero.
function highest(points: readonly TrendPoint[], pick: (point: TrendPoint) => TrendFigure): TrendPoint | null {
  let best: TrendPoint | null = null;
  let bestAmount = "0";
  for (const point of points) {
    const figure = pick(point);
    if (figure.kind === "amount" && compareAmounts(figure.amount, bestAmount) > 0) {
      best = point;
      bestAmount = figure.amount;
    }
  }
  return best;
}

// The chart's accessible summary: "Income and expenses by month, December 2025 to November 2026. Highest
// expenses: October 2026, SGD 3,410.00. Highest income: December 2025, SGD 5,200.00."
export function trendSummary(trend: Extract<Trend, { kind: "chart" | "table-only" }>): string {
  const { unit, buckets } = trend.window;
  const first = bucketName(buckets[0]!.key, unit);
  const last = bucketName(buckets[buckets.length - 1]!.key, unit);
  const parts = [`${trendTitle(unit)}, ${first === last ? first : `${first} to ${last}`}.`];
  const expenses = highest(trend.points, (point) => point.expenses);
  const income = highest(trend.points, (point) => point.income);
  if (expenses !== null && expenses.expenses.kind === "amount") {
    parts.push(`Highest expenses: ${bucketName(expenses.key, unit)}, ${formatMoney(expenses.expenses.amount, trend.currency)}.`);
  }
  if (income !== null && income.income.kind === "amount") {
    parts.push(`Highest income: ${bucketName(income.key, unit)}, ${formatMoney(income.income.amount, trend.currency)}.`);
  }
  return parts.join(" ");
}

// The muted note under the table: how many entries were left out for having no exchange rate, or null.
export function trendNote(trend: Trend): string | null {
  return trend.kind === "empty" ? null : leftOutNote(trend.leftOut);
}
