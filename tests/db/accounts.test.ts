import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import {
  type AccountView,
  createAccount as createOrRefuse,
  deleteAccount,
  getAccount,
  listAccounts,
  setAccountArchived,
  updateAccount,
} from "@/lib/db/accounts";
import { listHistory } from "@/lib/db/history";
import { listTagNames } from "@/lib/db/tags";
import {
  createTransaction as createTransactionOrRefuse,
  getTransaction,
  type TransactionView,
  updateTransaction,
} from "@/lib/db/transactions";
import type { CurrencyCode } from "@/lib/money/currencies";
import type { AccountValues } from "@/lib/validation/account";
import { EMPTY_FILTERS } from "@/lib/validation/history";
import type { TransactionValues } from "@/lib/validation/transaction";

import { insertAccount } from "./fixtures";

// Accounts and balances on CI's throwaway Postgres (unit 2.4), including the cross-user test (success
// criterion 9), through the data layer and against the database's own constraints in raw SQL (pg). Fresh
// random user IDs keep it independent of other runs. See context/feature-specs/phase-2/2.4-accounts.md, Tests.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

function account(overrides: Partial<AccountValues> = {}): AccountValues {
  return { name: "Cash", kind: "cash", currency: "SGD", openingBalance: "0.00", ...overrides };
}

async function createAccount(userId: string, input: AccountValues): Promise<AccountView> {
  const result = await createOrRefuse(userId, input);
  if ("error" in result) {
    throw new Error(`The account was refused: ${result.error}.`);
  }
  return result;
}

function transaction(accountId: string, overrides: Partial<TransactionValues> = {}): TransactionValues {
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

async function balanceOf(userId: string, id: string) {
  const found = (await listAccounts(userId)).find((item) => item.id === id);
  return found ? { balance: found.balance, transactionCount: found.transactionCount } : null;
}

async function countRows(table: "accounts" | "transactions" | "tags" | "transaction_tags", userId: string) {
  const result = await client.query<{ n: number }>(`select count(*)::int as n from ${table} where user_id = $1`, [userId]);
  return result.rows[0].n;
}

describe("create, edit, archive, restore and delete", () => {
  test("a created account reads back with its opening balance as its balance", async () => {
    const userId = randomUUID();
    const created = await createAccount(userId, account({ name: "Visa", kind: "credit_card", openingBalance: "-1200.00" }));
    expect(created).toEqual({
      id: expect.any(String),
      name: "Visa",
      kind: "credit_card",
      currency: "SGD",
      openingBalance: "-1200.00",
      balance: "-1200.00",
      archived: false,
      transactionCount: 0,
      transferCount: 0,
    });
    expect(await listAccounts(userId)).toEqual([created]);
  });

  test("the list is active accounts first, then archived ones, each alphabetical ignoring case", async () => {
    const userId = randomUUID();
    const zeta = await createAccount(userId, account({ name: "zeta" }));
    const alpha = await createAccount(userId, account({ name: "Alpha" }));
    const beta = await createAccount(userId, account({ name: "beta" }));
    const old = await createAccount(userId, account({ name: "Aardvark" }));
    expect(await setAccountArchived(userId, old.id, true)).toBe(true);
    expect((await listAccounts(userId)).map((item) => item.name)).toEqual(["Alpha", "beta", "zeta", "Aardvark"]);
    expect([zeta, alpha, beta].every((item) => !item.archived)).toBe(true);
  });

  test("edit, archive, restore, and delete an unused account (active or archived)", async () => {
    const userId = randomUUID();
    const created = await createAccount(userId, account());
    const edited = await updateAccount(userId, created.id, account({ name: "Wallet", kind: "other", currency: "JPY", openingBalance: "500" }));
    expect(edited).toEqual({ ...created, name: "Wallet", kind: "other", currency: "JPY", openingBalance: "500", balance: "500" });

    expect(await setAccountArchived(userId, created.id, true)).toBe(true);
    expect(await setAccountArchived(userId, created.id, true)).toBe(true);
    expect((await listAccounts(userId))[0].archived).toBe(true);
    expect(await setAccountArchived(userId, created.id, false)).toBe(true);
    expect((await listAccounts(userId))[0].archived).toBe(false);

    expect(await deleteAccount(userId, created.id, { deleteHistory: false, confirmName: null })).toBe("deleted");
    expect(await listAccounts(userId)).toEqual([]);
    expect(await deleteAccount(userId, created.id, { deleteHistory: false, confirmName: null })).toBe("missing");

    const archived = await createAccount(userId, account({ name: "Old" }));
    await setAccountArchived(userId, archived.id, true);
    expect(await deleteAccount(userId, archived.id, { deleteHistory: false, confirmName: null })).toBe("deleted");
    expect(await countRows("accounts", userId)).toBe(0);
  });

  test("names are unique per user ignoring case, archived accounts included", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account({ name: "Cash" }));
    expect(await createOrRefuse(userId, account({ name: "cash" }))).toEqual({ error: "duplicate" });
    const other = await createAccount(userId, account({ name: "Bank" }));
    expect(await updateAccount(userId, other.id, account({ name: "CASH" }))).toEqual({ error: "duplicate" });

    await setAccountArchived(userId, cash.id, true);
    expect(await createOrRefuse(userId, account({ name: "CASH" }))).toEqual({ error: "duplicate" });
    expect(await countRows("accounts", userId)).toBe(2);
  });

  test("the 31st account is refused, archived ones counted", async () => {
    const userId = randomUUID();
    for (let index = 0; index < 30; index += 1) {
      await createAccount(userId, account({ name: `Account ${index}` }));
    }
    const first = (await listAccounts(userId))[0];
    await setAccountArchived(userId, first.id, true);
    expect(await createOrRefuse(userId, account({ name: "One more" }))).toEqual({ error: "limit" });
    expect(await countRows("accounts", userId)).toBe(30);
  });

  test("a missing ID changes nothing", async () => {
    const userId = randomUUID();
    expect(await updateAccount(userId, randomUUID(), account())).toBeNull();
    expect(await setAccountArchived(userId, randomUUID(), true)).toBe(false);
    expect(await setAccountArchived(userId, randomUUID(), false)).toBe(false);
    expect(await deleteAccount(userId, randomUUID(), { deleteHistory: true, confirmName: "Cash" })).toBe("missing");
  });
});

