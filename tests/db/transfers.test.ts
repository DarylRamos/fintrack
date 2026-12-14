import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import {
  type AccountView,
  createAccount as createAccountOrRefuse,
  deleteAccount,
  getAccount,
  listAccounts,
  setAccountArchived,
  updateAccount,
} from "@/lib/db/accounts";
import { listHistory } from "@/lib/db/history";
import {
  createTransaction as createTransactionOrRefuse,
  deleteTransaction,
  getTransaction,
  getTransactionViews,
  type TransactionView,
  updateTransaction,
} from "@/lib/db/transactions";
import {
  createTransfer as createOrRefuse,
  deleteTransfer,
  getTransfer,
  getTransferViews,
  type TransferView,
  updateTransfer,
} from "@/lib/db/transfers";
import type { CurrencyCode } from "@/lib/money/currencies";
import type { AccountValues } from "@/lib/validation/account";
import { EMPTY_FILTERS } from "@/lib/validation/history";
import type { TransactionValues } from "@/lib/validation/transaction";
import type { TransferValues } from "@/lib/validation/transfer";

import { insertAccount } from "./fixtures";

// Transfers on CI's throwaway Postgres (unit 2.5): the data layer, balances, deleting an account with or
// without its history, the cross-user test (success criterion 9), and the database's own guards in raw
// SQL (pg). Fresh random user IDs keep it independent of other runs. See
// context/feature-specs/phase-2/2.5-transfers.md, Tests.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function createAccount(
  userId: string,
  name: string,
  currency: CurrencyCode = "SGD",
  openingBalance = "0",
): Promise<AccountView> {
  const input: AccountValues = { name, kind: "bank", currency, openingBalance };
  const result = await createAccountOrRefuse(userId, input);
  if ("error" in result) {
    throw new Error(`The account was refused: ${result.error}.`);
  }
  return result;
}

function transfer(from: AccountView, to: AccountView, overrides: Partial<TransferValues> = {}): TransferValues {
  return {
    fromAccountId: from.id,
    toAccountId: to.id,
    fromCurrency: from.currency as CurrencyCode,
    toCurrency: to.currency as CurrencyCode,
    amount: "30.25",
    toAmount: "30.25",
    fee: null,
    occurredOn: "2026-11-27",
    note: null,
    ...overrides,
  };
}

async function createTransfer(userId: string, input: TransferValues): Promise<TransferView> {
  const result = await createOrRefuse(userId, input);
  if ("error" in result) {
    throw new Error(`A side was refused: ${result.error}.`);
  }
  return result;
}

function expense(accountId: string, overrides: Partial<TransactionValues> = {}): TransactionValues {
  return {
    type: "expense",
    amount: "10.00",
    currency: "SGD",
    occurredOn: "2026-11-20",
    description: "Lunch",
    accountId,
    categoryId: null,
    tags: [],
    ...overrides,
  };
}

async function createTransaction(userId: string, input: TransactionValues): Promise<TransactionView> {
  const result = await createTransactionOrRefuse(userId, input);
  if ("error" in result) {
    throw new Error(`A link was refused: ${result.error}.`);
  }
  return result;
}

async function balance(userId: string, id: string): Promise<string | null> {
  return (await getAccount(userId, id))?.balance ?? null;
}

async function balances(userId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await listAccounts(userId)).map((account) => [account.id, account.balance]));
}

async function countRows(table: "accounts" | "transactions" | "transfers", userId: string): Promise<number> {
  const result = await client.query<{ n: number }>(`select count(*)::int as n from ${table} where user_id = $1`, [userId]);
  return result.rows[0].n;
}

function side(account: AccountView, amount: string) {
  return {
    account: { id: account.id, name: account.name, archived: false, deleted: false },
    amount,
    currency: account.currency,
  };
}

