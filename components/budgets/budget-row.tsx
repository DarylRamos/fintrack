import Link from "next/link";

import type { BudgetUsageItem } from "@/lib/budgets/build";

import { budgetRowLabel, money, NOT_AVAILABLE, THIS_MONTH_ONLY } from "./budget-text";
import { UsageBar, UsageLine } from "./usage-bar";

// One budget on the Budgets page (unit 6.1): one link to its page, as an account row is. The category and
// "SGD 328.00 of SGD 400.00" on one line, the bar under them, then "SGD 72.00 left · 82%" with the state's
// words when nearing or over. The link's name says all of it, so the bar inside is hidden from screen readers.
// See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.
//
// In a finished month (unit 6.5) the link is that month's transactions in the category (`transactionsHref`), as the
// budget's page is about this month; in this month, a budget that doesn't repeat says "This month only".
export function BudgetRow({ item, transactionsHref }: { item: BudgetUsageItem; transactionsHref?: string }) {
  const { budget, usage } = item;
  return (
    <li>
      <Link
        href={transactionsHref ?? `/budgets/${budget.id}`}
        aria-label={[
          budgetRowLabel(budget.category.name, usage, budget.limit, budget.currency),
          transactionsHref ? "view transactions" : budget.repeats ? null : THIS_MONTH_ONLY.toLowerCase(),
        ]
          .filter(Boolean)
          .join(", ")}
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
          <span className="text-xs text-ink-muted">Spending is not available.</span>
        )}
        {transactionsHref || budget.repeats ? null : (
          <span className="text-xs text-ink-muted">{THIS_MONTH_ONLY}</span>
        )}
      </Link>
    </li>
  );
}