// Unit 2.5 added the checkbox: checked keeps 2.4's result for an account without transfers. Unchecked,
// and transfers, are in transfers.test.ts.
describe("deleting an account with transactions (Question E2)", () => {
  test("an active used account answers in-use, and nothing changes", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account());
    await createTransaction(userId, transaction(cash.id));
    expect(await deleteAccount(userId, cash.id, { deleteHistory: true, confirmName: "Cash" })).toBe("in-use");
    expect(await balanceOf(userId, cash.id)).toEqual({ balance: "-10.00", transactionCount: 1 });
  });

  test("an archived one needs the right name; then it goes with its transactions and unused tags only", async () => {
    const userId = randomUUID();
    const gcash = await createAccount(userId, account({ name: "GCash", kind: "e_wallet", currency: "PHP" }));
    const cash = await createAccount(userId, account());
    const onGcash = [
      await createTransaction(userId, transaction(gcash.id, { currency: "PHP", tags: ["only-gcash", "shared"] })),
      await createTransaction(userId, transaction(gcash.id, { currency: "PHP", type: "income", amount: "5.00" })),
    ];
    const onCash = await createTransaction(userId, transaction(cash.id, { tags: ["shared"] }));
    await setAccountArchived(userId, gcash.id, true);

    for (const typed of [null, "", "G Cash", "Cash"]) {
      expect(await deleteAccount(userId, gcash.id, { deleteHistory: true, confirmName: typed })).toBe("confirm");
    }
    expect(await countRows("transactions", userId)).toBe(3);

    expect(await deleteAccount(userId, gcash.id, { deleteHistory: true, confirmName: "  gcash " })).toBe("deleted");
    expect((await listAccounts(userId)).map((item) => item.id)).toEqual([cash.id]);
    for (const gone of onGcash) {
      expect(await getTransaction(userId, gone.id)).toBeNull();
    }
    expect(await getTransaction(userId, onCash.id)).toEqual(onCash);
    expect(await listTagNames(userId)).toEqual(["shared"]);
    expect(await countRows("transaction_tags", userId)).toBe(1);
    expect(await balanceOf(userId, cash.id)).toEqual({ balance: "-10.00", transactionCount: 1 });
  });

  test("categories stay", async () => {
    const userId = randomUUID();
    const { rows } = await client.query<{ id: string }>(
      "insert into categories (user_id, type, name, updated_at) values ($1, 'expense', 'Food', now()) returning id",
      [userId],
    );
    const old = await createAccount(userId, account({ name: "Old" }));
    await createTransaction(userId, transaction(old.id, { categoryId: rows[0].id }));
    await setAccountArchived(userId, old.id, true);
    expect(await deleteAccount(userId, old.id, { deleteHistory: true, confirmName: "old" })).toBe("deleted");
    expect(await countRows("transactions", userId)).toBe(0);
    const categories = await client.query("select 1 from categories where id = $1", [rows[0].id]);
    expect(categories.rowCount).toBe(1);
  });
});

