import { signedAmount, TYPE_LABELS } from "@/components/transactions/amount-text";
import { formatCalendarDate } from "@/lib/dates";
import type { RuleView } from "@/lib/db/recurring-rules";
import {
  describeScheduleShort,
  lastDateIfNeverPaused,
  nextDueDate,
  type RecurringUnit,
  type RuleProgress,
  type Schedule,
  upcoming,
} from "@/lib/recurring/schedule";

// The Recurring page's wording (unit 4.1a), kept apart from the components so it is unit-tested directly.
// No hooks or data access. See context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it shows.

// What the Repeats select offers (Question A): the four presets and Custom.
export const REPEAT_CHOICES = ["week", "two-weeks", "month", "year", "custom"] as const;
export type RepeatChoice = (typeof REPEAT_CHOICES)[number];

export const REPEAT_LABELS: Record<RepeatChoice, string> = {
  week: "Every week",
  "two-weeks": "Every 2 weeks",
  month: "Every month",
  year: "Every year",
  custom: "Custom",
};

const PRESETS: Record<Exclude<RepeatChoice, "custom">, { unit: RecurringUnit; count: number }> = {
  week: { unit: "week", count: 1 },
  "two-weeks": { unit: "week", count: 2 },
  month: { unit: "month", count: 1 },
  year: { unit: "year", count: 1 },
};

export function presetInterval(choice: Exclude<RepeatChoice, "custom">): { unit: RecurringUnit; count: number } {
  return PRESETS[choice];
}

// The preset these values match, or "custom" (the form shows a preset whenever the values match one).
export function repeatChoiceFor(unit: RecurringUnit, count: number): RepeatChoice {
  const match = (Object.keys(PRESETS) as Exclude<RepeatChoice, "custom">[]).find(
    (choice) => PRESETS[choice].unit === unit && PRESETS[choice].count === count,
  );
  return match ?? "custom";
}

// Custom's units (years only through the yearly preset).
export const CUSTOM_UNITS = ["day", "week", "month"] as const satisfies readonly RecurringUnit[];
export type CustomUnit = (typeof CUSTOM_UNITS)[number];

// "day" after "Every 1", "days" otherwise.
export function customUnitLabel(unit: CustomUnit, count: number | null): string {
  return count === 1 ? unit : `${unit}s`;
}

// The signed amount, as a transaction's ("-SGD 45.00", "+SGD 2,500.00").
export function ruleAmount(rule: Pick<RuleView, "type" | "amount" | "currency">): string {
  return signedAmount(rule);
}

// The row's muted line: "Every month on day 25 · Expense · Groceries · Cash".
export function ruleSummary(rule: Pick<RuleView, "unit" | "count" | "startsOn" | "type" | "category" | "account">): string {
  return [describeScheduleShort(rule), TYPE_LABELS[rule.type], rule.category?.name, rule.account.name]
    .filter(Boolean)
    .join(" · ");
}

// The row's state under the amount: "Next 25 Dec 2026", "Paused" or "Ended" (words, not colour).
export function ruleStateText(rule: Pick<RuleView, "status" | "nextDueOn">): string {
  if (rule.status === "paused") {
    return "Paused";
  }
  if (rule.status === "ended" || rule.nextDueOn === null) {
    return "Ended";
  }
  return `Next ${formatCalendarDate(rule.nextDueOn)}`;
}

// The row link's accessible name: "Rent, expense, every month on day 1, Cash, -SGD 1,800.00, next 1 Jan 2027".
export function ruleRowLabel(rule: RuleView): string {
  const state = ruleStateText(rule);
  return [
    rule.description,
    TYPE_LABELS[rule.type].toLowerCase(),
    describeScheduleShort(rule).replace(/^Every/, "every"),
    rule.category?.name,
    rule.account.name,
    ruleAmount(rule),
    state.charAt(0).toLowerCase() + state.slice(1),
  ]
    .filter(Boolean)
    .join(", ");
}

