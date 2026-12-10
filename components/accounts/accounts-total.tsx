import type { BalanceTotal } from "@/lib/fx/conversion";
import { formatMoney } from "@/lib/money/format";

import { balanceTotalNote, TOTAL_LABEL } from "@/components/money/conversion-text";

// The Accounts page's total (unit 3.3, Question F): the active accounts' balances in the preferred
// currency, each at the latest ECB rate, with the rate date; or why it can't be shown (an account's currency
// has no recent rate). Archived accounts are left out. No hooks. See context/ui-context.md → Accounts.
export function AccountsTotal({ total }: { total: BalanceTotal }) {
  const note = balanceTotalNote(total);
  return (
    <section aria-labelledby="accounts-total-heading" className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4 md:p-6">
      <h2 id="accounts-total-heading" className="text-xs font-normal text-ink-muted">
        {TOTAL_LABEL}
      </h2>
      {total.kind === "total" ? (
        <>
          <p className="text-2xl font-semibold text-ink tabular-nums">{formatMoney(total.amount, total.currency)}</p>
          <p className="text-xs text-ink-muted">{note}</p>
        </>
      ) : (
        <p className="text-sm text-ink">{note}</p>
      )}
    </section>
  );
}