describe("create, read, edit and delete", () => {
  test("a transfer in one currency, with a fee that is an expense on From", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A", "SGD", "100.00");
    const b = await createAccount(userId, "B");
    const created = await createTransfer(userId, transfer(a, b, { fee: "1.00", note: "Top-up" }));
    expect(created).toEqual({
      id: expect.any(String),
      sent: side(a, "30.25"),
      received: side(b, "30.25"),
      fee: { transactionId: expect.any(String), amount: "1.00" },
      occurredOn: "2026-11-27",
      note: "Top-up",
      attachmentCount: 0,
      createdAt: expect.any(String),
    });
    expect(await getTransfer(userId, created.id)).toEqual(created);

    const fee = await getTransaction(userId, created.fee!.transactionId);
    expect(fee).toMatchObject({
      type: "expense",
      amount: "1.00",
      currency: "SGD",
      occurredOn: "2026-11-27",
      description: "Transfer fee",
      category: null,
      tags: [],
      account: { id: a.id },
      transferId: created.id,
    });

    // Opening 100.00 − 30.25 sent − 1.00 fee; 0 + 30.25 received.
    expect(await balance(userId, a.id)).toBe("68.75");
    expect(await balance(userId, b.id)).toBe("30.25");
    expect(await getAccount(userId, a.id)).toMatchObject({ transactionCount: 1, transferCount: 1 });
    expect(await getAccount(userId, b.id)).toMatchObject({ transactionCount: 0, transferCount: 1 });
  });

  test("across currencies each side moves by its own amount, JPY with no decimals", async () => {
    const userId = randomUUID();
    const sgd = await createAccount(userId, "SGD account", "SGD", "500.00");
    const yen = await createAccount(userId, "Yen", "JPY");
    const created = await createTransfer(userId, transfer(sgd, yen, { amount: "100.00", toAmount: "11250" }));
    expect(created.received).toEqual(side(yen, "11250"));
    expect(await balance(userId, sgd.id)).toBe("400.00");
    expect(await balance(userId, yen.id)).toBe("11250");
  });

  test("editing changes both sides and adds, changes or removes the fee; balances follow", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A", "SGD", "100.00");
    const b = await createAccount(userId, "B");
    const c = await createAccount(userId, "C");
    const created = await createTransfer(userId, transfer(a, b));

    const withFee = await updateTransfer(userId, created.id, transfer(a, b, { amount: "25.00", toAmount: "25.00", fee: "0.50" }));
    expect(withFee).toMatchObject({ sent: side(a, "25.00"), fee: { amount: "0.50" } });
    expect(await balance(userId, a.id)).toBe("74.50");
    expect(await balance(userId, b.id)).toBe("25.00");

    // Moving the From side moves the fee with it.
    const moved = await updateTransfer(userId, created.id, transfer(c, b, { amount: "25.00", toAmount: "25.00", fee: "2.00" }));
    expect(moved).toMatchObject({ sent: side(c, "25.00"), fee: { amount: "2.00" } });
    expect(await balance(userId, a.id)).toBe("100.00");
    expect(await balance(userId, c.id)).toBe("-27.00");
    expect(await countRows("transactions", userId)).toBe(1);

    const noFee = await updateTransfer(userId, created.id, transfer(c, b, { amount: "25.00", toAmount: "25.00" }));
    expect(noFee).toMatchObject({ fee: null });
    expect(await countRows("transactions", userId)).toBe(0);
    expect(await balance(userId, c.id)).toBe("-25.00");
  });

  test("deleting a transfer deletes both sides and its fee, and every balance goes back (owner's answer H)", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A", "SGD", "100.00");
    const yen = await createAccount(userId, "Yen", "JPY", "1000");
    const before = await balances(userId);
    const created = await createTransfer(userId, transfer(a, yen, { amount: "10.00", toAmount: "1125", fee: "0.75" }));
    expect(await balances(userId)).not.toEqual(before);

    expect(await deleteTransfer(userId, created.id)).toBe(true);
    expect(await getTransfer(userId, created.id)).toBeNull();
    expect(await getTransaction(userId, created.fee!.transactionId)).toBeNull();
    expect(await countRows("transfers", userId)).toBe(0);
    expect(await countRows("transactions", userId)).toBe(0);
    expect(await balances(userId)).toEqual(before);
    expect(await deleteTransfer(userId, created.id)).toBe(false);
  });

  test("a fee can't be edited or deleted on its own", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A");
    const b = await createAccount(userId, "B");
    const created = await createTransfer(userId, transfer(a, b, { fee: "1.00" }));
    const feeId = created.fee!.transactionId;
    expect(await updateTransaction(userId, feeId, expense(a.id))).toBeNull();
    expect(await deleteTransaction(userId, feeId)).toBe(false);
    expect(await getTransfer(userId, created.id)).toEqual(created);
  });

  test("getTransferViews reads the user's transfers by ID (unit 2.6; the history orders them)", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A");
    const b = await createAccount(userId, "B");
    const first = await createTransfer(userId, transfer(a, b));
    const second = await createTransfer(userId, transfer(b, a));
    const views = await getTransferViews(userId, [second.id, first.id, randomUUID()]);
    expect(views.map((view) => view.id).sort()).toEqual([first.id, second.id].sort());
    expect(views.find((view) => view.id === first.id)).toEqual(first);
    expect(await getTransferViews(userId, [])).toEqual([]);
  });
});

