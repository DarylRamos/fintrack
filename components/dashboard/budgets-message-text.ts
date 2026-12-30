import { money } from "@/components/budgets/budget-text";
import type { Headline, NearingBudget, OverInsights } from "@/lib/budgets/insights";
import type { BudgetMonth } from "@/lib/budgets/usage";
import { monthLabel } from "@/lib/dashboard/period";

// Every sentence of the dashboard's budgets message (unit 6.4), from lib/budgets/insights.ts's data. Pure, so it
// is unit-tested directly. See context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md.

export const BUDGETS_HEADING = "Budgets";
export const VIEW_ALL_BUDGETS = "View all budgets";
export const GO_TO_BUDGETS = "Go to Budgets";
export const VIEW_TRANSACTIONS = "View transactions";

// "November", from "2026-11".
function monthName(month: string): string {
  return monthLabel(month).split(" ")[0];
}

const dayMonthFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// "18 Dec", from "2026-12-18".
export function dayText(date: string): string {
  return dayMonthFormat.format(new Date(`${date}T00:00:00Z`));
}

function budgetsText(total: number, onlyName: string | null): string {
  if (onlyName !== null) {
    return `your ${onlyName} budget`;
  }
  return total === 2 ? "both budgets" : `all ${total} budgets`;
}

// Null with no budgets: the card shows the empty state instead.
export function headlineText(headline: Headline, month: BudgetMonth): string | null {
  if (month.finished) {
    return finishedHeadlineText(headline, monthName(month.month));
  }
  switch (headline.kind) {
    case "none":
      return null;
    case "over":
      return headline.names.length > 2
        ? `You're over budget in ${headline.names.length} categories.`
        : `You're over budget in ${headline.names.join(" and ")}.`;
    case "uncounted":
      return "No budget is over its limit so far, but some spending couldn't be counted.";
    case "unspent":
      return "Nothing spent from your budgets yet this month.";
    case "close": {
      if (headline.onlyName !== null) {
        return `You're within your ${headline.onlyName} budget so far, but it's close to the limit.`;
      }
      const close = headline.close === 1 ? "1 is close to its limit" : `${headline.close} are close to their limits`;
      return `You're within ${budgetsText(headline.total, null)} so far. ${close}.`;
    }
    case "within": {
      const budgets = budgetsText(headline.total, headline.onlyName);
      return headline.lastDay
        ? `Congratulations! You stayed within ${budgets} in ${monthName(month.month)}.`
        : `Well done! You're within ${budgets} so far.`;
    }
  }
}

// The same for a finished month (unit 6.5), in the past. "close" can't come up: nothing is left to watch.
function finishedHeadlineText(headline: Headline, name: string): string | null {
  switch (headline.kind) {
    case "none":
      return null;
    case "over":
      return headline.names.length > 2
        ? `You went over budget in ${headline.names.length} categories in ${name}.`
        : `You went over budget in ${headline.names.join(" and ")} in ${name}.`;
    case "uncounted":
      return `No budget went over its limit in ${name}, but some spending couldn't be counted.`;
    case "unspent":
      return `Nothing was spent from your budgets in ${name}.`;
    case "close":
    case "within":
      return `Congratulations! You stayed within ${budgetsText(headline.total, headline.onlyName)} in ${name}.`;
  }
}

// The facts under an over-budget category, short and in order; those that don't apply are left out. The card joins
// them with " · " on one line.
export function insightTexts(insights: OverInsights, lastMonth: string, currency: string): string[] {
  const texts: string[] = [];
  if (insights.crossed) {
    const day = dayText(insights.crossed.date);
    texts.push(insights.crossed.ahead ? `Goes over on ${day}, counting entries dated ahead` : `Went over on ${day}`);
  }
  if (insights.biggestDay) {
    const { date, amount } = insights.biggestDay;
    texts.push(`Biggest day ${dayText(date)} (${money(amount, currency)})`);
  }
  const name = monthName(lastMonth);
  switch (insights.lastMonth?.kind) {
    case "more":
      texts.push(`${money(insights.lastMonth.by, currency)} more than all of ${name}`);
      break;
    case "less":
      texts.push(`Less than ${name}`);
      break;
    case "none":
      texts.push(`Nothing in ${name}`);
      break;
  }
  return texts;
}

export function moreOverText(count: number): string {
  return `And ${count} more over budget.`;
}

// `first`: none of them is named above.
export function moreNearingText(count: number, first = false): string {
  const limits = count === 1 ? "its limit" : "their limits";
  return first ? `${count} ${count === 1 ? "is" : "are"} close to ${limits}.` : `And ${count} more close to ${limits}.`;
}

export function nearingText(budget: NearingBudget, currency: string): string {
  const name = budget.item.budget.category.name;
  if (budget.left === null) {
    return `${name} has reached its limit.`;
  }
  const perDay = budget.perDay === null ? "" : `, about ${money(budget.perDay, currency)} a day`;
  return `${name} is close to its limit: ${money(budget.left, currency)} left${perDay}.`;
}

// The link's full name, starting with the words it shows.
export function transactionsLinkName(category: string, month: BudgetMonth): string {
  return `${VIEW_TRANSACTIONS} in ${category}, ${month.label}`;
}

// The spending outside the budgets (unit 6.5).
export const OUTSIDE_LABEL = "Not part of your budget:";

export function outsideText(amount: string): string {
  return `${amount} in categories without a budget.`;
}