describe("balances", () => {
  test("opening balance plus income minus expenses, in the account's currency", async () => {
    const userId = randomUUID();
    const bank = await createAccount(userId, account({ name: "Bank", kind: "bank", openingBalance: "100.00" }));
    await createTransaction(userId, transaction(bank.id, { type: "income", amount: "50.00" }));
    await createTransaction(userId, transaction(bank.id, { amount: "30.25", occurredOn: "2027-06-01" }));
    expect(await balanceOf(userId, bank.id)).toEqual({ balance: "119.75", transactionCount: 2 });
  });

  test("a negative opening balance, an unused account, and JPY with no decimals", async () => {
    const userId = randomUUID();
    const card = await createAccount(userId, account({ name: "Card", kind: "credit_card", openingBalance: "-1200.00" }));
    await createTransaction(userId, transaction(card.id, { amount: "45.50" }));
    expect(await balanceOf(userId, card.id)).toEqual({ balance: "-1245.50", transactionCount: 1 });

    const unused = await createAccount(userId, account({ name: "Unused", openingBalance: "12.34" }));
    expect(await balanceOf(userId, unused.id)).toEqual({ balance: "12.34", transactionCount: 0 });

    const yen = await createAccount(userId, account({ name: "Yen", currency: "JPY", openingBalance: "1000" }));
    await createTransaction(userId, transaction(yen.id, { currency: "JPY", amount: "1500" }));
    expect(await balanceOf(userId, yen.id)).toEqual({ balance: "-500", transactionCount: 1 });
  });

  test("a balance that comes back to zero is 0.00, never -0.00", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account({ openingBalance: "10.00" }));
    await createTransaction(userId, transaction(cash.id, { amount: "10.00" }));
    expect(await balanceOf(userId, cash.id)).toEqual({ balance: "0.00", transactionCount: 1 });
  });

  test("an archived account's balance still counts its transactions", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account({ openingBalance: "20.00" }));
    await createTransaction(userId, transaction(cash.id, { amount: "5.00" }));
    await setAccountArchived(userId, cash.id, true);
    expect(await balanceOf(userId, cash.id)).toEqual({ balance: "15.00", transactionCount: 1 });
  });

  test("changing the opening balance moves the balance", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account({ openingBalance: "50.00" }));
    await createTransaction(userId, transaction(cash.id, { amount: "12.50" }));
    expect(await updateAccount(userId, cash.id, account({ openingBalance: "100.00" }))).toMatchObject({
      openingBalance: "100.00",
      balance: "87.50",
      transactionCount: 1,
    });
  });
});

