import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import {
  type AccountView,
  createAccount as createAccountOrRefuse,
  deleteAccount,
  listFilterAccounts,
  setAccountArchived,
} from "@/lib/db/accounts";
import { type DashboardPeriod, periodRange } from "@/lib/dashboard/period";
import { listCategories } from "@/lib/db/categories";
import {
  earliestEntryDate,
  HISTORY_PAGE_SIZE,
  type HistoryFilters,
  type HistoryRow,
  listHistory,
  sumByCategory,
  sumHistory,
} from "@/lib/db/history";
import { getProfile, saveProfile } from "@/lib/db/profiles";
import { listTags } from "@/lib/db/tags";
import {
  createTransaction as createTransactionOrRefuse,
  getTransactionViews,
  type TransactionView,
} from "@/lib/db/transactions";
import { createTransfer as createTransferOrRefuse, getTransferViews, type TransferView } from "@/lib/db/transfers";
import type { CurrencyCode } from "@/lib/money/currencies";
import { EMPTY_FILTERS } from "@/lib/validation/history";
import type { TransactionValues } from "@/lib/validation/transaction";
import type { TransferValues } from "@/lib/validation/transfer";

// The transaction history on CI's throwaway Postgres (unit 2.6): its order, every filter on its own and
// combined, transfer sides, paging, and the cross-user test (success criterion 9). It goes through the
// data layer; raw SQL (pg) only sets entry times for the paging rows. Fresh random user IDs keep it
// independent of other runs. See context/feature-specs/phase-2/2.6-transaction-history-filters.md, Tests. Unit 3.3
// added the totals' sums (sumHistory), with their own cross-user test, and the check that changing the
// preferred currency changes no stored entry (success criterion 4).

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

async function createAccount(userId: string, name: string, currency: CurrencyCode = "SGD"): Promise<AccountView> {
  const result = await createAccountOrRefuse(userId, { name, kind: "bank", currency, openingBalance: "0" });
  if ("error" in result) {
    throw new Error(`The account was refused: ${result.error}.`);
  }
  return result;
}

async function addTransaction(
  userId: string,
  account: AccountView,
  overrides: Partial<TransactionValues> = {},
): Promise<TransactionView> {
  const result = await createTransactionOrRefuse(userId, {
    type: "expense",
    amount: "10.00",
    currency: account.currency as CurrencyCode,
    occurredOn: "2026-11-20",
    description: "Lunch",
    accountId: account.id,
    categoryId: null,
    tags: [],
    ...overrides,
  });
  if ("error" in result) {
    throw new Error(`A link was refused: ${result.error}.`);
  }
  return result;
}

async function addTransfer(
  userId: string,
  from: AccountView,
  to: AccountView,
  overrides: Partial<TransferValues> = {},
): Promise<TransferView> {
  const result = await createTransferOrRefuse(userId, {
    fromAccountId: from.id,
    toAccountId: to.id,
    fromCurrency: from.currency as CurrencyCode,
    toCurrency: to.currency as CurrencyCode,
    amount: "30.00",
    toAmount: "30.00",
    fee: null,
    occurredOn: "2026-11-20",
    note: null,
    ...overrides,
  });
  if ("error" in result) {
    throw new Error(`A side was refused: ${result.error}.`);
  }
  return result;
}

// created_at has millisecond precision; keep entries apart so their order is certain.
function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

// A row as a short key: "t:<id>", "sent:<id>" or "received:<id>".
function key(row: HistoryRow): string {
  return row.kind === "transaction" ? `t:${row.transaction.id}` : `${row.side}:${row.transfer.id}`;
}

async function keys(userId: string, filters: Partial<HistoryFilters> = {}, page = 1): Promise<string[]> {
  return (await listHistory(userId, { ...EMPTY_FILTERS, ...filters }, page)).rows.map(key);
}

async function categoryId(userId: string, type: "expense" | "income", name: string): Promise<string> {
  const found = (await listCategories(userId)).find((category) => category.type === type && category.name === name);
  if (!found) {
    throw new Error("The starter category is missing.");
  }
  return found.id;
}

async function tagId(userId: string, name: string): Promise<string> {
  const found = (await listTags(userId)).find((tag) => tag.name === name);
  if (!found) {
    throw new Error("The tag is missing.");
  }
  return found.id;
}

