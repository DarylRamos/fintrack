import Link from "next/link";

import type { BudgetUsageItem } from "@/lib/budgets/build";

import { budgetRowLabel, money, NOT_AVAILABLE } from "./budget-text";
import { UsageBar, UsageLine } from "./usage-bar";

// One budget on the Budgets page (unit 6.1): one link to its page, as an account row is. The category and
// "SGD 328.00 of SGD 400.00" on one line, the bar under them, then "SGD 72.00 left · 82%" with the state's
// words when nearing or over. The link's name says all of it, so the bar inside is hidden from screen readers.
// See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.
export function BudgetRow({ item }: { item: BudgetUsageItem }) {
  const { budget, usage } = item;
  return (
    <li>
      <Link
        href={`/budgets/${budget.id}`}
        aria-label={budgetRowLabel(budget.category.name, usage, budget.limit, budget.currency)}
        className="flex min-h-16 cursor-pointer flex-col gap-2 px-4 py-3 transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset motion-reduce:transition-none md:px-6"
      >
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0 truncate text-sm font-medium text-ink">{budget.category.name}</span>
          <span className="shrink-0 text-sm whitespace-nowrap text-ink-muted tabular-nums">
            {usage.kind === "amount" ? (
              <>
                <span className="font-medium text-ink">{money(usage.spent, budget.currency)}</span>
                {` of ${money(usage.limit, budget.currency)}`}
              </>
            ) : (
              `${NOT_AVAILABLE} of ${money(budget.limit, budget.currency)}`
            )}
          </span>
        </span>
        {usage.kind === "amount" ? (
          <>
            <UsageBar usage={usage} currency={budget.currency} decorative />
            <UsageLine usage={usage} currency={budget.currency} />
          </>
        ) : (
          <span className="text-xs text-ink-muted">Spending this month is not available.</span>
        )}
      </Link>
    </li>
  );
}
