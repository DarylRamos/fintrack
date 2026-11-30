import { Plus } from "lucide-react";
import Link from "next/link";

import { settingsPrimaryButtonClass } from "@/components/settings/styles";
import type { TransactionView } from "@/lib/db/transactions";
import { formatCalendarDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { signedAmount, TYPE_LABELS } from "./amount-text";
import { DoneStatus } from "./done-status";

// The Transactions list (unit 2.2): the user's most recent transactions, newest first, each row one
// link to the transaction's own page (its edit page until the owner's UI change of 2026-11-29). No hooks or data access, so it is render-tested directly; the page streams it
// in with the data. Since unit 2.3 each row shows its category; tags show on the edit page (Question F).
// Since unit 2.4 each row shows its account after the category. 2.6 replaces it with the full history
// table. See context/feature-specs/2.2-transaction-create-edit-delete.md, 2.3-categories-and-tags.md and
// 2.4-accounts.md.

export const RECENT_TRANSACTIONS_LIMIT = 50;

const addButtonClass = cn(settingsPrimaryButtonClass, "w-full sm:w-auto");

function AddTransactionLink() {
  return (
    <Link href="/transactions/new" className={addButtonClass}>
      <Plus className="size-4" aria-hidden="true" />
      Add transaction
    </Link>
  );
}

function TransactionRow({ transaction }: { transaction: TransactionView }) {
  const amount = signedAmount(transaction);
  const date = formatCalendarDate(transaction.occurredOn);
  const type = TYPE_LABELS[transaction.type];
  const category = transaction.category?.name;
  const account = transaction.account.name;
  const label = [transaction.description, type.toLowerCase(), category, account, amount, date]
    .filter(Boolean)
    .join(", ");

  return (
    <li>
      <Link
        href={`/transactions/${transaction.id}`}
        aria-label={label}
        className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset motion-reduce:transition-none md:px-6"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium text-ink">{transaction.description}</span>
          <span className="truncate text-xs text-ink-muted">
            {date} · {type}
            {category ? ` · ${category}` : null}
            {` · ${account}`}
          </span>
        </div>
        <span className="shrink-0 text-right text-sm font-medium whitespace-nowrap text-ink tabular-nums">{amount}</span>
      </Link>
    </li>
  );
}

export function TransactionListView({ items, hasMore }: { items: TransactionView[]; hasMore: boolean }) {
  if (items.length === 0) {
    return (
      <div className="flex flex-col">
        <DoneStatus />
        <section className="flex flex-col items-start gap-4 rounded-xl border border-line bg-surface p-4 md:p-6">
          <p className="text-sm text-ink">No transactions yet.</p>
          <AddTransactionLink />
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <DoneStatus />
        <AddTransactionLink />
      </div>
      <section aria-labelledby="recent-transactions-heading" className="overflow-hidden rounded-xl border border-line bg-surface">
        <h2 id="recent-transactions-heading" className="sr-only">
          Recent transactions
        </h2>
        <ul className="divide-y divide-line">
          {items.map((transaction) => (
            <TransactionRow key={transaction.id} transaction={transaction} />
          ))}
        </ul>
      </section>
      {hasMore ? (
        <p className="text-xs text-ink-muted">Showing your {RECENT_TRANSACTIONS_LIMIT} most recent transactions.</p>
      ) : null}
    </div>
  );
}