// One user's history: two SGD accounts and a PHP one, expenses and incomes with categories and tags, and
// transfers with and without a fee, across currencies, entered oldest first.
async function seed() {
  const userId = randomUUID();
  const cash = await createAccount(userId, "Cash");
  const bank = await createAccount(userId, "Bank");
  const peso = await createAccount(userId, "Peso wallet", "PHP");
  const groceries = await categoryId(userId, "expense", "Groceries");
  const salary = await categoryId(userId, "income", "Salary");

  const coffee = await addTransaction(userId, cash, {
    occurredOn: "2026-10-05",
    description: "Coffee 50% off_\\ beans",
    categoryId: groceries,
    tags: ["Work"],
  });
  await tick();
  const pay = await addTransaction(userId, bank, {
    type: "income",
    amount: "2000.00",
    occurredOn: "2026-11-01",
    description: "November salary",
    categoryId: salary,
  });
  await tick();
  const market = await addTransaction(userId, cash, {
    occurredOn: "2026-11-10",
    description: "Market",
    categoryId: groceries,
    tags: ["Home"],
  });
  await tick();
  const toBank = await addTransfer(userId, cash, bank, { occurredOn: "2026-11-10", fee: "1.00", note: "Weekly TOP-UP" });
  await tick();
  const toPeso = await addTransfer(userId, bank, peso, {
    occurredOn: "2026-11-15",
    toCurrency: "PHP",
    toAmount: "1250.00",
  });
  await tick();
  const lunch = await addTransaction(userId, bank, { occurredOn: "2026-11-15", description: "Lunch with team", tags: ["Work"] });

  return {
    userId,
    cash,
    bank,
    peso,
    groceries,
    salary,
    work: await tagId(userId, "Work"),
    home: await tagId(userId, "Home"),
    coffee,
    pay,
    market,
    toBank,
    toPeso,
    lunch,
    fee: toBank.fee!.transactionId,
  };
}

type Seeded = Awaited<ReturnType<typeof seed>>;

let s: Seeded;

beforeAll(async () => {
  s = await seed();
});

describe("the order", () => {
  test("newest date first; within a date the newest entry; a transfer's sent row, received row, then its fee", async () => {
    expect(await keys(s.userId)).toEqual([
      `t:${s.lunch.id}`,
      `sent:${s.toPeso.id}`,
      `received:${s.toPeso.id}`,
      `sent:${s.toBank.id}`,
      `received:${s.toBank.id}`,
      `t:${s.fee}`,
      `t:${s.market.id}`,
      `t:${s.pay.id}`,
      `t:${s.coffee.id}`,
    ]);
  });

  test("the rows carry the owning modules' views", async () => {
    const { rows, total, page, pageCount } = await listHistory(s.userId, EMPTY_FILTERS, 1);
    expect({ total, page, pageCount }).toEqual({ total: 9, page: 1, pageCount: 1 });
    expect(rows[0]).toEqual({ kind: "transaction", transaction: s.lunch });
    expect(rows[1]).toEqual({ kind: "transfer", side: "sent", transfer: s.toPeso });
  });

  test("exact ties are broken the same way every time, keeping a transfer's rows together", async () => {
    const userId = randomUUID();
    const a = await createAccount(userId, "A");
    const b = await createAccount(userId, "B");
    const first = await addTransfer(userId, a, b);
    const second = await addTransfer(userId, b, a);
    const plain = await addTransaction(userId, a);
    // The same date and entry time for all three.
    await client.query("update transfers set created_at = '2026-11-20T10:00:00Z' where user_id = $1", [userId]);
    await client.query("update transactions set created_at = '2026-11-20T10:00:00Z' where user_id = $1", [userId]);
    const once = await keys(userId);
    expect(await keys(userId)).toEqual(once);
    for (const transfer of [first, second]) {
      const sent = once.indexOf(`sent:${transfer.id}`);
      expect(once[sent + 1]).toBe(`received:${transfer.id}`);
    }
    expect(once).toContain(`t:${plain.id}`);
  });
});

