import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { type AccountView, createAccount as createAccountOrRefuse, deleteAccount, setAccountArchived } from "@/lib/db/accounts";
import {
  detachAttachment,
  finishAttachment,
  forgetAttachments,
  getAttachment,
  getPendingAttachment,
  listAttachments,
  listRemovable,
  PENDING_LIFETIME_MS,
  startAttachment,
} from "@/lib/db/attachments";
import { listHistory } from "@/lib/db/history";
import {
  createTransaction as createTransactionOrRefuse,
  deleteTransaction,
  getTransaction,
  type TransactionView,
} from "@/lib/db/transactions";
import { createTransfer as createTransferOrRefuse, deleteTransfer, getTransfer, type TransferView } from "@/lib/db/transfers";
import type { CurrencyCode } from "@/lib/money/currencies";
import type { ReceiptFile, ReceiptParent } from "@/lib/validation/attachment";
import { EMPTY_FILTERS } from "@/lib/validation/history";

// Receipts' metadata on CI's throwaway Postgres (unit 2.7): a receipt's life (start, finish, detach,
// forget), the limit of 5, no receipts on a fee, the three delete paths, the 3-hour rules, the
// cross-user test (success criterion 9), and the table's own guards in raw SQL (pg). The files
// themselves are in Storage, which CI can't reach; Playwright covers them locally. Fresh random user IDs
// keep it independent of other runs. See context/feature-specs/phase-2/2.7-receipt-attachments.md, Tests.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

const PNG: ReceiptFile = { name: "receipt.png", contentType: "image/png", sizeBytes: 2048 };
const PDF: ReceiptFile = { name: "invoice.pdf", contentType: "application/pdf", sizeBytes: 4096 };

async function createAccount(userId: string, name: string, currency: CurrencyCode = "SGD"): Promise<AccountView> {
  const result = await createAccountOrRefuse(userId, { name, kind: "bank", currency, openingBalance: "0" });
  if ("error" in result) {
    throw new Error(`The account was refused: ${result.error}.`);
  }
  return result;
}

async function expense(userId: string, account: AccountView): Promise<TransactionView> {
  const result = await createTransactionOrRefuse(userId, {
    type: "expense",
    amount: "10.00",
    currency: "SGD",
    occurredOn: "2026-11-20",
    description: "Lunch",
    accountId: account.id,
    categoryId: null,
    tags: [],
  });
  if ("error" in result) {
    throw new Error(`A link was refused: ${result.error}.`);
  }
  return result;
}

async function transfer(userId: string, from: AccountView, to: AccountView, fee: string | null = null): Promise<TransferView> {
  const result = await createTransferOrRefuse(userId, {
    fromAccountId: from.id,
    toAccountId: to.id,
    fromCurrency: "SGD",
    toCurrency: "SGD",
    amount: "30.00",
    toAmount: "30.00",
    fee,
    occurredOn: "2026-11-27",
    note: null,
  });
  if ("error" in result) {
    throw new Error(`A side was refused: ${result.error}.`);
  }
  return result;
}

// A started and finished receipt; its ID.
async function addReceipt(userId: string, parent: ReceiptParent, file: ReceiptFile = PNG): Promise<string> {
  const started = await startAttachment(userId, parent, file);
  if (typeof started === "string") {
    throw new Error(`The receipt was refused: ${started}.`);
  }
  expect(await finishAttachment(userId, started.id, file.sizeBytes)).toBe("done");
  return started.id;
}

