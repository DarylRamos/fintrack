// The dashboard's period (unit 5.1, Question A; revision 1, 2026-12-17): a month (the default, this month), a
// year, or All time, read from the address (`?month=2026-11`, `?year=2025`, `?period=all`). The month and year
// lists run from the user's earliest entry to today, never ahead (R-D); a current month or year runs to today,
// a past one is whole, All time runs from the earliest entry to today (R-C). Anything else in the address
// falls back to this month, as the history ignores a bad filter; 5.1's first addresses (`?period=last-month`,
// `?period=this-year`) still work. Calendar dates as YYYY-MM-DD strings and integers only, never the local time
// zone. Pure; shared by the server and tests. See
// context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, The period, revision 1.

export const DASHBOARD_PATH = "/dashboard";

export type DashboardPeriod =
  | { kind: "month"; month: string } // "2026-11"
  | { kind: "year"; year: number }
  | { kind: "all" };

export type PeriodKind = DashboardPeriod["kind"];

export const PERIOD_KINDS: readonly PeriodKind[] = ["month", "year", "all"];

export const PERIOD_KIND_LABELS: Readonly<Record<PeriodKind, string>> = {
  month: "Month",
  year: "Year",
  all: "All time",
};

export interface DateSpan {
  from: string;
  to: string;
}

// One dropdown option: the address value and its label.
export interface PeriodOption {
  value: string;
  label: string;
}

type Params = Readonly<Record<string, string | string[] | undefined>>;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const YEAR_PATTERN = /^\d{4}$/;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

function monthOf(date: string): string {
  return date.slice(0, 7);
}

function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

// The month before "2026-01" is "2025-12".
function previousMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1;
  return index === 0 ? `${pad(year - 1, 4)}-12` : `${pad(year, 4)}-${pad(index, 2)}`;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

// "2026-02" → "2026-02-28". Shared with the trend (unit 5.3).
export function lastDayOfMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  const days = index === 2 ? (isLeapYear(year) ? 29 : 28) : [4, 6, 9, 11].includes(index) ? 30 : 31;
  return `${month}-${pad(days, 2)}`;
}

// The earliest entry counts only when it is not after today: entries only in the future show nothing yet.
function firstDay(today: string, earliest: string | null): string {
  return earliest !== null && earliest < today ? earliest : today;
}

export function currentMonth(today: string): DashboardPeriod {
  return { kind: "month", month: monthOf(today) };
}

// The single value of a parameter; a parameter given more than once counts as bad.
function single(params: Params, name: string): string | null | "repeated" {
  const raw = params[name];
  if (raw === undefined) {
    return null;
  }
  if (Array.isArray(raw)) {
    return raw.length === 1 ? raw[0] : "repeated";
  }
  return raw;
}

function monthAllowed(month: string, today: string, earliest: string | null): boolean {
  return MONTH_PATTERN.test(month) && month >= monthOf(firstDay(today, earliest)) && month <= monthOf(today);
}

function yearAllowed(year: number, today: string, earliest: string | null): boolean {
  return year >= yearOf(firstDay(today, earliest)) && year <= yearOf(today);
}

function fromPeriodParam(value: string, today: string, earliest: string | null): DashboardPeriod | null {
  switch (value) {
    case "all":
      return { kind: "all" };
    case "this-month":
      return currentMonth(today);
    case "last-month": {
      const month = previousMonth(monthOf(today));
      return monthAllowed(month, today, earliest) ? { kind: "month", month } : null;
    }
    case "this-year":
      return { kind: "year", year: yearOf(today) };
    default:
      return null;
  }
}

// The month and year dropdowns' form without JavaScript sends "?m=11&y=2026": that month, moved into range
// as the dropdowns do. Undefined when neither is given; null when the pair is incomplete or malformed.
function fromMonthYearPair(params: Params, today: string, earliest: string | null): DashboardPeriod | null | undefined {
  const m = single(params, "m");
  const y = single(params, "y");
  if (m === null && y === null) {
    return undefined;
  }
  if (m === null || y === null || m === "repeated" || y === "repeated" || !/^(0[1-9]|1[0-2])$/.test(m) || !YEAR_PATTERN.test(y)) {
    return null;
  }
  return yearAllowed(Number(y), today, earliest) ? { kind: "month", month: clampMonth(`${y}-${m}`, today, earliest) } : null;
}

// The period in the address, checked against today and the earliest entry (YYYY-MM-DD, or null with none).
export function parsePeriod(params: Params, today: string, earliest: string | null): DashboardPeriod {
  const month = single(params, "month");
  const year = single(params, "year");
  const period = single(params, "period");
  const pair = fromMonthYearPair(params, today, earliest);
  if (pair !== undefined) {
    return month === null && year === null && period === null && pair !== null ? pair : currentMonth(today);
  }
  const given = [month, year, period].filter((value) => value !== null);
  if (given.length !== 1 || given[0] === "repeated") {
    return currentMonth(today);
  }
  if (month !== null) {
    return monthAllowed(month, today, earliest) ? { kind: "month", month } : currentMonth(today);
  }
  if (year !== null) {
    const value = YEAR_PATTERN.test(year) ? Number(year) : Number.NaN;
    return yearAllowed(value, today, earliest) ? { kind: "year", year: value } : currentMonth(today);
  }
  return fromPeriodParam(period ?? "", today, earliest) ?? currentMonth(today);
}