describe("each filter", () => {
  test("the date range is inclusive and open-ended either side", async () => {
    expect(await keys(s.userId, { from: "2026-11-10", to: "2026-11-10" })).toEqual([
      `sent:${s.toBank.id}`,
      `received:${s.toBank.id}`,
      `t:${s.fee}`,
      `t:${s.market.id}`,
    ]);
    expect(await keys(s.userId, { from: "2026-11-15" })).toEqual([
      `t:${s.lunch.id}`,
      `sent:${s.toPeso.id}`,
      `received:${s.toPeso.id}`,
    ]);
    expect(await keys(s.userId, { to: "2026-11-01" })).toEqual([`t:${s.pay.id}`, `t:${s.coffee.id}`]);
    expect(await keys(s.userId, { from: "2026-12-01" })).toEqual([]);
  });

  test("each type; a fee is an expense; Transfers are both rows of every transfer", async () => {
    expect(await keys(s.userId, { type: "expense" })).toEqual([
      `t:${s.lunch.id}`,
      `t:${s.fee}`,
      `t:${s.market.id}`,
      `t:${s.coffee.id}`,
    ]);
    expect(await keys(s.userId, { type: "income" })).toEqual([`t:${s.pay.id}`]);
    expect(await keys(s.userId, { type: "transfer" })).toEqual([
      `sent:${s.toPeso.id}`,
      `received:${s.toPeso.id}`,
      `sent:${s.toBank.id}`,
      `received:${s.toBank.id}`,
    ]);
  });

  test("an account: its transactions and its own side of a transfer, never the other side", async () => {
    expect(await keys(s.userId, { accountId: s.cash.id })).toEqual([
      `sent:${s.toBank.id}`,
      `t:${s.fee}`,
      `t:${s.market.id}`,
      `t:${s.coffee.id}`,
    ]);
    expect(await keys(s.userId, { accountId: s.bank.id })).toEqual([
      `t:${s.lunch.id}`,
      `sent:${s.toPeso.id}`,
      `received:${s.toBank.id}`,
      `t:${s.pay.id}`,
    ]);
    expect(await keys(s.userId, { accountId: s.peso.id })).toEqual([`received:${s.toPeso.id}`]);
  });

  test("a category and a tag: transactions only, no transfers or fees", async () => {
    expect(await keys(s.userId, { categoryId: s.groceries })).toEqual([`t:${s.market.id}`, `t:${s.coffee.id}`]);
    expect(await keys(s.userId, { categoryId: s.salary })).toEqual([`t:${s.pay.id}`]);
    expect(await keys(s.userId, { tagId: s.work })).toEqual([`t:${s.lunch.id}`, `t:${s.coffee.id}`]);
    expect(await keys(s.userId, { tagId: s.home })).toEqual([`t:${s.market.id}`]);
  });

  test("search: a description, or a transfer's note (both rows), ignoring case, anywhere", async () => {
    expect(await keys(s.userId, { search: "SALARY" })).toEqual([`t:${s.pay.id}`]);
    expect(await keys(s.userId, { search: "with t" })).toEqual([`t:${s.lunch.id}`]);
    expect(await keys(s.userId, { search: "top-up" })).toEqual([`sent:${s.toBank.id}`, `received:${s.toBank.id}`]);
    expect(await keys(s.userId, { search: "nothing like this" })).toEqual([]);
  });

  test("search: %, _ and \\ are plain characters, never wildcards", async () => {
    expect(await keys(s.userId, { search: "50%" })).toEqual([`t:${s.coffee.id}`]);
    expect(await keys(s.userId, { search: "off_\\" })).toEqual([`t:${s.coffee.id}`]);
    expect(await keys(s.userId, { search: "%" })).toEqual([`t:${s.coffee.id}`]);
    expect(await keys(s.userId, { search: "_" })).toEqual([`t:${s.coffee.id}`]);
    expect(await keys(s.userId, { search: "M%t" })).toEqual([]);
    expect(await keys(s.userId, { search: "L_nch" })).toEqual([]);
  });

  test("filters combine with AND", async () => {
    expect(
      await keys(s.userId, { type: "expense", accountId: s.cash.id, categoryId: s.groceries, from: "2026-11-01" }),
    ).toEqual([`t:${s.market.id}`]);
    expect(await keys(s.userId, { type: "transfer", accountId: s.cash.id })).toEqual([`sent:${s.toBank.id}`]);
    expect(await keys(s.userId, { tagId: s.work, accountId: s.cash.id })).toEqual([`t:${s.coffee.id}`]);
    expect(await keys(s.userId, { type: "income", tagId: s.work })).toEqual([]);
    // Transfers have no category: with both set, nothing matches (the page clears Category first).
    expect(await keys(s.userId, { type: "transfer", categoryId: s.groceries })).toEqual([]);
  });
});