// The rule's page's Ends value: "Never", "31 Dec 2027", or "After 12 times (3 added)".
export function endsText(rule: Pick<RuleView, "endsOn" | "occurrenceLimit" | "postedCount">): string {
  if (rule.endsOn !== null) {
    return formatCalendarDate(rule.endsOn);
  }
  if (rule.occurrenceLimit !== null) {
    const times = rule.occurrenceLimit === 1 ? "1 time" : `${rule.occurrenceLimit} times`;
    return `After ${times} (${rule.postedCount} added)`;
  }
  return "Never";
}

export const STATUS_TAG: Record<"paused" | "ended", string> = { paused: "Paused", ended: "Ended" };

// The form's preview (a polite live region): the next three dates, the month-end hint and, with a limit,
// the last date if never paused. Null while the schedule is incomplete.
export interface SchedulePreview {
  next: string;
  hints: string[];
}

export function schedulePreview(schedule: Schedule, progress: RuleProgress, today: string): SchedulePreview {
  const nextDue = nextDueDate(schedule, progress, today);
  if (nextDue === null) {
    return { next: "No more dates: it has ended.", hints: [] };
  }
  const dates = upcoming(schedule, nextDue, 3);
  if (progress.occurrenceLimit !== null) {
    dates.splice(progress.occurrenceLimit - progress.postedCount);
  }
  const hints: string[] = [];
  const day = Number(schedule.startsOn.slice(8));
  if ((schedule.unit === "month" && day > 28) || (schedule.unit === "year" && schedule.startsOn.slice(5) === "02-29")) {
    hints.push(schedule.unit === "month" ? "In shorter months, it falls on the last day." : "In other years, it falls on 28 Feb.");
  }
  const last = lastDateIfNeverPaused(schedule, progress, nextDue);
  if (last !== null) {
    hints.push(`Last on ${formatCalendarDate(last)} if never paused.`);
  }
  return { next: `Next: ${dates.map(formatCalendarDate).join(", ")}`, hints };
}

// The rule's page's "Next dates": up to three from its next date, within its limit.
export function nextDates(rule: RuleView): string[] {
  if (rule.status !== "active" || rule.nextDueOn === null) {
    return [];
  }
  const dates = upcoming(
    { unit: rule.unit, count: rule.count, startsOn: rule.startsOn, endsOn: rule.endsOn },
    rule.nextDueOn,
    3,
  );
  if (rule.occurrenceLimit !== null) {
    dates.splice(Math.max(0, rule.occurrenceLimit - rule.postedCount));
  }
  return dates;
}

export const RULE_DONE_MESSAGES: Readonly<Record<string, string>> = {
  deleted: "Recurring transaction deleted.",
};

// Unit 4.1b: an entry's page says which rule added it: "Repeats every month on day 25.".
export function repeatsLine(rule: Pick<Schedule, "unit" | "count" | "startsOn">): string {
  const text = describeScheduleShort(rule);
  return `Repeats ${text.charAt(0).toLowerCase()}${text.slice(1)}.`;
}

// Unit 4.1b: "1 recurring transaction", "2 recurring transactions".
export function recurringCountText(count: number): string {
  return count === 1 ? "1 recurring transaction" : `${count} recurring transactions`;
}

// Unit 4.2 (Question C): the status after adding a rule; a rule due today gets today's entry at once.
export function ruleAddedMessage(postedToday: boolean): string {
  return postedToday ? "Recurring transaction added. Today's entry is added too." : "Recurring transaction added.";
}

// The status after resuming a rule: today's entry when it was due today (unit 4.2), else its next date.
export function resumedMessage(nextDueOn: string | null, postedToday: boolean): string {
  if (postedToday) {
    return "Resumed. Today's entry is added.";
  }
  return nextDueOn === null ? "Resumed. It has no more dates." : `Resumed. Next on ${formatCalendarDate(nextDueOn)}.`;
}
