import type { ComponentProps } from "react";

import type { HistoryListPage, TransactionListView } from "@/components/transactions/transaction-list-view";
import type { HistoryRow } from "@/lib/db/history";
import type { TransactionView } from "@/lib/db/transactions";
import type { TransferView } from "@/lib/db/transfers";
import { EMPTY_FILTERS } from "@/lib/validation/history";

// Shared fixtures for the list and transfer render tests (units 2.5 and 2.6). No data access.

export const CASH = { id: "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c", name: "Cash", archived: false, deleted: false };
export const BANK = { id: "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d", name: "BDO debit", archived: false, deleted: false };
export const WALLET = { id: "0c1e9c55-7a0d-4f7f-b5a5-8f51d6f1e0a2", name: "GCash", archived: false, deleted: false };

export function transferView(overrides: Partial<TransferView> = {}): TransferView {
  return {
    id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10",
    sent: { account: CASH, amount: "100.00", currency: "SGD" },
    received: { account: BANK, amount: "100.00", currency: "SGD" },
    fee: null,
    occurredOn: "2026-11-27",
    note: null,
    attachmentCount: 0,
    createdAt: "2026-11-27T10:00:00.000Z",
    ...overrides,
  };
}

export function transactionView(overrides: Partial<TransactionView> = {}): TransactionView {
  return {
    id: "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a",
    type: "expense",
    amount: "45.00",
    currency: "SGD",
    occurredOn: "2026-11-27",
    description: "Groceries",
    category: null,
    tags: [],
    account: CASH,
    transferId: null,
    attachmentCount: 0,
    createdAt: "2026-11-27T09:00:00.000Z",
    ...overrides,
  };
}

// The Transactions list's props for these rows (unit 2.6): one page, no filters, unless overridden.
export function listProps(
  rows: HistoryRow[],
  overrides: Partial<Omit<ComponentProps<typeof TransactionListView>, "history">> & {
    history?: Partial<HistoryListPage>;
  } = {},
): ComponentProps<typeof TransactionListView> {
  const { history, ...rest } = overrides;
  return {
    history: { rows, total: rows.length, page: 1, pageCount: 1, pageSize: 50, ...history },
    totals: null,
    address: EMPTY_FILTERS,
    filtered: false,
    filterLists: { accounts: [], categories: [], tags: [] },
    lists: { categories: [], tagSuggestions: [], accounts: [], preferredCurrency: "SGD" },
    ...rest,
  };
}

// A transfer's rows as the history query gives them: one per side whose account still exists.
export function transferRows(transfer: TransferView): HistoryRow[] {
  const rows: HistoryRow[] = [];
  if (transfer.sent.account) {
    rows.push({ kind: "transfer", side: "sent", transfer });
  }
  if (transfer.received.account) {
    rows.push({ kind: "transfer", side: "received", transfer });
  }
  return rows;
}
