import type { BudgetTotal } from "@/lib/budgets/total";

import { money, overCountText, TOTAL_BUDGET, TOTAL_SCOPE } from "./budget-text";
import { UsageBar, UsageLine } from "./usage-bar";

// All of a month's budgets added up (unit 6.5): on the Budgets page as a card, and inside the dashboard's Budgets card.
// Server-safe. The bar is slate up to the total and error past it; a category that went over is said even when the total
// is fine, and so is what the total counts (`explained`, off on the dashboard, whose card says both itself). See
// context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, The total budget.
export function TotalBudget({
  total,
  currency,
  explained = false,
}: {
  total: BudgetTotal;
  currency: string;
  explained?: boolean;
}) {
  const { usage, overCount } = total;
  return (
    <div data-slot="total-budget" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium text-ink">{TOTAL_BUDGET}</p>
        <p className="text-sm text-ink-muted tabular-nums">
          <span className="text-base font-semibold text-ink">{money(usage.spent, currency)}</span>
          {` of ${money(usage.limit, currency)}`}
        </p>
      </div>
      <UsageBar usage={usage} currency={currency} label="Total spent" />
      <UsageLine usage={usage} currency={currency} />
      {explained && overCount > 0 ? <p className="text-sm text-ink">{overCountText(overCount)}</p> : null}
      {explained ? <p className="text-xs text-ink-muted">{TOTAL_SCOPE}</p> : null}
    </div>
  );
}
