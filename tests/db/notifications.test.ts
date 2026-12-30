import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { createAccount, deleteAccount, setAccountArchived } from "@/lib/db/accounts";
import { createBudget, deleteBudget } from "@/lib/db/budgets";
import { listCategories } from "@/lib/db/categories";
import {
  countUnread,
  deleteNotification,
  latestNotifications,
  listNotifications,
  markAllRead,
  markRead,
  markUnread,
  NOTIFICATIONS_PAGE_SIZE,
} from "@/lib/db/notifications";
import { saveProfile } from "@/lib/db/profiles";
import { createTransaction, deleteTransaction } from "@/lib/db/transactions";
import { createTransfer, deleteTransfer } from "@/lib/db/transfers";

import { accountFor } from "./fixtures";

// Notifications on CI's throwaway Postgres (unit 6.2): the order and pages, the unread count, marking and
// deleting, going with their budget or transaction, the cross-user test (success criterion 9), and the table's own
// guards. The app can't create one until unit 6.3, so rows are inserted with raw SQL (pg). Fresh random user IDs
// keep it independent of other runs. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Tests.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

interface Raw {
  kind: string;
  budget_id: string | null;
  transaction_id: string | null;
  subject: string;
  amount: string;
  currency: string;
  limit_amount: string | null;
  budget_month: string | null;
  transaction_type: string | null;
  created_at: string;
}

async function insert(userId: string, row: Raw): Promise<string> {
  const result = await client.query<{ id: string }>(
    `insert into notifications (user_id, kind, budget_id, transaction_id, subject, amount, currency, limit_amount,
       budget_month, transaction_type, created_at)
     values ($1, $2::notification_kind, $3, $4, $5, $6, $7, $8, $9::date, $10::transaction_type, $11)
     returning id::text as id`,
    [
      userId,
      row.kind,
      row.budget_id,
      row.transaction_id,
      row.subject,
      row.amount,
      row.currency,
      row.limit_amount,
      row.budget_month,
      row.transaction_type,
      row.created_at,
    ],
  );
  return result.rows[0].id;
}

function aboutBudget(budgetId: string, overrides: Partial<Raw> = {}): Raw {
  return {
    kind: "budget_over",
    budget_id: budgetId,
    transaction_id: null,
    subject: "Groceries",
    amount: "425",
    currency: "SGD",
    limit_amount: "400",
    budget_month: "2026-12-01",
    transaction_type: null,
    created_at: "2026-12-10T00:00:00.000Z",
    ...overrides,
  };
}

function aboutTransaction(transactionId: string, overrides: Partial<Raw> = {}): Raw {
  return {
    kind: "significant_transaction",
    budget_id: null,
    transaction_id: transactionId,
    subject: "Laptop",
    amount: "2400",
    currency: "SGD",
    limit_amount: null,
    budget_month: null,
    transaction_type: "expense",
    created_at: "2026-12-11T00:00:00.000Z",
    ...overrides,
  };
}

function ok<T extends object>(result: T): Exclude<T, { error: unknown }> {
  if ("error" in result) {
    throw new Error("The set-up was refused.");
  }
  return result as Exclude<T, { error: unknown }>;
}

async function newUser() {
  const userId = randomUUID();
  await saveProfile(userId, { displayName: null, preferredCurrency: "SGD" });
  const category = (await listCategories(userId)).find((item) => item.type === "expense" && item.name === "Groceries")!;
  const budget = ok(
    await createBudget(
      userId,
      { categoryId: category.id, amount: "400.00", currency: "SGD", alertPercent: 80, repeats: true },
      "2026-12",
    ),
  );
  const transaction = await addExpense(userId, await accountFor(userId, "SGD"));
  return { userId, budgetId: budget.id, transactionId: transaction };
}

async function addExpense(userId: string, accountId: string): Promise<string> {
  const created = await createTransaction(userId, {
    type: "expense",
    amount: "2400.00",
    currency: "SGD",
    occurredOn: "2026-12-11",
    description: "Laptop",
    accountId,
    categoryId: null,
    tags: [],
  });
  return ok(created).id;
}