describe("transfer sides and deleted accounts", () => {
  test("a side whose account was deleted with its history has no row; an F1 account's rows still show", async () => {
    const userId = randomUUID();
    const kept = await createAccount(userId, "Kept");
    const gone = await createAccount(userId, "Gone");
    const hidden = await createAccount(userId, "Hidden");
    const toGone = await addTransfer(userId, kept, gone);
    const toHidden = await addTransfer(userId, kept, hidden, { occurredOn: "2026-11-21" });
    const spent = await addTransaction(userId, hidden, { occurredOn: "2026-11-22" });

    expect(await setAccountArchived(userId, gone.id, true)).toBe(true);
    expect(await deleteAccount(userId, gone.id, { deleteHistory: true, confirmName: "Gone" })).toBe("deleted");
    expect(await setAccountArchived(userId, hidden.id, true)).toBe(true);
    expect(await deleteAccount(userId, hidden.id, { deleteHistory: false, confirmName: "Hidden" })).toBe("deleted");

    expect(await keys(userId)).toEqual([
      `t:${spent.id}`,
      `sent:${toHidden.id}`,
      `received:${toHidden.id}`,
      `sent:${toGone.id}`,
    ]);
    // The F1 account is offered by the filter, and filtering by it works.
    const offered = await listFilterAccounts(userId);
    expect(offered.find((account) => account.id === hidden.id)).toEqual({
      id: hidden.id,
      name: "Hidden",
      currency: "SGD",
      archived: true,
      deleted: true,
    });
    expect(offered.some((account) => account.id === gone.id)).toBe(false);
    expect(await keys(userId, { accountId: hidden.id })).toEqual([`t:${spent.id}`, `received:${toHidden.id}`]);
  });
});

describe("paging", () => {
  let userId: string;
  // Newest first: 31 single transactions, then 13 transfers (26 rows), then 1 transaction: 58 rows.
  const expected: string[] = [];

  beforeAll(async () => {
    userId = randomUUID();
    const a = await createAccount(userId, "A");
    const b = await createAccount(userId, "B");
    const singles: TransactionView[] = [];
    for (let index = 0; index < 32; index += 1) {
      singles.push(await addTransaction(userId, a, { description: `Row ${index}` }));
    }
    const transfers: TransferView[] = [];
    for (let index = 0; index < 13; index += 1) {
      transfers.push(await addTransfer(userId, a, b));
    }
    // Entry times set apart: the first single is the oldest, then the transfers, then the other 31.
    await client.query(
      "update transactions set created_at = '2026-11-20T08:00:00Z' where user_id = $1 and id = $2",
      [userId, singles[0].id],
    );
    for (const [index, transfer] of transfers.entries()) {
      await client.query("update transfers set created_at = $3 where user_id = $1 and id = $2", [
        userId,
        transfer.id,
        new Date(Date.UTC(2026, 10, 20, 9, index)).toISOString(),
      ]);
    }
    for (const [index, single] of singles.slice(1).entries()) {
      await client.query("update transactions set created_at = $3 where user_id = $1 and id = $2", [
        userId,
        single.id,
        new Date(Date.UTC(2026, 10, 20, 10, index)).toISOString(),
      ]);
    }
    expected.push(
      ...singles
        .slice(1)
        .reverse()
        .map((single) => `t:${single.id}`),
      ...[...transfers].reverse().flatMap((transfer) => [`sent:${transfer.id}`, `received:${transfer.id}`]),
      `t:${singles[0].id}`,
    );
  });

  test("50 per page, the total on every page, a transfer split across two pages", async () => {
    const first = await listHistory(userId, EMPTY_FILTERS, 1);
    expect(first.rows).toHaveLength(HISTORY_PAGE_SIZE);
    expect({ total: first.total, page: first.page, pageCount: first.pageCount }).toEqual({
      total: 58,
      page: 1,
      pageCount: 2,
    });
    const second = await listHistory(userId, EMPTY_FILTERS, 2);
    expect(second.rows).toHaveLength(8);
    expect({ total: second.total, page: second.page, pageCount: second.pageCount }).toEqual({
      total: 58,
      page: 2,
      pageCount: 2,
    });
    expect([...first.rows, ...second.rows].map(key)).toEqual(expected);
    // Row 50 is the 10th transfer's sent row; its received row opens page 2.
    expect(expected[49]).toMatch(/^sent:/);
    expect(expected[50]).toBe(expected[49].replace("sent:", "received:"));
  });

  test("a page past the end gives the last page", async () => {
    const past = await listHistory(userId, EMPTY_FILTERS, 40);
    expect(past.page).toBe(2);
    expect(past.rows.map(key)).toEqual(expected.slice(50));
    const filtered = await listHistory(userId, { ...EMPTY_FILTERS, type: "transfer" }, 3);
    expect({ page: filtered.page, total: filtered.total, rows: filtered.rows.length }).toEqual({
      page: 1,
      total: 26,
      rows: 26,
    });
  });

  test("an empty history is page 1 of 1 with no rows, whatever the page asked", async () => {
    const empty = randomUUID();
    for (const page of [1, 5]) {
      expect(await listHistory(empty, EMPTY_FILTERS, page)).toEqual({ rows: [], total: 0, page: 1, pageCount: 1 });
    }
    expect(await listHistory(userId, { ...EMPTY_FILTERS, search: "no such row" }, 2)).toEqual({
      rows: [],
      total: 0,
      page: 1,
      pageCount: 1,
    });
  });
});