describe("refusals", () => {
  test("an account in the wrong currency is refused on its own side, and nothing is written", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A");
    const b = await createAccount(userId, "B");
    const yen = await createAccount(userId, "Yen", "JPY");
    expect(await createOrRefuse(userId, transfer(a, b, { toAccountId: yen.id }))).toEqual({ error: "to" });
    expect(await createOrRefuse(userId, transfer(a, b, { fromAccountId: yen.id }))).toEqual({ error: "from" });
    expect(await createOrRefuse(userId, transfer(a, b, { toAccountId: randomUUID() }))).toEqual({ error: "to" });
    expect(await countRows("transfers", userId)).toBe(0);

    const created = await createTransfer(userId, transfer(a, b));
    expect(await updateTransfer(userId, created.id, transfer(a, b, { toAccountId: yen.id }))).toEqual({ error: "to" });
    expect(await getTransfer(userId, created.id)).toEqual(created);
    expect(await updateTransfer(userId, randomUUID(), transfer(a, b))).toBeNull();
  });

  test("an account used only by a transfer can't change currency, nor be deleted while active", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A");
    const b = await createAccount(userId, "B");
    await createTransfer(userId, transfer(a, b));
    const values: AccountValues = { name: "B", kind: "bank", currency: "USD", openingBalance: "0.00" };
    expect(await updateAccount(userId, b.id, values)).toEqual({ error: "currency-in-use" });
    expect(await deleteAccount(userId, b.id, { deleteHistory: true, confirmName: "B" })).toBe("in-use");
    expect(await deleteAccount(userId, b.id, { deleteHistory: false, confirmName: "B" })).toBe("in-use");
    expect(await balance(userId, b.id)).toBe("30.25");
  });
});

