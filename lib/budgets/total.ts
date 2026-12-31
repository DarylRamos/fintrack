import type { BudgetUsageItem } from "@/lib/budgets/build";
import { type BudgetUsage, budgetUsage } from "@/lib/budgets/usage";
import type { CategorySum } from "@/lib/db/history";
import type { ConvertedGroup } from "@/lib/fx/conversion";
import { addExact, compareAmounts, isPositiveAmount, isZeroAmount, roundExact } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";

// A month's budgets added up, and the spending no budget covers (unit 6.5). Each budget's own rounded figures are
// added, so the rows always add up to the total. A total has no alert level: it is within or over. Pure. See
// context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, The total budget.

export type AmountUsage = Extract<BudgetUsage, { kind: "amount" }>;

export interface BudgetTotal {
  usage: AmountUsage;
  // How many budgets are over their own limit, which the total alone could hide.
  overCount: number;
}

export function totalUsage(spent: readonly string[], limits: readonly string[], currency: CurrencyCode): AmountUsage | null {
  const limit = roundExact(addExact(limits), currency);
  if (isZeroAmount(limit)) {
    return null;
  }
  const usage = budgetUsage(roundExact(addExact(spent), currency), limit, 100, currency);
  if (usage.kind !== "amount") {
    return null;
  }
  // Exactly at the limit is still within: "nearing" is only for a budget's own alert level.
  return usage.state === "nearing" ? { ...usage, state: "under" } : usage;
}

// Null with no budget in the preferred currency. A budget whose spending couldn't be converted still counts its limit;
// the caller says that some entries were left out.
export function budgetTotal(items: readonly BudgetUsageItem[], currency: CurrencyCode): BudgetTotal | null {
  const comparable = items.filter((item) => item.budget.currency === currency);
  const counted = comparable.flatMap((item) => (item.usage.kind === "amount" ? [item.usage] : []));
  const usage = totalUsage(
    counted.map((item) => item.spent),
    comparable.map((item) => item.budget.limit),
    currency,
  );
  return usage === null ? null : { usage, overCount: counted.filter((item) => item.state === "over").length };
}

export interface OutsideCategory {
  // Null for expenses with no category.
  id: string | null;
  name: string | null;
  amount: string;
}

export interface OutsideSpending {
  total: string;
  // Largest first.
  categories: OutsideCategory[];
}

// The key of an expense with no category, in the converted groups.
export const NO_CATEGORY = "";

// The converted groups (keyed by category) that no budget covers. Null when nothing was spent outside.
export function outsideSpending(
  groups: readonly ConvertedGroup[],
  budgeted: ReadonlySet<string>,
  names: ReadonlyMap<string, string | null>,
  currency: CurrencyCode,
): OutsideSpending | null {
  return addOutside(
    [
      groups
        .filter((group) => !budgeted.has(group.key))
        .map((group) => ({
          id: group.key === NO_CATEGORY ? null : group.key,
          name: names.get(group.key) ?? null,
          amount: group.amount,
        })),
    ],
    currency,
  );
}

// Several months' categories, or one's, added up.
export function addOutside(lists: readonly (readonly OutsideCategory[])[], currency: CurrencyCode): OutsideSpending | null {
  const byId = new Map<string | null, OutsideCategory>();
  for (const category of lists.flat()) {
    const known = byId.get(category.id);
    byId.set(category.id, {
      ...category,
      amount: known ? roundExact(addExact([known.amount, category.amount]), currency) : category.amount,
    });
  }
  const categories = [...byId.values()]
    .filter((category) => isPositiveAmount(category.amount))
    .sort((a, b) => compareAmounts(b.amount, a.amount) || (a.name ?? "").localeCompare(b.name ?? "", "en"));
  return categories.length === 0
    ? null
    : { total: roundExact(addExact(categories.map((category) => category.amount)), currency), categories };
}

export function categoryNames(sums: readonly CategorySum[]): Map<string, string | null> {
  return new Map(sums.map((sum) => [sum.categoryId ?? NO_CATEGORY, sum.categoryName]));
}