describe("one user never sees another user's history", () => {
  test("user B's history never includes A's rows, unfiltered or filtered by A's IDs", async () => {
    const userB = randomUUID();
    const bCash = await createAccount(userB, "Cash");
    const own = await addTransaction(userB, bCash, { description: "B's lunch", occurredOn: "2026-11-20" });

    expect(await keys(userB)).toEqual([`t:${own.id}`]);
    for (const filters of [
      { accountId: s.cash.id },
      { accountId: s.peso.id },
      { categoryId: s.groceries },
      { tagId: s.work },
      { type: "transfer" as const, accountId: s.bank.id },
      { search: "salary" },
      { search: "top-up" },
    ]) {
      expect(await keys(userB, filters)).toEqual([]);
    }
    expect(await getTransactionViews(userB, [s.lunch.id, s.fee])).toEqual([]);
    expect(await getTransferViews(userB, [s.toBank.id])).toEqual([]);
    expect(await listFilterAccounts(userB)).toEqual([
      { id: bCash.id, name: "Cash", currency: "SGD", archived: false, deleted: false },
    ]);
    expect(await listTags(userB)).toEqual([]);

    // And A's history never includes B's row.
    expect(await keys(s.userId)).not.toContain(`t:${own.id}`);
  });
});

describe("sumHistory (unit 3.3)", () => {
  type Sum = Awaited<ReturnType<typeof sumHistory>>[number];
  const order = (a: Sum, b: Sum) => `${a.occurredOn}${a.type}`.localeCompare(`${b.occurredOn}${b.type}`);

  async function sums(userId: string, filters: Partial<HistoryFilters> = {}) {
    return (await sumHistory(userId, { ...EMPTY_FILTERS, ...filters })).sort(order);
  }

  test("groups incomes and expenses by type, currency and date; a fee counts, transfers never do", async () => {
    expect(await sums(s.userId)).toEqual([
      { type: "expense", currency: "SGD", occurredOn: "2026-10-05", amount: "10.0000", count: 1 },
      { type: "income", currency: "SGD", occurredOn: "2026-11-01", amount: "2000.0000", count: 1 },
      // Market and the transfer's fee.
      { type: "expense", currency: "SGD", occurredOn: "2026-11-10", amount: "11.0000", count: 2 },
      { type: "expense", currency: "SGD", occurredOn: "2026-11-15", amount: "10.0000", count: 1 },
    ]);
  });

  test("covers exactly the transactions listHistory shows, for every filter", async () => {
    for (const filters of [
      {},
      { type: "expense" as const },
      { type: "income" as const },
      { accountId: s.cash.id },
      { accountId: s.peso.id },
      { categoryId: s.groceries },
      { tagId: s.work },
      { from: "2026-11-10", to: "2026-11-15" },
      { search: "LUNCH" },
      { search: "50% off_\\" },
      { type: "expense" as const, accountId: s.cash.id, tagId: s.home },
    ]) {
      const rows = (await listHistory(s.userId, { ...EMPTY_FILTERS, ...filters }, 1)).rows;
      const transactions = rows.filter((row) => row.kind === "transaction").length;
      const counted = (await sums(s.userId, filters)).reduce((total, sum) => total + sum.count, 0);
      expect(counted, JSON.stringify(filters)).toBe(transactions);
    }
  });

  test("a Type of Transfer has no sums", async () => {
    expect(await sums(s.userId, { type: "transfer" })).toEqual([]);
  });

  test("keeps currencies apart", async () => {
    const userId = randomUUID();
    const sgd = await createAccount(userId, "SGD account");
    const usd = await createAccount(userId, "USD account", "USD");
    await addTransaction(userId, sgd, { amount: "1.50", occurredOn: "2026-12-01" });
    await addTransaction(userId, usd, { amount: "2.25", occurredOn: "2026-12-01" });
    await addTransaction(userId, usd, { amount: "0.75", occurredOn: "2026-12-01" });
    expect((await sums(userId)).sort((a, b) => a.currency.localeCompare(b.currency))).toEqual([
      { type: "expense", currency: "SGD", occurredOn: "2026-12-01", amount: "1.5000", count: 1 },
      { type: "expense", currency: "USD", occurredOn: "2026-12-01", amount: "3.0000", count: 2 },
    ]);
  });

  test("one user's sums never include another user's rows, even filtered by the other's IDs", async () => {
    const userB = randomUUID();
    const bCash = await createAccount(userB, "Cash");
    await addTransaction(userB, bCash, { amount: "7.00", occurredOn: "2026-11-20" });
    expect(await sums(userB)).toEqual([
      { type: "expense", currency: "SGD", occurredOn: "2026-11-20", amount: "7.0000", count: 1 },
    ]);
    for (const filters of [{ accountId: s.cash.id }, { categoryId: s.groceries }, { tagId: s.work }, { search: "salary" }]) {
      expect(await sums(userB, filters)).toEqual([]);
    }
    expect((await sums(s.userId)).some((sum) => sum.occurredOn === "2026-11-20")).toBe(false);
  });
});