// A budget's nth month: unit 6.3's key allows each kind once per budget and month.
function month(n: number): Partial<Raw> {
  return { budget_month: `${2000 + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}-01` };
}

async function ids(userId: string): Promise<string[]> {
  return (await listNotifications(userId, 1)).items.map((item) => item.id);
}

async function raw(id: string) {
  const result = await client.query<{ read_at: Date | null; deleted_at: Date | null }>(
    "select read_at, deleted_at from notifications where id = $1",
    [id],
  );
  return result.rows[0];
}

describe("the list and the count", () => {
  test("newest first, with each kind's own fields", async () => {
    const { userId, budgetId, transactionId } = await newUser();
    const first = await insert(userId, aboutBudget(budgetId));
    const second = await insert(userId, aboutTransaction(transactionId));
    expect(await listNotifications(userId, 1)).toEqual({
      items: [
        {
          id: second,
          kind: "significant_transaction",
          subject: "Laptop",
          amount: "2400.00",
          currency: "SGD",
          read: false,
          createdAt: "2026-12-11T00:00:00.000Z",
          transactionId,
          type: "expense",
        },
        {
          id: first,
          kind: "budget_over",
          subject: "Groceries",
          amount: "425.00",
          currency: "SGD",
          read: false,
          createdAt: "2026-12-10T00:00:00.000Z",
          budgetId,
          limit: "400.00",
          month: "2026-12",
        },
      ],
      total: 2,
      unread: 2,
      page: 1,
      pageCount: 1,
      newestAt: "2026-12-11T00:00:00.000Z",
    });
  });

  test("none at all", async () => {
    expect(await listNotifications(randomUUID(), 3)).toEqual({
      items: [],
      total: 0,
      unread: 0,
      page: 1,
      pageCount: 1,
      newestAt: null,
    });
  });

  test("pages of 50 with no row twice, even at one moment; past the end is the last page", async () => {
    const { userId, budgetId } = await newUser();
    const count = NOTIFICATIONS_PAGE_SIZE + 5;
    for (let index = 0; index < count; index += 1) {
      await insert(userId, aboutBudget(budgetId, month(index)));
    }
    const one = await listNotifications(userId, 1);
    const two = await listNotifications(userId, 2);
    expect([one.items.length, two.items.length, two.pageCount, two.total]).toEqual([50, 5, 2, count]);
    expect(new Set([...one.items, ...two.items].map((item) => item.id)).size).toBe(count);
    expect(await listNotifications(userId, 99)).toEqual(two);
    expect(await latestNotifications(userId)).toEqual({
      items: one.items.slice(0, 5),
      unread: count,
      newestAt: one.newestAt,
    });
  });

  test("the filter keeps to its own, with its own total; the panel puts unread ones first", async () => {
    const { userId, budgetId } = await newUser();
    const made: string[] = [];
    for (let day = 10; day < 17; day += 1) {
      made.push(await insert(userId, aboutBudget(budgetId, { ...month(day), created_at: `2026-12-${day}T00:00:00.000Z` })));
    }
    // Read: all but the 11th and the 13th.
    for (const index of [0, 2, 4, 5, 6]) {
      await markRead(userId, made[index]);
    }
    const shown = async (filter: "all" | "unread" | "read", page = 1) => {
      const list = await listNotifications(userId, page, filter);
      return { days: list.items.map((item) => made.indexOf(item.id)), total: list.total, unread: list.unread };
    };
    expect(await shown("unread")).toEqual({ days: [3, 1], total: 2, unread: 2 });
    expect(await shown("unread", 9)).toEqual({ days: [3, 1], total: 2, unread: 2 });
    expect(await shown("read")).toEqual({ days: [6, 5, 4, 2, 0], total: 5, unread: 2 });
    expect((await shown("all")).total).toBe(7);
    // Mark all reaches the newest one, whatever is shown.
    const newestAt = "2026-12-16T00:00:00.000Z";
    expect((await listNotifications(userId, 1, "unread")).newestAt).toBe(newestAt);
    const latest = await latestNotifications(userId);
    expect(latest.items.map((item) => made.indexOf(item.id))).toEqual([3, 1, 6, 5, 4]);
    expect(latest).toMatchObject({ unread: 2, newestAt });
    await deleteNotification(userId, made[3]);
    expect(await shown("unread")).toEqual({ days: [1], total: 1, unread: 1 });
  });
});