async function attachmentRow(id: string) {
  const result = await client.query<{ transaction_id: string | null; transfer_id: string | null; uploaded: boolean }>(
    `select transaction_id::text, transfer_id::text, uploaded_at is not null as uploaded from attachments where id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

// Moves a row's created_at back, as if it were started this long ago.
async function age(id: string, ms: number): Promise<void> {
  await client.query(`update attachments set created_at = now() - make_interval(secs => $2) where id = $1`, [id, ms / 1000]);
}

async function setup() {
  const userId = randomUUID();
  const cash = await createAccount(userId, "Cash");
  const bank = await createAccount(userId, "Bank");
  return { userId, cash, bank };
}

describe("a receipt's life", () => {
  test("on a transaction: start, finish, list, read, count, detach", async () => {
    const { userId, cash } = await setup();
    const spent = await expense(userId, cash);
    const parent: ReceiptParent = { kind: "transaction", id: spent.id };

    const started = await startAttachment(userId, parent, PNG);
    if (typeof started === "string") {
      throw new Error(started);
    }
    // Pending: not listed, not openable, not counted.
    expect(await listAttachments(userId, parent)).toEqual([]);
    expect(await getAttachment(userId, started.id)).toBeNull();
    expect(await getPendingAttachment(userId, started.id)).toEqual({ id: started.id, ...PNG });
    expect((await getTransaction(userId, spent.id))?.attachmentCount).toBe(0);

    // Finished with the stored file's real size.
    expect(await finishAttachment(userId, started.id, 1999)).toBe("done");
    const view = { id: started.id, name: "receipt.png", contentType: "image/png", sizeBytes: 1999 };
    expect(await listAttachments(userId, parent)).toEqual([view]);
    expect(await getAttachment(userId, started.id)).toEqual(view);
    expect(await getPendingAttachment(userId, started.id)).toBeNull();
    expect(await finishAttachment(userId, started.id, 1999)).toBe("missing");
    expect((await getTransaction(userId, spent.id))?.attachmentCount).toBe(1);

    // Detached: gone from the entry, removable at once.
    expect(await detachAttachment(userId, started.id)).toBe(true);
    expect(await detachAttachment(userId, started.id)).toBe(false);
    expect(await listAttachments(userId, parent)).toEqual([]);
    expect(await getAttachment(userId, started.id)).toBeNull();
    expect(await listRemovable(userId)).toEqual([{ id: started.id, contentType: "image/png" }]);
    await forgetAttachments(userId, [started.id]);
    expect(await attachmentRow(started.id)).toBeNull();
  });

  test("on a transfer, oldest first; both history rows count it; a fee has none", async () => {
    const { userId, cash, bank } = await setup();
    const moved = await transfer(userId, cash, bank, "1.00");
    const parent: ReceiptParent = { kind: "transfer", id: moved.id };
    const first = await addReceipt(userId, parent, PDF);
    const second = await addReceipt(userId, parent, PNG);
    expect((await listAttachments(userId, parent)).map((receipt) => receipt.id)).toEqual([first, second]);
    expect((await getTransfer(userId, moved.id))?.attachmentCount).toBe(2);

    const history = await listHistory(userId, EMPTY_FILTERS, 1);
    const counts = history.rows.map((row) =>
      row.kind === "transfer" ? row.transfer.attachmentCount : row.transaction.attachmentCount,
    );
    // The sent row, the received row and the fee's row.
    expect(counts).toEqual([2, 2, 0]);

    // The fee is refused as missing.
    const feeId = moved.fee?.transactionId as string;
    expect(await startAttachment(userId, { kind: "transaction", id: feeId }, PNG)).toBe("missing");
  });

  test("a missing entry, or the wrong kind of entry, is refused as missing", async () => {
    const { userId, cash, bank } = await setup();
    const spent = await expense(userId, cash);
    const moved = await transfer(userId, cash, bank);
    expect(await startAttachment(userId, { kind: "transaction", id: randomUUID() }, PNG)).toBe("missing");
    expect(await startAttachment(userId, { kind: "transfer", id: spent.id }, PNG)).toBe("missing");
    expect(await startAttachment(userId, { kind: "transaction", id: moved.id }, PNG)).toBe("missing");
  });

  test("at most 5 finished receipts per entry, counted again when finishing", async () => {
    const { userId, cash } = await setup();
    const spent = await expense(userId, cash);
    const parent: ReceiptParent = { kind: "transaction", id: spent.id };
    for (let index = 0; index < 4; index++) {
      await addReceipt(userId, parent);
    }
    // Two uploads start while there are 4; the first to finish makes 5, the second is refused.
    const a = await startAttachment(userId, parent, PNG);
    const b = await startAttachment(userId, parent, PNG);
    if (typeof a === "string" || typeof b === "string") {
      throw new Error("refused");
    }
    expect(await finishAttachment(userId, a.id, 100)).toBe("done");
    expect(await finishAttachment(userId, b.id, 100)).toBe("full");
    expect(await startAttachment(userId, parent, PNG)).toBe("full");
    expect((await getTransaction(userId, spent.id))?.attachmentCount).toBe(5);

    // Removing one makes room again.
    expect(await detachAttachment(userId, a.id)).toBe(true);
    expect(typeof (await startAttachment(userId, parent, PNG))).toBe("object");
  });
});

describe("deleting entries detaches their receipts and is never blocked", () => {
  test("a transaction", async () => {
    const { userId, cash } = await setup();
    const spent = await expense(userId, cash);
    const finished = await addReceipt(userId, { kind: "transaction", id: spent.id });
    const pending = await startAttachment(userId, { kind: "transaction", id: spent.id }, PDF);
    expect(await deleteTransaction(userId, spent.id)).toBe(true);
    expect(await attachmentRow(finished)).toEqual({ transaction_id: null, transfer_id: null, uploaded: true });
    if (typeof pending !== "string") {
      expect(await attachmentRow(pending.id)).toEqual({ transaction_id: null, transfer_id: null, uploaded: false });
    }
    // The finished one is removable now; the unfinished one waits out its upload URL.
    expect((await listRemovable(userId)).map((row) => row.id)).toEqual([finished]);
  });

  test("a transfer", async () => {
    const { userId, cash, bank } = await setup();
    const moved = await transfer(userId, cash, bank, "2.00");
    const receipt = await addReceipt(userId, { kind: "transfer", id: moved.id });
    expect(await deleteTransfer(userId, moved.id)).toBe(true);
    expect(await attachmentRow(receipt)).toEqual({ transaction_id: null, transfer_id: null, uploaded: true });
  });

  test("an account with its history: its entries' receipts go; a transfer that keeps its other side keeps them", async () => {
    const { userId, cash, bank } = await setup();
    const gone = await createAccount(userId, "Gone");
    const own = await expense(userId, gone);
    const kept = await transfer(userId, gone, bank);
    const elsewhere = await expense(userId, cash);
    const ownReceipt = await addReceipt(userId, { kind: "transaction", id: own.id });
    const keptReceipt = await addReceipt(userId, { kind: "transfer", id: kept.id });
    const elsewhereReceipt = await addReceipt(userId, { kind: "transaction", id: elsewhere.id });

    expect(await setAccountArchived(userId, gone.id, true)).toBe(true);
    expect(await deleteAccount(userId, gone.id, { deleteHistory: true, confirmName: "Gone" })).toBe("deleted");

    expect(await attachmentRow(ownReceipt)).toMatchObject({ transaction_id: null, transfer_id: null });
    expect(await attachmentRow(keptReceipt)).toMatchObject({ transfer_id: kept.id });
    expect(await attachmentRow(elsewhereReceipt)).toMatchObject({ transaction_id: elsewhere.id });

    // The kept transfer loses its other side too: then it goes, and its receipt is detached.
    expect(await setAccountArchived(userId, bank.id, true)).toBe(true);
    expect(await deleteAccount(userId, bank.id, { deleteHistory: true, confirmName: "Bank" })).toBe("deleted");
    expect(await getTransfer(userId, kept.id)).toBeNull();
    expect(await attachmentRow(keptReceipt)).toMatchObject({ transaction_id: null, transfer_id: null });
  });
});

describe("the 3-hour rules", () => {
  test("an unfinished receipt is removable only after 3 hours, and can't be finished then", async () => {
    const { userId, cash } = await setup();
    const spent = await expense(userId, cash);
    const started = await startAttachment(userId, { kind: "transaction", id: spent.id }, PNG);
    if (typeof started === "string") {
      throw new Error(started);
    }
    await age(started.id, PENDING_LIFETIME_MS - 60_000);
    expect(await listRemovable(userId)).toEqual([]);
    expect(await getPendingAttachment(userId, started.id)).not.toBeNull();

    await age(started.id, PENDING_LIFETIME_MS + 60_000);
    expect(await getPendingAttachment(userId, started.id)).toBeNull();
    expect(await finishAttachment(userId, started.id, 100)).toBe("missing");
    expect(await listRemovable(userId)).toEqual([{ id: started.id, contentType: "image/png" }]);
  });

  test("forgetting skips a row that is no longer removable", async () => {
    const { userId, cash } = await setup();
    const spent = await expense(userId, cash);
    const receipt = await addReceipt(userId, { kind: "transaction", id: spent.id });
    // Still attached and finished: never removable, so never forgotten.
    await forgetAttachments(userId, [receipt]);
    expect(await attachmentRow(receipt)).not.toBeNull();
  });
});

describe("one user never sees, adds to, finishes or removes another user's receipts", () => {
  test("user B against user A's transaction, transfer and receipts", async () => {
    const a = await setup();
    const spent = await expense(a.userId, a.cash);
    const moved = await transfer(a.userId, a.cash, a.bank);
    const onTransaction = await addReceipt(a.userId, { kind: "transaction", id: spent.id });
    const onTransfer = await addReceipt(a.userId, { kind: "transfer", id: moved.id });
    const pending = await startAttachment(a.userId, { kind: "transaction", id: spent.id }, PDF);
    if (typeof pending === "string") {
      throw new Error(pending);
    }
    const detached = await addReceipt(a.userId, { kind: "transaction", id: spent.id });
    expect(await detachAttachment(a.userId, detached)).toBe(true);

    const b = randomUUID();
    expect(await listAttachments(b, { kind: "transaction", id: spent.id })).toEqual([]);
    expect(await listAttachments(b, { kind: "transfer", id: moved.id })).toEqual([]);
    expect(await getAttachment(b, onTransaction)).toBeNull();
    expect(await getAttachment(b, onTransfer)).toBeNull();
    expect(await startAttachment(b, { kind: "transaction", id: spent.id }, PNG)).toBe("missing");
    expect(await startAttachment(b, { kind: "transfer", id: moved.id }, PNG)).toBe("missing");
    expect(await getPendingAttachment(b, pending.id)).toBeNull();
    expect(await finishAttachment(b, pending.id, 100)).toBe("missing");
    expect(await detachAttachment(b, onTransaction)).toBe(false);
    expect(await detachAttachment(b, onTransfer)).toBe(false);
    expect(await listRemovable(b)).toEqual([]);
    await forgetAttachments(b, [detached]);

    // A's are untouched.
    expect(await attachmentRow(onTransaction)).toMatchObject({ transaction_id: spent.id, uploaded: true });
    expect(await attachmentRow(onTransfer)).toMatchObject({ transfer_id: moved.id, uploaded: true });
    expect(await attachmentRow(pending.id)).toMatchObject({ uploaded: false });
    expect(await attachmentRow(detached)).not.toBeNull();
    expect(await listRemovable(a.userId)).toEqual([{ id: detached, contentType: "image/png" }]);
  });
});

describe("the table's own guards", () => {
  async function insert(values: Record<string, unknown>): Promise<string | null> {
    const row = {
      user_id: randomUUID(),
      name: "r.png",
      content_type: "image/png",
      size_bytes: 10,
      ...values,
    };
    const columns = Object.keys(row);
    try {
      await client.query(
        `insert into attachments (${columns.join(", ")}) values (${columns.map((_, index) => `$${index + 1}`).join(", ")})`,
        Object.values(row),
      );
      return null;
    } catch (error) {
      return (error as { constraint?: string }).constraint ?? "error";
    }
  }

  test("RLS is on, with no policies", async () => {
    const result = await client.query<{ rls: boolean; policies: number }>(
      `select c.relrowsecurity as rls,
              (select count(*)::int from pg_policies p where p.tablename = 'attachments') as policies
       from pg_class c where c.relname = 'attachments'`,
    );
    expect(result.rows[0]).toEqual({ rls: true, policies: 0 });
  });

  test("checks: one parent, a name, the four types, 1 byte to 5 MB", async () => {
    const { userId, cash, bank } = await setup();
    const spent = await expense(userId, cash);
    const moved = await transfer(userId, cash, bank);
    expect(await insert({ user_id: userId, transaction_id: spent.id, transfer_id: moved.id })).toBe("attachments_one_parent");
    expect(await insert({ name: "   " })).toBe("attachments_name_not_blank");
    expect(await insert({ content_type: "image/svg+xml" })).toBe("attachments_content_type_allowed");
    expect(await insert({ content_type: "text/html" })).toBe("attachments_content_type_allowed");
    expect(await insert({ size_bytes: 0 })).toBe("attachments_size_bytes_range");
    expect(await insert({ size_bytes: 5_242_881 })).toBe("attachments_size_bytes_range");
    expect(await insert({ size_bytes: 5_242_880 })).toBeNull();
    expect(await insert({})).toBeNull();
  });

  test("the composite keys: only the same user's transaction or transfer", async () => {
    const { userId, cash, bank } = await setup();
    const spent = await expense(userId, cash);
    const moved = await transfer(userId, cash, bank);
    expect(await insert({ transaction_id: spent.id })).toBe("attachments_transaction_id_user_id_fkey");
    expect(await insert({ transfer_id: moved.id })).toBe("attachments_transfer_id_user_id_fkey");
    expect(await insert({ user_id: userId, transaction_id: spent.id })).toBeNull();
    expect(await insert({ user_id: userId, transfer_id: moved.id })).toBeNull();
  });

  test("an attached receipt blocks a raw delete of its entry (Restrict)", async () => {
    const { userId, cash } = await setup();
    const spent = await expense(userId, cash);
    await addReceipt(userId, { kind: "transaction", id: spent.id });
    await expect(client.query(`delete from transactions where id = $1`, [spent.id])).rejects.toMatchObject({
      constraint: "attachments_transaction_id_user_id_fkey",
    });
  });
});