describe("the dashboard's period sums (unit 5.1)", () => {
  const TODAY = "2026-06-15";
  const THIS_MONTH: DashboardPeriod = { kind: "month", month: "2026-06" };

  async function periodSums(userId: string, period: DashboardPeriod) {
    const range = periodRange(period, TODAY, "2000-01-01");
    if (range === null) {
      throw new Error("These periods always have a range.");
    }
    return (await sumHistory(userId, { ...EMPTY_FILTERS, ...range })).sort((a, b) =>
      `${a.occurredOn}${a.type}`.localeCompare(`${b.occurredOn}${b.type}`),
    );
  }

  test("a period covers its first day to its last, never the day before or after; archived accounts count", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, "Cash");
    const old = await createAccount(userId, "Old card");
    await addTransaction(userId, cash, { amount: "1.00", occurredOn: "2026-05-31" });
    await addTransaction(userId, cash, { amount: "2.00", occurredOn: "2026-06-01" });
    await addTransaction(userId, cash, { type: "income", amount: "50.00", occurredOn: "2026-06-15", description: "Pay" });
    await addTransaction(userId, old, { amount: "4.00", occurredOn: "2026-06-15" });
    await addTransaction(userId, cash, { amount: "8.00", occurredOn: "2026-06-16" });
    await setAccountArchived(userId, old.id, true);

    expect(await periodSums(userId, THIS_MONTH)).toEqual([
      { type: "expense", currency: "SGD", occurredOn: "2026-06-01", amount: "2.0000", count: 1 },
      { type: "expense", currency: "SGD", occurredOn: "2026-06-15", amount: "4.0000", count: 1 },
      { type: "income", currency: "SGD", occurredOn: "2026-06-15", amount: "50.0000", count: 1 },
    ]);
    expect(await periodSums(userId, { kind: "month", month: "2026-05" })).toEqual([
      { type: "expense", currency: "SGD", occurredOn: "2026-05-31", amount: "1.0000", count: 1 },
    ]);
    // This year: 1 Jan to today, so the 16th still doesn't count.
    expect((await periodSums(userId, { kind: "year", year: 2026 })).reduce((total, sum) => total + sum.count, 0)).toBe(4);
  });

  test("one user's period sums never include another user's entries in the same period", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const aCash = await createAccount(userA, "Cash");
    const bCash = await createAccount(userB, "Cash");
    await addTransaction(userA, aCash, { amount: "3.00", occurredOn: "2026-06-10" });
    await addTransaction(userB, bCash, { amount: "9.00", occurredOn: "2026-06-10" });
    expect(await periodSums(userA, THIS_MONTH)).toEqual([
      { type: "expense", currency: "SGD", occurredOn: "2026-06-10", amount: "3.0000", count: 1 },
    ]);
    expect(await periodSums(userB, THIS_MONTH)).toEqual([
      { type: "expense", currency: "SGD", occurredOn: "2026-06-10", amount: "9.0000", count: 1 },
    ]);
    expect(await periodSums(randomUUID(), { kind: "year", year: 2026 })).toEqual([]);
  });
});