describe("deleting an account (owner's answers F, F1, F2 and F4)", () => {
  test("unchecked: needs the name, then hides the account and keeps its history; no balance changes", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "Old wallet", "SGD", "50.00");
    const b = await createAccount(userId, "Bank", "SGD", "10.00");
    const t = await createTransfer(userId, transfer(a, b, { fee: "1.00" }));
    const spent = await createTransaction(userId, expense(a.id));
    await setAccountArchived(userId, a.id, true);
    const before = await balance(userId, b.id);

    for (const confirmName of [null, "", "Bank"]) {
      expect(await deleteAccount(userId, a.id, { deleteHistory: false, confirmName })).toBe("confirm");
    }
    expect(await getAccount(userId, a.id)).not.toBeNull();

    expect(await deleteAccount(userId, a.id, { deleteHistory: false, confirmName: " old WALLET " })).toBe("deleted");
    expect(await getAccount(userId, a.id)).toBeNull();
    expect((await listAccounts(userId)).map((item) => item.id)).toEqual([b.id]);
    expect(await countRows("accounts", userId)).toBe(2);

    // Its entries stay, marked deleted.
    const deletedSide = { id: a.id, name: "Old wallet", archived: true, deleted: true };
    expect(await getTransfer(userId, t.id)).toMatchObject({ sent: { account: deletedSide }, fee: t.fee });
    expect(await getTransaction(userId, spent.id)).toMatchObject({ account: deletedSide });
    expect(await balance(userId, b.id)).toBe(before);

    // A deleted account can't be edited, archived or deleted again; its name can be used again.
    const values: AccountValues = { name: "Renamed", kind: "bank", currency: "SGD", openingBalance: "0.00" };
    expect(await updateAccount(userId, a.id, values)).toBeNull();
    expect(await setAccountArchived(userId, a.id, false)).toBe(false);
    expect(await setAccountArchived(userId, a.id, true)).toBe(false);
    expect(await deleteAccount(userId, a.id, { deleteHistory: true, confirmName: "Old wallet" })).toBe("missing");
    const reused = await createAccount(userId, "old wallet");
    expect(reused.name).toBe("old wallet");

    // The transfer that uses it can still be edited and keeps it.
    const edited = await updateTransfer(userId, t.id, transfer(a, b, { amount: "5.00", toAmount: "5.00" }));
    expect(edited).toMatchObject({ sent: { account: deletedSide, amount: "5.00" } });
  });

  test("checked: only the account's own entries go, sent or received; every other balance stays", async () => {
    const userId = randomUUID();
    const gone = await createAccount(userId, "Gone", "SGD", "100.00");
    const bank = await createAccount(userId, "Bank", "SGD", "20.00");
    const card = await createAccount(userId, "Card", "SGD", "-50.00");
    const unrelated = await createAccount(userId, "Unrelated", "SGD", "5.00");

    const sent = await createTransfer(userId, transfer(gone, bank, { fee: "1.00" }));
    const received = await createTransfer(userId, transfer(card, gone, { amount: "7.00", toAmount: "7.00", fee: "0.25" }));
    const own = await createTransaction(userId, expense(gone.id));
    const other = await createTransaction(userId, expense(unrelated.id));
    const between = await createTransfer(userId, transfer(bank, unrelated, { amount: "3.00", toAmount: "3.00" }));
    await setAccountArchived(userId, gone.id, true);

    const before = await balances(userId);
    expect(await deleteAccount(userId, gone.id, { deleteHistory: true, confirmName: "wrong" })).toBe("confirm");
    expect(await balances(userId)).toEqual(before);

    expect(await deleteAccount(userId, gone.id, { deleteHistory: true, confirmName: "gone" })).toBe("deleted");
    const after = await balances(userId);
    delete before[gone.id];
    expect(after).toEqual(before);
    expect(await countRows("accounts", userId)).toBe(3);

    // Its own income, expenses and fees are gone.
    expect(await getTransaction(userId, own.id)).toBeNull();
    expect(await getTransaction(userId, sent.fee!.transactionId)).toBeNull();
    // Its sides are gone; the other sides stay, with their amounts and the fee on the other account.
    expect(await getTransfer(userId, sent.id)).toMatchObject({ sent: { account: null, amount: "30.25" }, received: sent.received, fee: null });
    expect(await getTransfer(userId, received.id)).toMatchObject({ sent: received.sent, received: { account: null }, fee: received.fee });
    expect(await getTransaction(userId, received.fee!.transactionId)).not.toBeNull();
    // Unrelated entries stay.
    expect(await getTransaction(userId, other.id)).toEqual(other);
    expect(await getTransfer(userId, between.id)).toEqual(between);
  });

  test("a transfer between two accounts both deleted with their history is gone", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A");
    const b = await createAccount(userId, "B");
    const t = await createTransfer(userId, transfer(a, b, { fee: "1.00" }));
    await setAccountArchived(userId, a.id, true);
    await setAccountArchived(userId, b.id, true);
    expect(await deleteAccount(userId, b.id, { deleteHistory: true, confirmName: "B" })).toBe("deleted");
    expect(await getTransfer(userId, t.id)).toMatchObject({ received: { account: null } });
    expect(await deleteAccount(userId, a.id, { deleteHistory: true, confirmName: "A" })).toBe("deleted");
    expect(await getTransfer(userId, t.id)).toBeNull();
    expect(await countRows("transfers", userId)).toBe(0);
    expect(await countRows("transactions", userId)).toBe(0);
    expect(await countRows("accounts", userId)).toBe(0);
  });

  test("a transfer with a missing side can't be edited, but can be deleted, which moves the remaining balance", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A", "SGD", "100.00");
    const b = await createAccount(userId, "B");
    const t = await createTransfer(userId, transfer(a, b));
    await setAccountArchived(userId, b.id, true);
    await deleteAccount(userId, b.id, { deleteHistory: true, confirmName: "B" });
    expect(await balance(userId, a.id)).toBe("69.75");

    expect(await updateTransfer(userId, t.id, transfer(a, a))).toBe("incomplete");
    expect(await getTransfer(userId, t.id)).toMatchObject({ sent: side(a, "30.25"), received: { account: null } });
    expect(await deleteTransfer(userId, t.id)).toBe(true);
    expect(await balance(userId, a.id)).toBe("100.00");
  });
});