describe("a transaction's account", () => {
  test("is read with the transaction, and can move to another account of the same or another currency", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account());
    const bank = await createAccount(userId, account({ name: "Bank", kind: "bank" }));
    const yen = await createAccount(userId, account({ name: "Yen", currency: "JPY" }));
    const created = await createTransaction(userId, transaction(cash.id));
    expect(created.account).toEqual({ id: cash.id, name: "Cash", archived: false, deleted: false });

    expect(await updateTransaction(userId, created.id, transaction(bank.id))).toMatchObject({
      account: { id: bank.id, name: "Bank", archived: false, deleted: false },
    });
    expect(
      await updateTransaction(userId, created.id, transaction(yen.id, { currency: "JPY", amount: "1500" })),
    ).toMatchObject({ currency: "JPY", account: { id: yen.id } });
    expect(await balanceOf(userId, cash.id)).toEqual({ balance: "0.00", transactionCount: 0 });
    expect(await balanceOf(userId, yen.id)).toEqual({ balance: "-1500", transactionCount: 1 });

    await setAccountArchived(userId, yen.id, true);
    expect((await getTransaction(userId, created.id))?.account).toEqual({ id: yen.id, name: "Yen", archived: true, deleted: false });
    // Archiving is a display rule: the server still accepts the user's own archived account.
    expect(await updateTransaction(userId, created.id, transaction(yen.id, { currency: "JPY", amount: "1000" }))).toMatchObject({
      amount: "1000",
    });
  });

  test("a currency that isn't the account's is refused as the account, and a bad category still as the category", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account());
    expect(await createTransactionOrRefuse(userId, transaction(cash.id, { currency: "PHP" }))).toEqual({ error: "account" });
    expect(await createTransactionOrRefuse(userId, transaction(randomUUID()))).toEqual({ error: "account" });
    expect(await createTransactionOrRefuse(userId, transaction(cash.id, { categoryId: randomUUID() }))).toEqual({
      error: "category",
    });
    const created = await createTransaction(userId, transaction(cash.id));
    expect(await updateTransaction(userId, created.id, transaction(cash.id, { currency: "JPY", amount: "5" }))).toEqual({
      error: "account",
    });
    expect(await getTransaction(userId, created.id)).toEqual(created);
    expect(await countRows("transactions", userId)).toBe(1);
  });

  test("a used account's currency can't change", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, account());
    await createTransaction(userId, transaction(cash.id));
    expect(await updateAccount(userId, cash.id, account({ currency: "PHP" }))).toEqual({ error: "currency-in-use" });
    expect((await listAccounts(userId))[0].currency).toBe("SGD");
  });
});

describe("one user never sees, changes or deletes another user's accounts", () => {
  test("user B can't reach user A's account in any way", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const mine = await createAccount(userA, account({ name: "A's secret account", openingBalance: "100.00" }));
    const spent = await createTransaction(userA, transaction(mine.id));

    expect(await listAccounts(userB)).toEqual([]);
    // The account's own page (owner's UI change of 2026-11-29) reads one account the same way.
    expect(await getAccount(userB, mine.id)).toBeNull();
    expect(await getAccount(userA, mine.id)).toEqual({ ...mine, balance: "90.00", transactionCount: 1 });
    expect(await getAccount(userA, randomUUID())).toBeNull();
    expect(await updateAccount(userB, mine.id, account({ name: "Changed by B" }))).toBeNull();
    expect(await setAccountArchived(userB, mine.id, true)).toBe(false);
    expect(await deleteAccount(userB, mine.id, { deleteHistory: false, confirmName: null })).toBe("missing");

    await setAccountArchived(userA, mine.id, true);
    expect(await setAccountArchived(userB, mine.id, false)).toBe(false);
    expect(await deleteAccount(userB, mine.id, { deleteHistory: true, confirmName: "A's secret account" })).toBe("missing");

    const [stillMine] = await listAccounts(userA);
    expect(stillMine).toEqual({ ...mine, balance: "90.00", archived: true, transactionCount: 1 });
    // A's transaction is untouched; it now reports its account as archived, by A.
    expect(await getTransaction(userA, spent.id)).toEqual({ ...spent, account: { ...spent.account, archived: true } });

    // B can't save a transaction on A's account.
    expect(await createTransactionOrRefuse(userB, transaction(mine.id))).toEqual({ error: "account" });
    expect(await countRows("transactions", userB)).toBe(0);

    // B's own "Cash" sits beside A's, and B's balances never include A's transactions.
    const aCash = await createAccount(userA, account({ name: "Cash" }));
    await createTransaction(userA, transaction(aCash.id, { amount: "99.00" }));
    const bCash = await createAccount(userB, account({ name: "Cash" }));
    expect(await balanceOf(userB, bCash.id)).toEqual({ balance: "0.00", transactionCount: 0 });
    expect((await listHistory(userB, EMPTY_FILTERS, 1)).rows).toEqual([]);
  });
});