describe("marking and deleting", () => {
  test("read keeps the first time; unread clears it", async () => {
    const { userId, budgetId } = await newUser();
    const id = await insert(userId, aboutBudget(budgetId));
    expect(await countUnread(userId)).toBe(1);
    expect(await markRead(userId, id)).toBe(true);
    const { read_at: first } = await raw(id);
    expect(first).not.toBeNull();
    expect(await markRead(userId, id)).toBe(true);
    expect((await raw(id)).read_at).toEqual(first);
    expect(await countUnread(userId)).toBe(0);
    expect(await markUnread(userId, id)).toBe(true);
    expect((await raw(id)).read_at).toBeNull();
    expect(await countUnread(userId)).toBe(1);
  });

  test("mark all leaves one raised since the page was rendered unread", async () => {
    const { userId, budgetId } = await newUser();
    await insert(userId, aboutBudget(budgetId));
    await insert(userId, aboutBudget(budgetId, { ...month(1), created_at: "2026-12-12T00:00:00.000Z" }));
    const { newestAt } = await listNotifications(userId, 1);
    const later = await insert(userId, aboutBudget(budgetId, { ...month(2), created_at: "2026-12-12T00:00:00.001Z" }));
    await markAllRead(userId, newestAt!);
    expect(await countUnread(userId)).toBe(1);
    expect((await listNotifications(userId, 1)).items.filter((item) => !item.read).map((item) => item.id)).toEqual([later]);
  });

  test("a deleted one is gone everywhere and can't be marked, but its row stays", async () => {
    const { userId, budgetId } = await newUser();
    const id = await insert(userId, aboutBudget(budgetId));
    const kept = await insert(userId, aboutBudget(budgetId, month(1)));
    expect(await deleteNotification(userId, id)).toBe(true);
    expect(await ids(userId)).toEqual([kept]);
    expect(await countUnread(userId)).toBe(1);
    expect(await markRead(userId, id)).toBe(false);
    expect(await markUnread(userId, id)).toBe(false);
    expect(await deleteNotification(userId, id)).toBe(false);
    await markAllRead(userId, "2027-01-01T00:00:00.000Z");
    expect(await raw(id)).toEqual({ read_at: null, deleted_at: expect.any(Date) });
  });
});

describe("going with their budget or transaction (Question C)", () => {
  test("a deleted budget or transaction takes exactly its own", async () => {
    const { userId, budgetId, transactionId } = await newUser();
    await insert(userId, aboutBudget(budgetId));
    const about = await insert(userId, aboutTransaction(transactionId));
    expect(await deleteBudget(userId, budgetId, "2026-12")).toBe(true);
    expect(await ids(userId)).toEqual([about]);
    expect(await deleteTransaction(userId, transactionId)).toBe(true);
    expect(await ids(userId)).toEqual([]);
  });

  test("a deleted transfer takes its fee's, and an account deleted with its entries takes theirs", async () => {
    const { userId, budgetId, transactionId } = await newUser();
    const [a, b] = [
      ok(await createAccount(userId, { name: "A", kind: "bank", currency: "SGD", openingBalance: "0" })),
      ok(await createAccount(userId, { name: "B", kind: "bank", currency: "SGD", openingBalance: "0" })),
    ];
    const kept = [
      await insert(userId, aboutTransaction(transactionId, { created_at: "2026-12-14T00:00:00.000Z" })),
      await insert(userId, aboutBudget(budgetId)),
    ];
    const moved = ok(
      await createTransfer(userId, {
        fromAccountId: a.id,
        toAccountId: b.id,
        fromCurrency: "SGD",
        toCurrency: "SGD",
        amount: "30.00",
        toAmount: "30.00",
        fee: "1.00",
        occurredOn: "2026-12-11",
        note: null,
      }),
    );
    await insert(userId, aboutTransaction(moved.fee!.transactionId, { subject: "Transfer fee", amount: "1" }));
    expect((await ids(userId)).length).toBe(3);
    expect(await deleteTransfer(userId, moved.id)).toBe(true);
    expect(await ids(userId)).toEqual(kept);

    await insert(userId, aboutTransaction(await addExpense(userId, a.id)));
    await setAccountArchived(userId, a.id, true);
    expect(await deleteAccount(userId, a.id, { deleteHistory: true, confirmName: "A" })).toBe("deleted");
    expect(await ids(userId)).toEqual(kept);
  });
});

