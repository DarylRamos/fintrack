import type { PeriodChart, PeriodPoint, PeriodVerdict } from "@/lib/budgets/year";
import { monthLabel } from "@/lib/dashboard/period";

// The words of the dashboard's year and All time budgets card (unit 6.5). Pure, so it is unit-tested directly. See
// context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, The dashboard.

export const CHART_LABELS = {
  within: "Within budget",
  over: "Over budget",
  limit: "Total budget",
  spent: "Spent",
} as const;

export const NOT_IN_A_BUDGET = "Not in a budget";
const NAMES_SHOWN = 3;

function monthName(month: string): string {
  return monthLabel(month).split(" ")[0]!;
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

// "2026" or null for All time.
export function noBudgetsInPeriod(year: string | null): string {
  return year === null ? "No budgets yet. Set a monthly limit for a spending category." : `No budgets in ${year}.`;
}

// The headline: how many of the judged months were within. Only months with a budget count.
export function verdictText(verdict: PeriodVerdict): string {
  const { judged, within, over, onlyMonth, running } = verdict;
  if (judged === 0) {
    return running === null ? "" : runningText(running);
  }
  if (onlyMonth !== null) {
    const name = monthLabel(onlyMonth);
    if (over === 1) {
      return `You went over budget in ${name}.`;
    }
    return within === 1
      ? `Congratulations! You stayed within budget in ${name}.`
      : `No budget went over its limit in ${name}, but some spending couldn't be counted.`;
  }
  if (within === judged) {
    return `Congratulations! You stayed within budget in all ${judged} months with a budget.`;
  }
  if (over === judged) {
    return `You went over budget in all ${judged} months with a budget.`;
  }
  return `You stayed within budget in ${within} of ${judged} months with a budget.`;
}

function runningText(running: NonNullable<PeriodVerdict["running"]>): string {
  const name = monthName(running.month);
  return running.state === "within"
    ? `${name} is within budget so far.`
    : `${name} isn't over budget so far, but some spending couldn't be counted.`;
}

// What the headline leaves out: this month, and the months that can't be judged.
export function verdictNotes(verdict: PeriodVerdict): string[] {
  const notes: string[] = [];
  if (verdict.judged > 0 && verdict.running !== null) {
    notes.push(runningText(verdict.running));
  }
  if (verdict.uncounted > 0 && verdict.judged > 1) {
    notes.push(
      `${verdict.uncounted} ${plural(verdict.uncounted, "month has", "months have")} spending that couldn't be counted.`,
    );
  }
  return notes;
}

// "Over budget in 3 of 12 months", "Within budget in all 12 months".
export function yearResultText(point: Pick<PeriodPoint, "state" | "monthsOver" | "monthsBudgeted">): string {
  const { monthsOver, monthsBudgeted } = point;
  if (monthsBudgeted === 0) {
    return "No budgets";
  }
  const months = `${monthsBudgeted} ${plural(monthsBudgeted, "month", "months")}`;
  if (monthsOver > 0) {
    return `Over budget in ${monthsOver} of ${months}`;
  }
  const words = point.state === "uncounted" ? "Not over budget, some spending not counted" : "Within budget";
  return monthsBudgeted === 1 ? `${words} in 1 month` : `${words} in all ${months}`;
}

// A bar's result in words, for the tooltip and the table.
export function resultText(point: PeriodPoint, unit: PeriodChart["unit"]): string {
  if (unit === "year") {
    return yearResultText(point);
  }
  switch (point.state) {
    case "ahead":
      return "Still to come";
    case "empty":
      return "No budgets";
    case "uncounted":
      return "Some spending not counted";
    case "within":
      return point.running ? "Within budget so far" : "Within budget";
    case "over": {
      const names = point.over.slice(0, NAMES_SHOWN).map((category) => category.name);
      const more = point.over.length - names.length;
      return `Over in ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
    }
  }
}

export function pointName(key: string): string {
  return key.length === 4 ? key : monthLabel(key);
}

// "Jan", or "2026".
export function pointAxisLabel(key: string): string {
  return key.length === 4 ? key : monthName(key).slice(0, 3);
}

export function chartTitle(unit: PeriodChart["unit"]): string {
  return unit === "month" ? "Spending against budget by month" : "Spending against budget by year";
}

// "Spending against budget by month, 2026. Over budget in October 2026 and November 2026. Within budget in 9 months."
export function chartSummary(chart: PeriodChart, period: string): string {
  const named = (state: PeriodPoint["state"]) => chart.points.filter((point) => point.state === state);
  const over = named("over").map((point) => pointName(point.key));
  const within = named("within").length;
  const parts = [`${chartTitle(chart.unit)}, ${period}.`];
  if (over.length > 0) {
    parts.push(`Over budget in ${new Intl.ListFormat("en-GB").format(over)}.`);
  }
  if (within > 0) {
    parts.push(`Within budget in ${within} ${plural(within, chart.unit, `${chart.unit}s`)}.`);
  }
  return parts.join(" ");
}
