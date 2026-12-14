// The dates a recurring rule falls on (unit 4.1a). Pure calendar-date arithmetic on YYYY-MM-DD strings, in
// UTC, so no time zone ever shifts a day; no secrets and nothing server-only, so the form's preview, the
// rule's page, the data layer and unit 4.2's daily job all share it and always agree.
//
// Every date comes from the anchor (the start date), never from the previous date, so a month-end rule
// never drifts: the k-th date of "every month from 31 Jan" is the 31st of the k-th month after, or that
// month's last day when it is shorter (31 Jan → 28 or 29 Feb → 31 Mar → 30 Apr, Question B). A yearly
// rule on 29 Feb falls on 28 Feb in a common year. See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, The dates a rule falls on.

export const RECURRING_UNITS = ["day", "week", "month", "year"] as const;
export type RecurringUnit = (typeof RECURRING_UNITS)[number];

// Custom repeats: every 1 to 99 days, weeks or months (Question A). Years only through the yearly preset.
export const INTERVAL_COUNT_MIN = 1;
export const INTERVAL_COUNT_MAX = 99;

export interface Schedule {
  unit: RecurringUnit;
  count: number;
  // The first date and the anchor.
  startsOn: string;
  // The last date allowed (inclusive), or null for none.
  endsOn: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toTime(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`);
}

function fromParts(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

function parts(date: string): { year: number; monthIndex: number; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  return { year, monthIndex: month - 1, day };
}

// How many days a month has (day 0 of the next month is this month's last day).
function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function addDays(date: string, days: number): string {
  return new Date(toTime(date) + days * DAY_MS).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS);
}

// Days for "day" and "week" rules; months for "month" and "year" rules.
function step(schedule: Pick<Schedule, "unit" | "count">): number {
  switch (schedule.unit) {
    case "day":
      return schedule.count;
    case "week":
      return schedule.count * 7;
    case "month":
      return schedule.count;
    case "year":
      return schedule.count * 12;
  }
}

function isDayBased(unit: RecurringUnit): boolean {
  return unit === "day" || unit === "week";
}

// The k-th date of the schedule (0 is the start), ignoring any end.
export function occurrence(schedule: Pick<Schedule, "unit" | "count" | "startsOn">, k: number): string {
  if (isDayBased(schedule.unit)) {
    return addDays(schedule.startsOn, k * step(schedule));
  }
  const anchor = parts(schedule.startsOn);
  const months = anchor.monthIndex + k * step(schedule);
  const year = anchor.year + Math.floor(months / 12);
  const monthIndex = months % 12;
  return fromParts(year, monthIndex, Math.min(anchor.day, daysInMonth(year, monthIndex)));
}

// The index of the first date on or after `date`, ignoring any end (0 when `date` is on or before the
// start).
export function indexOnOrAfter(schedule: Pick<Schedule, "unit" | "count" | "startsOn">, date: string): number {
  if (date <= schedule.startsOn) {
    return 0;
  }
  if (isDayBased(schedule.unit)) {
    return Math.ceil(daysBetween(schedule.startsOn, date) / step(schedule));
  }
  // A month-based date is never later in its month than the anchor's day, so the estimate from whole
  // months is never too high; at most one step forward fixes it.
  const from = parts(schedule.startsOn);
  const to = parts(date);
  const months = (to.year - from.year) * 12 + (to.monthIndex - from.monthIndex);
  let k = Math.max(0, Math.floor(months / step(schedule)));
  while (occurrence(schedule, k) < date) {
    k += 1;
  }
  return k;
}

// The first date on or after `date`, or null when it would be past the end date.
export function nextOnOrAfter(schedule: Schedule, date: string): string | null {
  const next = occurrence(schedule, indexOnOrAfter(schedule, date));
  return schedule.endsOn !== null && next > schedule.endsOn ? null : next;
}

// Up to `count` dates from `from` on, stopping at the end date.
export function upcoming(schedule: Schedule, from: string, count: number): string[] {
  const dates: string[] = [];
  for (let k = indexOnOrAfter(schedule, from); dates.length < count; k += 1) {
    const date = occurrence(schedule, k);
    if (schedule.endsOn !== null && date > schedule.endsOn) {
      break;
    }
    dates.push(date);
  }
  return dates;
}

// What decides a rule's next date (Question C): its schedule, an optional limit on how many entries it
// adds, and what it has added so far (unit 4.1b's Repeat option and unit 4.2's job keep these).
export interface RuleProgress {
  occurrenceLimit: number | null;
  postedCount: number;
  lastPostedOn: string | null;
}

// The rule's next date: the first schedule date on or after `today` and after the last one added, or null
// once the rule has ended (past its end date, or it has added as many entries as its limit). Dates before
// today are never offered (a past start or a pause skips them, Questions C and E).
export function nextDueDate(schedule: Schedule, progress: RuleProgress, today: string): string | null {
  if (progress.occurrenceLimit !== null && progress.postedCount >= progress.occurrenceLimit) {
    return null;
  }
  const afterLast = progress.lastPostedOn === null ? today : addDays(progress.lastPostedOn, 1);
  return nextOnOrAfter(schedule, afterLast > today ? afterLast : today);
}

// Unit 4.2: the rule's next date once the entry for `progress.lastPostedOn` has been added (with
// `postedCount` already counting it): the first schedule date after that one, or null once the rule has
// ended. Unlike a resume, it never jumps to today, so the daily job catches up dates a skipped run missed
// (4.2 Question A), oldest first.
export function followingDueDate(schedule: Schedule, progress: RuleProgress & { lastPostedOn: string }): string | null {
  return nextDueDate(schedule, progress, progress.lastPostedOn);
}

// With a limit, the last date the rule would add if it is never paused, counting from its next date; null
// with no limit or no next date.
export function lastDateIfNeverPaused(schedule: Schedule, progress: RuleProgress, nextDue: string | null): string | null {
  if (progress.occurrenceLimit === null || nextDue === null) {
    return null;
  }
  const remaining = progress.occurrenceLimit - progress.postedCount;
  return occurrence(schedule, indexOnOrAfter(schedule, nextDue) + remaining - 1);
}

// --- Wording ---

const weekdayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const dayMonthFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function weekday(date: string): string {
  return weekdayFormat.format(new Date(toTime(date)));
}

function dayMonth(date: string): string {
  return dayMonthFormat.format(new Date(toTime(date)));
}

function every(count: number, unit: string): string {
  return count === 1 ? `Every ${unit}` : `Every ${count} ${unit}s`;
}

// "Every month on day 31 (the last day in shorter months)", "Every 2 weeks on Friday", "Every 3 days",
// "Every year on 29 Feb (28 Feb in other years)".
export function describeSchedule(schedule: Pick<Schedule, "unit" | "count" | "startsOn">): string {
  const { unit, count, startsOn } = schedule;
  switch (unit) {
    case "day":
      return every(count, "day");
    case "week":
      return `${every(count, "week")} on ${weekday(startsOn)}`;
    case "month": {
      const day = parts(startsOn).day;
      return `${every(count, "month")} on day ${day}${day > 28 ? " (the last day in shorter months)" : ""}`;
    }
    case "year": {
      const leapDay = startsOn.slice(5) === "02-29";
      return `${every(count, "year")} on ${dayMonth(startsOn)}${leapDay ? " (28 Feb in other years)" : ""}`;
    }
  }
}

// The short form for a list row's muted line and the rule's own line: as above, without the hint.
export function describeScheduleShort(schedule: Pick<Schedule, "unit" | "count" | "startsOn">): string {
  return describeSchedule(schedule).replace(/ \(.*\)$/, "");
}

// --- A rule's state ---

export type RuleStatus = "active" | "paused" | "ended";

// Paused wins over ended (a paused rule whose end was then moved earlier reads as paused until resumed).
export function ruleStatus(rule: { paused: boolean; nextDueOn: string | null }): RuleStatus {
  if (rule.paused) {
    return "paused";
  }
  return rule.nextDueOn === null ? "ended" : "active";
}