test("cross-user", async () => {
  const owner = await newUser();
  const other = await newUser();
  const id = await insert(owner.userId, aboutBudget(owner.budgetId));

  expect((await listNotifications(other.userId, 1)).total).toBe(0);
  expect(await countUnread(other.userId)).toBe(0);
  expect(await latestNotifications(other.userId)).toEqual({ items: [], unread: 0, newestAt: null });
  expect(await markRead(other.userId, id)).toBe(false);
  await markAllRead(other.userId, "2027-01-01T00:00:00.000Z");
  expect(await deleteNotification(other.userId, id)).toBe(false);
  expect(await raw(id)).toEqual({ read_at: null, deleted_at: null });
  await markRead(owner.userId, id);
  expect(await markUnread(other.userId, id)).toBe(false);
  expect((await raw(id)).read_at).not.toBeNull();

  // An alert about another user's row is refused by the database itself.
  await expect(insert(other.userId, aboutBudget(owner.budgetId))).rejects.toMatchObject({
    constraint: "notifications_budget_id_user_id_fkey",
  });
  await expect(insert(other.userId, aboutTransaction(owner.transactionId))).rejects.toMatchObject({
    constraint: "notifications_transaction_id_user_id_fkey",
  });
});

test("the table's own checks", async () => {
  const { userId, budgetId, transactionId } = await newUser();
  const refused: [Raw, string][] = [
    [aboutBudget(budgetId, { limit_amount: null }), "notifications_kind_fields"],
    [aboutBudget(budgetId, { budget_month: null }), "notifications_kind_fields"],
    [aboutBudget(budgetId, { budget_id: null }), "notifications_kind_fields"],
    [aboutBudget(budgetId, { transaction_id: transactionId }), "notifications_kind_fields"],
    [aboutBudget(budgetId, { transaction_type: "expense" }), "notifications_kind_fields"],
    [aboutTransaction(transactionId, { transaction_id: null }), "notifications_kind_fields"],
    [aboutTransaction(transactionId, { transaction_type: null }), "notifications_kind_fields"],
    [aboutTransaction(transactionId, { budget_id: budgetId }), "notifications_kind_fields"],
    [aboutTransaction(transactionId, { limit_amount: "1" }), "notifications_kind_fields"],
    [aboutTransaction(transactionId, { subject: "  " }), "notifications_subject_not_blank"],
    [aboutTransaction(transactionId, { amount: "0" }), "notifications_amount_positive"],
    [aboutBudget(budgetId, { limit_amount: "0" }), "notifications_limit_amount_range"],
    [aboutBudget(budgetId, { limit_amount: "1000000000000" }), "notifications_limit_amount_range"],
    [aboutBudget(budgetId, { currency: "sgd" }), "notifications_currency_format"],
    [aboutBudget(budgetId, { budget_month: "2026-12-02" }), "notifications_budget_month_first_day"],
  ];
  for (const [row, constraint] of refused) {
    await expect(insert(userId, row)).rejects.toMatchObject({ constraint });
  }
  expect(await ids(userId)).toEqual([]);
});
