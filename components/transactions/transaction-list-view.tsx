import { Paperclip } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { entryAccountName } from "@/components/accounts/account-text";
import { RecurringLink } from "@/components/recurring/recurring-link";
import { receiptCountText } from "@/components/attachments/receipt-text";
import { transferRowLabel, transferRowText } from "@/components/transfers/transfer-text";
import type { CategoryView } from "@/lib/categories/starter";
import type { FilterAccount } from "@/lib/db/accounts";
import type { HistoryRow, TransferSideName } from "@/lib/db/history";
import type { TransactionView } from "@/lib/db/transactions";
import type { TransferView } from "@/lib/db/transfers";
import type { HistoryTotals as HistoryTotalsValue } from "@/lib/fx/conversion";
import { formatCalendarDate } from "@/lib/dates";
import { HISTORY_PATH } from "@/lib/history/params";
import type { HistoryFilters as Filters } from "@/lib/validation/history";

import { AddTransactionArea, AddTransactionButton } from "./add-transaction";
import { signedAmount, TYPE_LABELS } from "./amount-text";
import { HistoryFilters } from "./history-filters";
import { HistoryPager } from "./history-pager";
import { historyResultText, NO_MATCH_TEXT } from "./history-text";
import { HistoryTotals } from "./history-totals";
import type { TransactionFormLists } from "./transaction-form";

// The Transactions list (unit 2.2), since unit 2.6 the full history: every transaction and transfer side,
// newest first, a page at a time, under the history's filters (history-filters.tsx) with the pager
// (history-pager.tsx). Each row is one link to its item's own page (owner's UI change of 2026-11-29). No
// hooks or data access here, so it is render-tested directly; the page streams it in with the data. Each
// row shows its category (unit 2.3; tags show on the transaction's page, Question F) and its account (unit
// 2.4). Unit 2.5: a transfer is two rows, sent and received (owner's answer G), both linking to the
// transfer's page. Add transaction opens a dialog (add-transaction.tsx, owner's UI change of
// 2026-11-30), which also shows the list's status messages. See
// context/feature-specs/phase-2/2.2-transaction-create-edit-delete.md, 2.3-categories-and-tags.md, 2.4-accounts.md,
// 2.5-transfers.md and 2.6-transaction-history-filters.md. Unit 2.7 (Question E): a paperclip after the
// muted line on rows with a receipt (both rows of a transfer), and "1 receipt" in the row's name. Unit 4.1a:
// a Recurring button beside Add transaction (under it on phones), to the Recurring page.

// The muted line, with the paperclip after it when the entry has receipts.
function MutedLine({ children, receipts }: { children: ReactNode; receipts: number }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate text-xs text-ink-muted">{children}</span>
      {receipts > 0 ? <Paperclip className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" /> : null}
    </span>
  );
}

function receiptsLabel(count: number): string | null {
  return count > 0 ? receiptCountText(count) : null;
}

function TransactionRow({ transaction }: { transaction: TransactionView }) {
  const amount = signedAmount(transaction);
  const date = formatCalendarDate(transaction.occurredOn);
  const type = TYPE_LABELS[transaction.type];
  const category = transaction.category?.name;
  const account = entryAccountName(transaction.account);
  const label = [
    transaction.description,
    type.toLowerCase(),
    category,
    account,
    amount,
    date,
    receiptsLabel(transaction.attachmentCount),
  ]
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
          <MutedLine receipts={transaction.attachmentCount}>
            {date} · {type}
            {category ? ` · ${category}` : null}
            {` · ${account}`}
          </MutedLine>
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
        aria-label={[transferRowLabel(text, date, transfer.note), receiptsLabel(transfer.attachmentCount)]
          .filter(Boolean)
          .join(", ")}
        className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset motion-reduce:transition-none md:px-6"
      >
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium text-ink">{text.title}</span>
          <MutedLine receipts={transfer.attachmentCount}>
            {date} · Transfer · {text.account}
            {transfer.note ? ` · ${transfer.note}` : null}
          </MutedLine>
        </div>
        <span className="shrink-0 text-right text-sm font-medium whitespace-nowrap text-ink tabular-nums">
          {text.amount}
        </span>
      </Link>
    </li>
  );
}

function rowKey(row: HistoryRow): string {
  return row.kind === "transaction" ? row.transaction.id : `${row.transfer.id}-${row.side}`;
}

// The history's page as the list shows it.
export interface HistoryListPage {
  rows: HistoryRow[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
}

// What the filters offer: every account with entries (archived and deleted ones grouped), the user's
// categories and tags.
export interface HistoryFilterLists {
  accounts: readonly FilterAccount[];
  categories: readonly CategoryView[];
  tags: readonly { id: string; name: string }[];
}

export function TransactionListView({
  history,
  totals,
  address,
  filtered,
  filterLists,
  lists,
}: {
  history: HistoryListPage;
  // Unit 3.3: the matching incomes' and expenses' totals in the preferred currency; null when none match.
  totals: HistoryTotalsValue | null;
  // The filters the address holds (the fields show them) and whether any is set.
  address: Filters;
  filtered: boolean;
  filterLists: HistoryFilterLists;
  // The Add dialog's lists: categories, earlier tag names, active accounts, the preferred currency.
  lists: TransactionFormLists;
}) {
  // One AddTransactionArea around both layouts, so its message survives the first transaction moving
  // the button from the empty state to the toolbar.
  return (
    <AddTransactionArea lists={lists}>
      {history.total === 0 && !filtered ? (
        <div className="flex flex-col">
          <section className="flex flex-col items-start gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
            <p className="text-sm text-ink">No transactions yet.</p>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <AddTransactionButton />
              <RecurringLink />
            </div>
          </section>
        </div>
      ) : (
        <HistoryFilters
          address={address}
          accounts={filterLists.accounts}
          categories={filterLists.categories}
          tags={filterLists.tags}
          resultText={historyResultText(history.total, filtered)}
          filtered={filtered}
          toolbar={
            <>
              <AddTransactionButton />
              <RecurringLink />
            </>
          }
        >
          {totals !== null && history.rows.length > 0 ? <HistoryTotals totals={totals} /> : null}
          {history.rows.length === 0 ? (
            <section className="flex flex-col items-start gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
              <p className="text-sm text-ink">{NO_MATCH_TEXT}</p>
              <Link
                href={HISTORY_PATH}
                replace
                scroll={false}
                className="inline-flex min-h-11 cursor-pointer items-center rounded-sm text-sm font-medium sm:min-h-6 text-ink underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
              >
                Clear filters
              </Link>
            </section>
          ) : (
            <section
              aria-labelledby="transaction-history-heading"
              className="overflow-hidden rounded-lg border border-line bg-surface"
            >
              <h2 id="transaction-history-heading" className="sr-only">
                Transaction history
              </h2>
              <ul className="divide-y divide-line">
                {history.rows.map((row) =>
                  row.kind === "transaction" ? (
                    <TransactionRow key={rowKey(row)} transaction={row.transaction} />
                  ) : (
                    <TransferRow key={rowKey(row)} transfer={row.transfer} side={row.side} />
                  ),
                )}
              </ul>
            </section>
          )}
          <HistoryPager
            address={address}
            page={history.page}
            pageCount={history.pageCount}
            pageSize={history.pageSize}
            shown={history.rows.length}
            total={history.total}
          />
        </HistoryFilters>
      )}
    </AddTransactionArea>
  );
}
