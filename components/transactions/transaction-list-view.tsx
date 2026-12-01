import Link from "next/link";

import { entryAccountName } from "@/components/accounts/account-text";
import { transferRowLabel, transferRowText } from "@/components/transfers/transfer-text";
import type { ActivityRow, TransferSideName } from "@/lib/activity/recent";
import type { TransactionView } from "@/lib/db/transactions";
import type { TransferView } from "@/lib/db/transfers";
import { formatCalendarDate } from "@/lib/dates";

import { AddTransactionArea, AddTransactionButton } from "./add-transaction";
import { signedAmount, TYPE_LABELS } from "./amount-text";
import type { TransactionFormLists } from "./transaction-form";

// The Transactions list (unit 2.2): the user's most recent transactions, newest first, each row one
// link to the transaction's own page (its edit page until the owner's UI change of 2026-11-29). No hooks or data access, so it is render-tested directly; the page streams it
// in with the data. Since unit 2.3 each row shows its category; tags show on the edit page (Question F).
// Since unit 2.4 each row shows its account after the category. 2.6 replaces it with the full history
// table. See context/feature-specs/2.2-transaction-create-edit-delete.md, 2.3-categories-and-tags.md and
// 2.4-accounts.md. Add transaction opens a dialog (add-transaction.tsx, owner's UI change of
// 2026-11-30), which also shows the list's status messages. Since unit 2.5 the list mixes transactions
// and transfers (lib/activity/recent.ts), each transfer as two rows, sent and received (owner's answer
// G), both linking to the transfer's page.

export const RECENT_TRANSACTIONS_LIMIT = 50;

function TransactionRow({ transaction }: { transaction: TransactionView }) {
  const amount = signedAmount(transaction);
  const date = formatCalendarDate(transaction.occurredOn);
  const type = TYPE_LABELS[transaction.type];
  const category = transaction.category?.name;
  const account = entryAccountName(transaction.account);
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

function TransferRow({ transfer, side }: { transfer: TransferView; side: TransferSideName }) {
  const text = transferRowText(transfer, side);
  const date = formatCalendarDate(transfer.occurredOn);
  return (
    <li>
      <Link
        href={`/transactions/transfers/${transfer.id}`}
        aria-label={transferRowLabel(text, date, transfer.note)}
        className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset motion-reduce:transition-none md:px-6"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium text-ink">{text.title}</span>
          <span className="truncate text-xs text-ink-muted">
            {date} · Transfer · {text.account}
            {transfer.note ? ` · ${transfer.note}` : null}
          </span>
        </div>
        <span className="shrink-0 text-right text-sm font-medium whitespace-nowrap text-ink tabular-nums">
          {text.amount}
        </span>
      </Link>
    </li>
  );
}

function rowKey(row: ActivityRow): string {
  return row.kind === "transaction" ? row.transaction.id : `${row.transfer.id}-${row.side}`;
}

export function TransactionListView({
  rows,
  hasMore,
  lists,
}: {
  // Transactions and transfer sides, newest first (unit 2.5).
  rows: ActivityRow[];
  hasMore: boolean;
  // The Add dialog's lists: categories, earlier tag names, active accounts, the preferred currency.
  lists: TransactionFormLists;
}) {
  // One AddTransactionArea around both layouts, so its message survives the first transaction moving
  // the button from the empty state to the toolbar.
  return (
    <AddTransactionArea lists={lists}>
      {rows.length === 0 ? (
        <div className="flex flex-col">
          <section className="flex flex-col items-start gap-4 rounded-xl border border-line bg-surface p-4 md:p-6">
            <p className="text-sm text-ink">No transactions yet.</p>
            <AddTransactionButton />
          </section>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-3">
            <AddTransactionButton />
          </div>
          <section
            aria-labelledby="recent-transactions-heading"
            className="overflow-hidden rounded-xl border border-line bg-surface"
          >
            <h2 id="recent-transactions-heading" className="sr-only">
              Recent transactions
            </h2>
            <ul className="divide-y divide-line">
              {rows.map((row) =>
                row.kind === "transaction" ? (
                  <TransactionRow key={rowKey(row)} transaction={row.transaction} />
                ) : (
                  <TransferRow key={rowKey(row)} transfer={row.transfer} side={row.side} />
                ),
              )}
            </ul>
          </section>
          {hasMore ? (
            <p className="text-xs text-ink-muted">
              Showing your {RECENT_TRANSACTIONS_LIMIT} most recent transactions and transfers.
            </p>
          ) : null}
        </div>
      )}
    </AddTransactionArea>
  );
}
