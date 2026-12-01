import type { TransactionView } from "@/lib/db/transactions";
import type { TransferView } from "@/lib/db/transfers";

// The Transactions list's rows (unit 2.5): transactions and transfers merged, newest first. Each
// transfer becomes one row per side that still has its account, a sent row then a received row (owner's
// answer G). No database code, so it is unit-tested directly. Unit 2.6's history query replaces it. See
// context/feature-specs/2.5-transfers.md, Recent activity for the list.

export type TransferSideName = "sent" | "received";

export type ActivityRow =
  | { kind: "transaction"; transaction: TransactionView }
  | { kind: "transfer"; side: TransferSideName; transfer: TransferView };

export interface RecentActivity {
  rows: ActivityRow[];
  // More rows exist beyond the ones kept.
  hasMore: boolean;
}

interface Keyed {
  row: ActivityRow;
  occurredOn: string;
  createdAt: string;
  // On the same date and entry time: a transfer's sent row, then its received row, then a transaction.
  // A fee is written in its transfer's database transaction, so it has the same entry time and lands
  // right after its transfer's rows.
  order: number;
}

// The rows of one transfer: one per side whose account still exists.
export function transferRows(transfer: TransferView): ActivityRow[] {
  const rows: ActivityRow[] = [];
  if (transfer.sent.account) {
    rows.push({ kind: "transfer", side: "sent", transfer });
  }
  if (transfer.received.account) {
    rows.push({ kind: "transfer", side: "received", transfer });
  }
  return rows;
}

// Newest first: the later date, then the later entry; then sent, received, and a transaction last.
function compare(a: Keyed, b: Keyed): number {
  if (a.occurredOn !== b.occurredOn) {
    return a.occurredOn < b.occurredOn ? 1 : -1;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? 1 : -1;
  }
  return a.order - b.order;
}

export function mergeRecent(
  transactions: { items: TransactionView[]; hasMore: boolean },
  transfers: { items: TransferView[]; hasMore: boolean },
  limit: number,
): RecentActivity {
  const keyed: Keyed[] = [
    ...transactions.items.map((transaction) => ({
      row: { kind: "transaction", transaction } as const,
      occurredOn: transaction.occurredOn,
      createdAt: transaction.createdAt,
      order: 2,
    })),
    ...transfers.items.flatMap((transfer) =>
      transferRows(transfer).map((row, order) => ({
        row,
        occurredOn: transfer.occurredOn,
        createdAt: transfer.createdAt,
        order,
      })),
    ),
  ];
  // Array.prototype.sort is stable, so equal keys keep their query order.
  keyed.sort(compare);
  return {
    rows: keyed.slice(0, limit).map((entry) => entry.row),
    hasMore: transactions.hasMore || transfers.hasMore || keyed.length > limit,
  };
}