describe("the database's own guards", () => {
  async function insertTransaction(userId: string, accountId: string | null, currency: CurrencyCode = "SGD") {
    return client.query<{ id: string }>(
      `insert into transactions (user_id, type, amount, currency, occurred_on, description, account_id, updated_at)
       values ($1, 'expense', 1, $2, '2026-11-20', 'x', $3, now()) returning id`,
      [userId, currency, accountId],
    );
  }

  const accountKey = { code: "23503", constraint: "transactions_account_id_user_id_currency_fkey" };

  test("a transaction can't point at another user's account, or one in another currency", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const aAccount = await insertAccount(client, userA);
    await expect(insertTransaction(userB, aAccount)).rejects.toMatchObject(accountKey);
    await expect(insertTransaction(userA, aAccount, "PHP")).rejects.toMatchObject(accountKey);
  });

  test("a transaction needs an account", async () => {
    await expect(insertTransaction(randomUUID(), null)).rejects.toMatchObject({ code: "23502", column: "account_id" });
  });

  test("a used account can't be deleted, nor its currency changed", async () => {
    const userId = randomUUID();
    const accountId = await insertAccount(client, userId);
    await insertTransaction(userId, accountId);
    await expect(client.query("delete from accounts where id = $1", [accountId])).rejects.toMatchObject(accountKey);
    await expect(client.query("update accounts set currency = 'PHP' where id = $1", [accountId])).rejects.toMatchObject(
      accountKey,
    );
  });

  test("a blank name, a bad currency and an out-of-range opening balance are refused", async () => {
    const insert = (name: string, currency: string, opening: string) =>
      client.query(
        `insert into accounts (user_id, name, kind, currency, opening_balance, updated_at)
         values ($1, $2, 'cash', $3, $4, now())`,
        [randomUUID(), name, currency, opening],
      );
    await expect(insert("  ", "SGD", "0")).rejects.toMatchObject({ constraint: "accounts_name_not_blank" });
    await expect(insert("Cash", "sgd", "0")).rejects.toMatchObject({ constraint: "accounts_currency_format" });
    for (const opening of ["1000000000000", "-1000000000000"]) {
      await expect(insert("Cash", "SGD", opening)).rejects.toMatchObject({ constraint: "accounts_opening_balance_range" });
    }
    await expect(insert("Cash", "SGD", "-999999999999.99")).resolves.toBeDefined();
  });

  test("a kind outside the enum is refused", async () => {
    await expect(
      client.query(
        `insert into accounts (user_id, name, kind, currency, opening_balance, updated_at)
         values ($1, 'Cash', 'savings', 'SGD', 0, now())`,
        [randomUUID()],
      ),
    ).rejects.toMatchObject({ code: "22P02" });
  });

  test("a second CASH for the same user is refused, but another user may have one", async () => {
    const userId = randomUUID();
    await insertAccount(client, userId, "SGD", "Cash");
    await expect(insertAccount(client, userId, "PHP", "CASH")).rejects.toMatchObject({
      code: "23505",
      constraint: "accounts_user_id_name_key",
    });
    await expect(insertAccount(client, randomUUID(), "SGD", "CASH")).resolves.toEqual(expect.any(String));
  });
});

describe("the migration's guard (Question C2)", () => {
  test("adding a NOT NULL account column with no default is refused on a table that has a row", async () => {
    const schema = `guard_${randomUUID().replaceAll("-", "")}`;
    await client.query(`create schema ${schema}`);
    try {
      await client.query(`create table ${schema}.transactions (id uuid primary key, description text not null)`);
      await client.query(`insert into ${schema}.transactions values (gen_random_uuid(), 'left behind')`);
      // The statement the accounts migration runs.
      await expect(client.query(`alter table ${schema}.transactions add column "account_id" uuid not null`)).rejects.toMatchObject(
        { code: "23502" },
      );
      const columns = await client.query(
        "select 1 from information_schema.columns where table_schema = $1 and column_name = 'account_id'",
        [schema],
      );
      expect(columns.rowCount).toBe(0);

      // On an empty table it applies.
      await client.query(`delete from ${schema}.transactions`);
      await client.query(`alter table ${schema}.transactions add column "account_id" uuid not null`);
    } finally {
      await client.query(`drop schema ${schema} cascade`);
    }
  });
});