describe("one user never sees, changes or deletes another user's transfers", () => {
  test("user B can't reach user A's transfer, fee or accounts", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const a1 = await createAccount(userA, "A1", "SGD", "100.00");
    const a2 = await createAccount(userA, "A2");
    const b1 = await createAccount(userB, "B1");
    const b2 = await createAccount(userB, "B2");
    const mine = await createTransfer(userA, transfer(a1, a2, { fee: "1.00", note: "A's note" }));

    expect(await getTransfer(userB, mine.id)).toBeNull();
    expect(await getTransferViews(userB, [mine.id])).toEqual([]);
    expect((await listHistory(userB, EMPTY_FILTERS, 1)).rows).toEqual([]);
    expect(await updateTransfer(userB, mine.id, transfer(b1, b2))).toBeNull();
    expect(await deleteTransfer(userB, mine.id)).toBe(false);
    expect(await getTransaction(userB, mine.fee!.transactionId)).toBeNull();
    expect(await deleteTransaction(userB, mine.fee!.transactionId)).toBe(false);
    expect(await getTransactionViews(userB, [mine.fee!.transactionId])).toEqual([]);

    // B can't make a transfer from or to A's account.
    expect(await createOrRefuse(userB, transfer(b1, a2))).toEqual({ error: "to" });
    expect(await createOrRefuse(userB, transfer(a1, b2))).toEqual({ error: "from" });
    expect(await countRows("transfers", userB)).toBe(0);

    // B can't delete A's accounts either way.
    await setAccountArchived(userA, a2.id, true);
    expect(await deleteAccount(userB, a2.id, { deleteHistory: false, confirmName: "A2" })).toBe("missing");
    expect(await deleteAccount(userB, a2.id, { deleteHistory: true, confirmName: "A2" })).toBe("missing");

    expect(await getTransfer(userA, mine.id)).toEqual({ ...mine, received: { ...mine.received, account: { ...mine.received.account!, archived: true } } });
    expect(await balance(userB, b1.id)).toBe("0.00");
    expect(await balance(userB, b2.id)).toBe("0.00");
    expect(await balance(userA, a1.id)).toBe("68.75");
  });
});