// The period's From and To (inclusive). Null only for All time with nothing dated up to today.
export function periodRange(period: DashboardPeriod, today: string, earliest: string | null): DateSpan | null {
  switch (period.kind) {
    case "month":
      return {
        from: `${period.month}-01`,
        to: period.month === monthOf(today) ? today : lastDayOfMonth(period.month),
      };
    case "year":
      return {
        from: `${pad(period.year, 4)}-01-01`,
        to: period.year === yearOf(today) ? today : `${pad(period.year, 4)}-12-31`,
      };
    case "all":
      return earliest !== null && earliest <= today ? { from: earliest, to: today } : null;
  }
}

// The dashboard's address for a period: plain /dashboard for this month.
export function dashboardHref(period: DashboardPeriod, today: string): string {
  switch (period.kind) {
    case "month":
      return period.month === monthOf(today) ? DASHBOARD_PATH : `${DASHBOARD_PATH}?month=${period.month}`;
    case "year":
      return `${DASHBOARD_PATH}?year=${pad(period.year, 4)}`;
    case "all":
      return `${DASHBOARD_PATH}?period=all`;
  }
}

// Where each tab goes: Month to this month, Year to this year (the dropdowns pick others).
export function tabHref(kind: PeriodKind, today: string): string {
  switch (kind) {
    case "month":
      return dashboardHref(currentMonth(today), today);
    case "year":
      return dashboardHref({ kind: "year", year: yearOf(today) }, today);
    case "all":
      return dashboardHref({ kind: "all" }, today);
  }
}

// "November 2026".
export function monthLabel(month: string): string {
  return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

// The months that can be picked, the earliest entry's month to this one ("YYYY-MM").
export function monthBounds(today: string, earliest: string | null): DateSpan {
  return { from: monthOf(firstDay(today, earliest)), to: monthOf(today) };
}

// A month moved into the months that can be picked: picking a year keeps the month when it can.
export function clampMonth(month: string, today: string, earliest: string | null): string {
  const { from, to } = monthBounds(today, earliest);
  return month < from ? from : month > to ? to : month;
}

// The month dropdown for one year: the months that can be picked in it, January first. Values are "01" to
// "12"; the year dropdown beside it gives the year.
export function monthOptions(year: number, today: string, earliest: string | null): PeriodOption[] {
  const { from, to } = monthBounds(today, earliest);
  const options: PeriodOption[] = [];
  MONTH_NAMES.forEach((name, index) => {
    const value = pad(index + 1, 2);
    const month = `${pad(year, 4)}-${value}`;
    if (month >= from && month <= to) {
      options.push({ value, label: name });
    }
  });
  return options;
}

// The years from the earliest entry's to this one, newest first.
export function yearOptions(today: string, earliest: string | null): PeriodOption[] {
  const options: PeriodOption[] = [];
  for (let year = yearOf(today); year >= yearOf(firstDay(today, earliest)); year -= 1) {
    options.push({ value: pad(year, 4), label: pad(year, 4) });
  }
  return options;
}

// For sentences: "Income this month", "Income in November 2026", "Income this year", "Income in 2025",
// "Income all time".
export function periodPhrase(period: DashboardPeriod, today: string): string {
  switch (period.kind) {
    case "month":
      return period.month === monthOf(today) ? "this month" : `in ${monthLabel(period.month)}`;
    case "year":
      return period.year === yearOf(today) ? "this year" : `in ${pad(period.year, 4)}`;
    case "all":
      return "all time";
  }
}

// The period's name for the section heading: "December 2026", "2025", "All time".
export function periodName(period: DashboardPeriod): string {
  switch (period.kind) {
    case "month":
      return monthLabel(period.month);
    case "year":
      return pad(period.year, 4);
    case "all":
      return "All time";
  }
}

// Whether the period is still running (it ends today), so an empty one says "yet".
export function isCurrentPeriod(period: DashboardPeriod, today: string): boolean {
  switch (period.kind) {
    case "month":
      return period.month === monthOf(today);
    case "year":
      return period.year === yearOf(today);
    case "all":
      return true;
  }
}

const rangeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

// "1 – 16 Dec 2026", "1 Jan – 16 Dec 2026", or "1 Dec 2026" for one day. Calendar dates, so formatted in UTC
// and never shifted, as lib/dates.ts.
export function periodRangeLabel(range: DateSpan): string {
  if (range.from === range.to) {
    return rangeFormat.format(utcDate(range.from));
  }
  return rangeFormat.formatRange(utcDate(range.from), utcDate(range.to));
}
