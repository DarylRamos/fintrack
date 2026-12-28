import type { BudgetUsage } from "@/lib/budgets/usage";
import { compareAmounts } from "@/lib/money/convert";
import type { TransactionType } from "@/lib/validation/transaction";

// When a saved entry raises an alert (unit 6.3). Pure: the figures come in, already converted. See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Design.

export type BudgetAlertKind = "budget_nearing" | "budget_over";

// An income or expense that was just saved, by hand or by a recurring transaction. `amount` is canonical (unit 2.1).
export interface SavedEntry {
  id: string;
  type: TransactionType;
  amount: string;
  currency: string;
  // YYYY-MM-DD
  occurredOn: string;
  description: string;
  categoryId: string | null;
}

// The alert a budget's usage calls for now, given the kinds already raised for it this month (Question A: each once),
// or null. Past the limit only "over" is raised, even when spending jumped past the alert level; once it has been,
// "nearing" would be old news.
export function budgetAlert(usage: BudgetUsage, raised: ReadonlySet<BudgetAlertKind>): BudgetAlertKind | null {
  if (usage.kind === "unavailable" || usage.state === "under" || raised.has("budget_over")) {
    return null;
  }
  if (usage.state === "over") {
    return "budget_over";
  }
  return raised.has("budget_nearing") ? null : "budget_nearing";
}

// Only an expense with a category, dated in the month the Budgets page shows, can change a budget's alert.
export function affectsBudget(entry: SavedEntry, month: { from: string; to: string }): boolean {
  return (
    entry.type === "expense" &&
    entry.categoryId !== null &&
    entry.occurredOn >= month.from &&
    entry.occurredOn <= month.to
  );
}

// Above the user's amount, never at it. Both in the preferred currency.
export function isSignificant(amount: string, threshold: string): boolean {
  return compareAmounts(amount, threshold) > 0;
}