describe("the database's own guards", () => {
  const T = () => randomUUID();

  async function insertTransfer(
    userId: string,
    fields: {
      id?: string;
      from: string | null;
      to: string | null;
      fromCurrency?: string;
      toCurrency?: string;
      fromAmount?: string;
      toAmount?: string;
      note?: string | null;
    },
  ) {
    await client.query(
      `insert into transfers (id, user_id, from_account_id, from_amount, from_currency, to_account_id, to_amount,
         to_currency, occurred_on, note, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, '2026-11-27', $9, now())`,
      [
        fields.id ?? T(),
        userId,
        fields.from,
        fields.fromAmount ?? "10",
        fields.fromCurrency ?? "SGD",
        fields.to,
        fields.toAmount ?? fields.fromAmount ?? "10",
        fields.toCurrency ?? "SGD",
        fields.note ?? null,
      ],
    );
  }

  async function insertFee(userId: string, accountId: string, transferId: string, type = "expense") {
    await client.query(
      `insert into transactions (user_id, type, amount, currency, occurred_on, description, account_id, transfer_id,
         updated_at)
       values ($1, $2, 1, 'SGD', '2026-11-27', 'Transfer fee', $3, $4, now())`,
      [userId, type, accountId, transferId],
    );
  }

  test("another user's account, a wrong currency, or the same account twice is refused", async () => {
    const userId = randomUUID();
    const other = randomUUID();
    const a = await insertAccount(client, userId);
    const b = await insertAccount(client, userId);
    const yen = await insertAccount(client, userId, "JPY");
    const theirs = await insertAccount(client, other);
    await expect(insertTransfer(userId, { from: a, to: theirs })).rejects.toMatchObject({ code: "23503" });
    await expect(insertTransfer(userId, { from: a, to: yen })).rejects.toMatchObject({ code: "23503" });
    await expect(insertTransfer(userId, { from: a, to: a })).rejects.toMatchObject({
      constraint: "transfers_accounts_differ",
    });
    await insertTransfer(userId, { from: a, to: b });
    await insertTransfer(userId, { from: null, to: b });
  });

  test("both sides null, unequal amounts in one currency, bad amounts, codes and notes are refused", async () => {
    const userId = randomUUID();
    const a = await insertAccount(client, userId);
    const b = await insertAccount(client, userId);
    const usd = await insertAccount(client, userId, "USD");
    await expect(insertTransfer(userId, { from: null, to: null })).rejects.toMatchObject({
      constraint: "transfers_has_a_side",
    });
    await expect(insertTransfer(userId, { from: a, to: b, toAmount: "11" })).rejects.toMatchObject({
      constraint: "transfers_amounts_match",
    });
    await insertTransfer(userId, { from: a, to: usd, toCurrency: "USD", toAmount: "7.5" });
    for (const amount of ["0", "-1", "1000000000000"]) {
      await expect(insertTransfer(userId, { from: a, to: b, fromAmount: amount })).rejects.toMatchObject({
        code: "23514",
      });
    }
    await expect(
      insertTransfer(userId, { from: null, to: b, fromCurrency: "sgd" }),
    ).rejects.toMatchObject({ constraint: "transfers_from_currency_format" });
    await expect(insertTransfer(userId, { from: a, to: b, note: "   " })).rejects.toMatchObject({
      constraint: "transfers_note_not_blank",
    });
  });

  test("a fee must be an expense of the same user, one per transfer; referenced rows can't be deleted", async () => {
    const userId = randomUUID();
    const other = randomUUID();
    const a = await insertAccount(client, userId);
    const b = await insertAccount(client, userId);
    const theirs = await insertAccount(client, other);
    const id = T();
    await insertTransfer(userId, { id, from: a, to: b });

    await expect(insertFee(userId, a, id, "income")).rejects.toMatchObject({
      constraint: "transactions_transfer_fee_is_expense",
    });
    await expect(insertFee(other, theirs, id)).rejects.toMatchObject({
      constraint: "transactions_transfer_id_user_id_fkey",
    });
    await insertFee(userId, a, id);
    await expect(insertFee(userId, a, id)).rejects.toMatchObject({ constraint: "transactions_transfer_id_user_id_key" });

    await expect(client.query("delete from transfers where id = $1", [id])).rejects.toMatchObject({ code: "23503" });
    await expect(client.query("delete from accounts where id = $1", [b])).rejects.toMatchObject({ code: "23503" });
  });

  test("a deleted account's name can be used again, a live one's can't", async () => {
    const userId = randomUUID();
    const a = await insertAccount(client, userId, "SGD", "Shared name");
    await expect(insertAccount(client, userId, "SGD", "shared NAME")).rejects.toMatchObject({
      constraint: "accounts_user_id_name_key",
    });
    await client.query("update accounts set deleted_at = now() where id = $1", [a]);
    await insertAccount(client, userId, "SGD", "shared NAME");
  });
});
