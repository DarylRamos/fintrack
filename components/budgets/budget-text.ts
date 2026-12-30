import { leftOutEntriesText } from "@/components/dashboard/breakdown-text";
import { NOT_AVAILABLE } from "@/components/dashboard/dashboard-text";
import type { BudgetMonth, BudgetState, BudgetUsage } from "@/lib/budgets/usage";
import { isSupportedCurrency } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// The Budgets pages' wording (unit 6.1). Pure, so render tests and the pages share it. The state is always said
// in words, never by the bar's colour alone (ui-context.md → Money and Data Display). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.

export { NOT_AVAILABLE };

// "Leaves out 2 entries with no exchange rate.", or null (the dashboard's wording).
export const leftOutText = leftOutEntriesText;

export const BUDGET_DONE_MESSAGES: Readonly<Record<string, string>> = { deleted: "Budget deleted." };
export const BUDGET_ADDED = "Budget added.";
export const CHANGES_SAVED = "Changes saved.";

export const EMPTY_BUDGETS = "No budgets yet. Set a monthly limit for a spending category.";
export const ALL_BUDGETED = "Every spending category has a budget.";
export const REPEAT_LABEL = "Repeat every month";
export const THIS_MONTH_ONLY = "This month only";
export const TOTAL_BUDGET = "Total budget";
export const TOTAL_SCOPE = "Counts only categories with a budget.";
export const ALERT_LEVEL_HELP = "The bar turns amber from this share of the limit.";

// The words beside a nearing or over bar; nothing extra under the alert level ("… left" says it).
export const STATE_WORDS: Readonly<Record<BudgetState, string | null>> = {
  under: null,
  nearing: "Nearing limit",
  over: "Over budget",
};

// A stored code no longer in the list (only if the list shrinks) prints as the code and the digits.
export function money(amount: string, currency: string): string {
  return isSupportedCurrency(currency) ? formatMoney(amount, currency) : `${currency} ${amount}`;
}

// "SGD 328.00 of SGD 400.00"
export function spentOfLimit(spent: string, limit: string, currency: string): string {
  return `${money(spent, currency)} of ${money(limit, currency)}`;
}

// "SGD 72.00 left · 82%" or "SGD 25.00 over · 106%".
export function remainingText(usage: Extract<BudgetUsage, { kind: "amount" }>, currency: string): string {
  return `${money(usage.remaining.amount, currency)} ${usage.remaining.kind} · ${usage.percent}`;
}

// The meter's spoken value: "SGD 328.00 of SGD 400.00, 82%, nearing limit".
export function meterText(usage: Extract<BudgetUsage, { kind: "amount" }>, currency: string): string {
  const words = STATE_WORDS[usage.state];
  return [spentOfLimit(usage.spent, usage.limit, currency), usage.percent, words?.toLowerCase()]
    .filter(Boolean)
    .join(", ");
}

// A row's accessible name: "Groceries, SGD 328.00 of SGD 400.00, 82%, nearing limit".
export function budgetRowLabel(name: string, usage: BudgetUsage, limit: string, currency: string): string {
  if (usage.kind === "unavailable") {
    return `${name}, monthly limit ${money(limit, currency)}, spending not available`;
  }
  return `${name}, ${meterText(usage, currency)}`;
}

// A finished month is only its name (unit 6.5). "December 2026 · 7 days left", "December 2026 · 1 day left", or "Last day of December 2026".
export function monthLine(month: BudgetMonth): string {
  if (month.finished) {
    return month.label;
  }
  if (month.daysLeft === 0) {
    return `Last day of ${month.label}`;
  }
  return `${month.label} · ${month.daysLeft} ${month.daysLeft === 1 ? "day" : "days"} left`;
}

// "80%, at SGD 320.00"
export function alertLevelText(percent: number, amount: string, currency: string): string {
  return `${percent}%, at ${money(amount, currency)}`;
}

// The delete dialog's description.
export function deleteDescription(name: string): string {
  return `${name} has no limit from this month on. Earlier months keep their results, and your transactions don't change. This can't be undone.`;
}

// The toggle's helper, which follows it (unit 6.5).
export function repeatHelp(repeats: boolean, monthLabel: string): string {
  return repeats
    ? "This limit carries into later months until you change it."
    : `This budget is for ${monthLabel} only.`;
}

// "No budgets for December 2026."
export function noBudgetsText(monthLabel: string): string {
  return `No budgets for ${monthLabel}.`;
}

// Beside the total, which could hide it: "1 category is over budget."
export function overCountText(count: number): string {
  return count === 1 ? "1 category is over budget." : `${count} categories are over budget.`;
}

// "Ended in November 2026"
export function endedText(monthLabel: string): string {
  return `Ended in ${monthLabel}`;
}

// The limit field's helper.
export function limitHelp(currency: string): string {
  return `In your preferred currency, ${currency}.`;
}
