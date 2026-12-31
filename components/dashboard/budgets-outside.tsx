import { money } from "@/components/budgets/budget-text";
import type { OutsideSpending } from "@/lib/budgets/total";

import { OUTSIDE_LABEL, outsideText } from "./budgets-message-text";

// The expenses no budget covers (unit 6.5, the owner's addition to Question I): a quiet note, never a warning, that
// changes no result. Server-safe. See
// context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, Spending outside the budgets.
export function OutsideNote({ outside, currency }: { outside: OutsideSpending; currency: string }) {
  return (
    <p data-slot="outside-budgets" className="border-t border-line pt-3 text-xs text-ink-muted tabular-nums">
      <span className="font-medium text-ink">{OUTSIDE_LABEL}</span> {outsideText(money(outside.total, currency))}
    </p>
  );
}