describe("earliestEntryDate (unit 5.1, revision 1)", () => {
  test("null with no entries; otherwise the earliest income or expense on any account, archived ones too", async () => {
    const userId = randomUUID();
    expect(await earliestEntryDate(userId)).toBeNull();
    const cash = await createAccount(userId, "Cash");
    const old = await createAccount(userId, "Old card");
    await addTransaction(userId, cash, { occurredOn: "2026-03-10" });
    expect(await earliestEntryDate(userId)).toBe("2026-03-10");
    await addTransaction(userId, old, { type: "income", occurredOn: "2025-12-31", description: "Refund" });
    await setAccountArchived(userId, old.id, true);
    await addTransaction(userId, cash, { occurredOn: "2027-01-05" });
    expect(await earliestEntryDate(userId)).toBe("2025-12-31");
  });

  test("a transfer's sides don't count; its fee is an expense, so it does", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, "Cash");
    const bank = await createAccount(userId, "Bank");
    await addTransaction(userId, cash, { occurredOn: "2026-05-01" });
    await addTransfer(userId, cash, bank, { occurredOn: "2026-02-01" });
    expect(await earliestEntryDate(userId)).toBe("2026-05-01");
    await addTransfer(userId, cash, bank, { occurredOn: "2026-01-15", fee: "1.00" });
    expect(await earliestEntryDate(userId)).toBe("2026-01-15");
  });

  test("one user's earliest date never comes from another user's entries", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    await addTransaction(userA, await createAccount(userA, "Cash"), { occurredOn: "2020-01-01" });
    await addTransaction(userB, await createAccount(userB, "Cash"), { occurredOn: "2026-06-01" });
    expect(await earliestEntryDate(userB)).toBe("2026-06-01");
    expect(await earliestEntryDate(userA)).toBe("2020-01-01");
    expect(await earliestEntryDate(randomUUID())).toBeNull();
  });
});

