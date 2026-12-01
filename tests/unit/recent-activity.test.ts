import { describe, expect, test } from "vitest";

import { type ActivityRow, mergeRecent, transferRows } from "@/lib/activity/recent";

import { BANK, transactionView, transferView } from "./transfer-fixtures";

// The Transactions list's merge (unit 2.5): transactions and transfer sides, newest first, two rows per
// transfer (owner's answer G). See context/feature-specs/2.5-transfers.md, Recent activity for the list.

function keys(rows: ActivityRow[]): string[] {
  return rows.map((row) => (row.kind === "transaction" ? row.transaction.id : `${row.transfer.id}:${row.side}`));
}

describe("transferRows", () => {
  test("two rows, sent then received", () => {
    const transfer = transferView();
    expect(transferRows(transfer)).toEqual([
      { kind: "transfer", side: "sent", transfer },
      { kind: "transfer", side: "received", transfer },
    ]);
  });

  test("one row when a side's account was deleted with its history", () => {
    const sentOnly = transferView({ received: { account: null, amount: "100.00", currency: "SGD" } });
    expect(transferRows(sentOnly).map((row) => row.kind === "transfer" && row.side)).toEqual(["sent"]);
    const receivedOnly = transferView({ sent: { account: null, amount: "100.00", currency: "SGD" } });
    expect(transferRows(receivedOnly).map((row) => row.kind === "transfer" && row.side)).toEqual(["received"]);
  });

  test("a deleted (F1) account keeps its row", () => {
    const transfer = transferView({ received: { account: { ...BANK, deleted: true }, amount: "1.00", currency: "SGD" } });
    expect(transferRows(transfer)).toHaveLength(2);
  });
});

describe("mergeRecent", () => {
  const t1 = transactionView({ id: "t1", occurredOn: "2026-11-27", createdAt: "2026-11-27T09:00:00.000Z" });
  const t2 = transactionView({ id: "t2", occurredOn: "2026-11-25", createdAt: "2026-11-28T09:00:00.000Z" });
  const x1 = transferView({ id: "x1", occurredOn: "2026-11-27", createdAt: "2026-11-27T10:00:00.000Z" });
  const x2 = transferView({ id: "x2", occurredOn: "2026-11-26", createdAt: "2026-11-26T10:00:00.000Z" });

  test("by date, then entry time, newest first, a transfer's sent row before its received row", () => {
    const merged = mergeRecent({ items: [t1, t2], hasMore: false }, { items: [x1, x2], hasMore: false }, 50);
    expect(keys(merged.rows)).toEqual(["x1:sent", "x1:received", "t1", "x2:sent", "x2:received", "t2"]);
    expect(merged.hasMore).toBe(false);
  });

  test("keeps the limit in rows, even when that splits a transfer, and then reports more", () => {
    const merged = mergeRecent({ items: [t1, t2], hasMore: false }, { items: [x1, x2], hasMore: false }, 4);
    expect(keys(merged.rows)).toEqual(["x1:sent", "x1:received", "t1", "x2:sent"]);
    expect(merged.hasMore).toBe(true);
  });

  test("a fee, entered with its transfer, follows that transfer's rows", () => {
    const at = "2026-11-27T10:00:00.000Z";
    const fee = transactionView({ id: "fee", occurredOn: "2026-11-27", createdAt: at, transferId: "x1" });
    const merged = mergeRecent({ items: [fee], hasMore: false }, { items: [x1], hasMore: false }, 50);
    expect(keys(merged.rows)).toEqual(["x1:sent", "x1:received", "fee"]);
  });

  test("reports more when either list had more", () => {
    expect(mergeRecent({ items: [t1], hasMore: true }, { items: [], hasMore: false }, 50).hasMore).toBe(true);
    expect(mergeRecent({ items: [], hasMore: false }, { items: [x1], hasMore: true }, 50).hasMore).toBe(true);
  });

  test("an empty list is empty", () => {
    expect(mergeRecent({ items: [], hasMore: false }, { items: [], hasMore: false }, 50)).toEqual({
      rows: [],
      hasMore: false,
    });
  });
});
