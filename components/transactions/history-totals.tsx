import type { HistoryTotals as Totals } from "@/lib/fx/conversion";
import { formatMoney } from "@/lib/money/format";

import { historyTotalsNote } from "@/components/money/conversion-text";

// The history's totals for the filtered rows, on every page (unit 3.3; 2.6's Question F): income and
// expenses in the preferred currency, each entry at its own date's ECB rate, then which rates were used
// and how many entries had none. Transfers never count. Nothing when no income or expense matches. No
// hooks. See context/ui-context.md → Transactions.
export function HistoryTotals({ totals }: { totals: Totals }) {
  const note = historyTotalsNote(totals);
  const figures: { label: string; amount: string }[] = [];
  if (totals.income !== null) {
    figures.push({ label: "Income", amount: totals.income });
  }
  if (totals.expenses !== null) {
    figures.push({ label: "Expenses", amount: totals.expenses });
  }
  return (
    <section aria-label="Totals" className="flex flex-col gap-1">
      {figures.length > 0 ? (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {figures.map((figure) => (
            <div key={figure.label} className="flex gap-1.5">
              <dt className="text-ink-muted">{figure.label}</dt>
              <dd className="font-medium text-ink tabular-nums">{formatMoney(figure.amount, totals.currency)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {note === null ? null : <p className="text-xs text-ink-muted">{note}</p>}
    </section>
  );
}