describe("sumByCategory (unit 5.2)", () => {
  test("groups by type, category, currency and date with the category's name; no category and fees are null", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, "Cash");
    const bank = await createAccount(userId, "Bank");
    const usd = await createAccount(userId, "Dollars", "USD");
    const groceries = await categoryId(userId, "expense", "Groceries");
    const salary = await categoryId(userId, "income", "Salary");
    await addTransaction(userId, cash, { amount: "12.50", categoryId: groceries, occurredOn: "2026-12-03" });
    await addTransaction(userId, bank, { amount: "7.50", categoryId: groceries, occurredOn: "2026-12-03" });
    await addTransaction(userId, usd, { amount: "4.00", currency: "USD", categoryId: groceries, occurredOn: "2026-12-03" });
    await addTransaction(userId, cash, { amount: "3.00", occurredOn: "2026-12-04" });
    await addTransaction(userId, bank, { type: "income", amount: "4000.00", categoryId: salary, occurredOn: "2026-12-01" });
    // A transfer's sides never count; its fee is an expense with no category.
    await addTransfer(userId, cash, bank, { occurredOn: "2026-12-05", fee: "1.25" });
    // Outside the range.
    await addTransaction(userId, cash, { amount: "99.00", categoryId: groceries, occurredOn: "2026-11-30" });

    const sums = await sumByCategory(userId, { ...EMPTY_FILTERS, from: "2026-12-01", to: "2026-12-31" });
    const rows = sums
      .map((row) => [row.type, row.categoryName, row.currency, row.occurredOn, row.amount, row.count])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    expect(rows).toEqual([
      ["expense", "Groceries", "SGD", "2026-12-03", "20.0000", 2],
      ["expense", "Groceries", "USD", "2026-12-03", "4.0000", 1],
      ["expense", null, "SGD", "2026-12-04", "3.0000", 1],
      ["expense", null, "SGD", "2026-12-05", "1.2500", 1],
      ["income", "Salary", "SGD", "2026-12-01", "4000.0000", 1],
    ]);
    expect(sums.find((row) => row.categoryName === "Salary")?.categoryId).toBe(salary);
    expect(sums.filter((row) => row.categoryName === null).every((row) => row.categoryId === null)).toBe(true);
  });

  test("adds up to sumHistory for the same filters, so a chart always equals its card", async () => {
    const userId = randomUUID();
    const cash = await createAccount(userId, "Cash");
    const bank = await createAccount(userId, "Bank");
    const rent = await categoryId(userId, "expense", "Rent");
    await addTransaction(userId, cash, { amount: "1200.00", categoryId: rent, occurredOn: "2026-10-01" });
    await addTransaction(userId, cash, { amount: "15.10", occurredOn: "2026-10-02" });
    await addTransfer(userId, cash, bank, { occurredOn: "2026-10-03", fee: "0.40" });
    const filters = { ...EMPTY_FILTERS, from: "2026-10-01", to: "2026-10-31" };
    const total = (rows: { amount: string }[]) =>
      rows.reduce((cents, row) => cents + BigInt(row.amount.replace(".", "")), BigInt(0)).toString();
    expect(total(await sumByCategory(userId, filters))).toBe(total(await sumHistory(userId, filters)));
    expect(await sumByCategory(userId, { ...filters, type: "transfer" })).toEqual([]);
  });

  test("one user's category sums never include another user's entries or category names", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const cashA = await createAccount(userA, "Cash");
    const cashB = await createAccount(userB, "Cash");
    const travelA = await categoryId(userA, "expense", "Travel");
    await addTransaction(userA, cashA, { amount: "800.00", categoryId: travelA, occurredOn: "2026-12-02" });
    await addTransaction(userB, cashB, { amount: "5.00", occurredOn: "2026-12-02" });
    const range = { ...EMPTY_FILTERS, from: "2026-12-01", to: "2026-12-31" };
    const sumsB = await sumByCategory(userB, range);
    expect(sumsB.map((row) => [row.categoryName, row.amount])).toEqual([[null, "5.0000"]]);
    // Even asked for A's category, B gets nothing of A's.
    expect(await sumByCategory(userB, { ...range, categoryId: travelA })).toEqual([]);
    expect(await sumByCategory(randomUUID(), range)).toEqual([]);
    expect((await sumByCategory(userA, range)).map((row) => row.categoryName)).toEqual(["Travel"]);
  });
});

describe("changing the preferred currency (unit 3.3, success criterion 4)", () => {
  async function stored(userId: string) {
    const transactions = await client.query(
      `select id, type::text, amount::text, currency, occurred_on::text, account_id, updated_at::text
       from transactions where user_id = $1 order by id`,
      [userId],
    );
    const accounts = await client.query(
      `select id, currency, opening_balance::text, updated_at::text from accounts where user_id = $1 order by id`,
      [userId],
    );
    const transfers = await client.query(
      `select id, from_amount::text, from_currency, to_amount::text, to_currency, updated_at::text
       from transfers where user_id = $1 order by id`,
      [userId],
    );
    return { transactions: transactions.rows, accounts: accounts.rows, transfers: transfers.rows };
  }

  test("saving a new preferred currency leaves every stored entry unchanged", async () => {
    const before = await stored(s.userId);
    expect(before.transactions.length).toBeGreaterThan(0);
    await saveProfile(s.userId, { displayName: null, preferredCurrency: "PHP" });
    await saveProfile(s.userId, { displayName: null, preferredCurrency: "JPY" });
    expect((await getProfile(s.userId)).preferredCurrency).toBe("JPY");
    expect(await stored(s.userId)).toEqual(before);
  });
});
