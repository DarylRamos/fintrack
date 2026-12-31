import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { createBudget, deleteBudget, updateBudget } from "@/lib/db/budgets";
import { listCategories } from "@/lib/db/categories";
import { createNotification, deleteNotification, listNotifications } from "@/lib/db/notifications";
import {
  getNotificationPreferences,
  getProfile,
  saveNotificationPreferences,
  saveProfile,
} from "@/lib/db/profiles";
import { createRule, listDueRules, postRuleEntry } from "@/lib/db/recurring-rules";
import { createTransaction, deleteTransaction, updateTransaction } from "@/lib/db/transactions";
import type { CurrencyCode } from "@/lib/money/currencies";
import { raiseAlerts, savedEntry } from "@/lib/notifications/raise";
import type { SavedEntry } from "@/lib/notifications/rules";
import { postDueEntries } from "@/lib/recurring/posting";
import type { TransactionValues } from "@/lib/validation/transaction";

import { accountFor } from "./fixtures";

// Raising alerts on CI's throwaway Postgres (unit 6.3): the budget and large-transaction rules through the real data
// layer, each alert once (also from two saves at once, and after the user deleted it), the preferences and their
// conversion, the daily job, and the cross-user test. The exchange rates are a fake table (EUR-based: SGD 1.5, USD
// 1), so no other file's rates matter. Fresh random user IDs keep it independent of other runs. See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Tests.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/fx/index", async () => {
  const { fakeLookup } = await import("../unit/fx-rate-lookup-fake");
  const lookup = fakeLookup({ SGD: { "2026-12-24": "1.5" }, USD: { "2026-12-24": "1" } });
  return { getRateLookup: () => lookup };
});

const client = new Client({ connectionString: process.env.DIRECT_URL });
// 27 Dec 2026, 13:00 in Singapore.
const NOW = new Date("2026-12-27T05:00:00.000Z");

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

function ok<T extends object>(result: T | null): Exclude<T, { error: unknown }> {
  if (result === null || "error" in result) {
    throw new Error("The set-up was refused.");
  }
  return result as Exclude<T, { error: unknown }>;
}

// A user in SGD with a Groceries budget of 400 at 80%.
async function newUser(large?: string) {
  const userId = randomUUID();
  await saveProfile(userId, { displayName: null, preferredCurrency: "SGD" });
  if (large) {
    ok(await saveNotificationPreferences(userId, prefs({ significantAlerts: true, amount: large })));
  }
  const categories = await listCategories(userId);
  const category = (name: string) => categories.find((item) => item.type === "expense" && item.name === name)!.id;
  const groceries = category("Groceries");
  const limit = { categoryId: groceries, amount: "400.00", currency: "SGD" as const, alertPercent: 80, repeats: true };
  const budget = ok(await createBudget(userId, limit, "2026-12"));
  return { userId, groceries, other: category("Transport"), limit, budgetId: budget.id };
}

function prefs(change: Partial<Parameters<typeof saveNotificationPreferences>[1]> = {}) {
  return { budgetAlerts: true, significantAlerts: false, amount: "", currency: "SGD" as const, ...change };
}

async function add(userId: string, amount: string, change: Partial<TransactionValues> = {}): Promise<SavedEntry> {
  const currency: CurrencyCode = change.currency ?? "SGD";
  return savedEntry(
    ok(
      await createTransaction(userId, {
        type: "expense",
        amount,
        currency,
        occurredOn: "2026-12-26",
        description: "Shop",
        accountId: await accountFor(userId, currency),
        categoryId: null,
        tags: [],
        ...change,
      }),
    ),
  );
}

async function spend(userId: string, amount: string, change: Partial<TransactionValues> = {}, now = NOW): Promise<number> {
  return raiseAlerts(userId, [await add(userId, amount, change)], now);
}

async function kinds(userId: string): Promise<string[]> {
  return (await listNotifications(userId, 1)).items.map((item) => item.kind).sort();
}

describe("budget alerts", () => {
  test("nearing, then over, each once, with the figures of that moment", async () => {
    const { userId, groceries: categoryId, budgetId } = await newUser();
    expect(await spend(userId, "319.99", { categoryId })).toBe(0);
    expect(await spend(userId, "8.01", { categoryId })).toBe(1);
    expect((await listNotifications(userId, 1)).items).toEqual([
      {
        id: expect.any(String),
        kind: "budget_nearing",
        subject: "Groceries",
        amount: "328.00",
        currency: "SGD",
        read: false,
        createdAt: expect.any(String),
        budgetId,
        limit: "400.00",
        month: "2026-12",
      },
    ]);
    expect(await spend(userId, "10.00", { categoryId })).toBe(0);
    expect(await spend(userId, "87.00", { categoryId })).toBe(1);
    expect(await spend(userId, "50.00", { categoryId })).toBe(0);
    expect(await kinds(userId)).toEqual(["budget_nearing", "budget_over"]);
  });

  test("a jump past the limit raises only over; a deleted one never comes back; the next month starts again", async () => {
    const { userId, groceries: categoryId } = await newUser();
    expect(await spend(userId, "500.00", { categoryId })).toBe(1);
    const [alert] = (await listNotifications(userId, 1)).items;
    expect(alert.kind).toBe("budget_over");
    await deleteNotification(userId, alert.id);
    expect(await spend(userId, "10.00", { categoryId })).toBe(0);
    expect(await kinds(userId)).toEqual([]);
    const january = new Date("2027-01-02T05:00:00.000Z");
    expect(await spend(userId, "350.00", { categoryId, occurredOn: "2027-01-02" }, january)).toBe(1);
    expect(await kinds(userId)).toEqual(["budget_nearing"]);
  });

  test("other months, other categories, income and no category raise nothing; an edit into the category does", async () => {
    const { userId, groceries: categoryId, other } = await newUser();
    for (const change of [
      { categoryId, occurredOn: "2026-11-30" },
      { categoryId, occurredOn: "2027-01-01" },
      { categoryId: other },
      {},
      { type: "income" as const },
    ]) {
      expect(await spend(userId, "900.00", change)).toBe(0);
    }
    const entry = await add(userId, "900.00", { categoryId: other });
    const edited = ok(
      await updateTransaction(userId, entry.id, {
        type: "expense",
        amount: "350.00",
        currency: "SGD",
        occurredOn: "2026-12-26",
        description: "Shop",
        accountId: await accountFor(userId, "SGD"),
        categoryId,
        tags: [],
      }),
    );
    expect(await raiseAlerts(userId, [savedEntry(edited)], NOW)).toBe(1);
  });

  test("the month is Singapore's: 31 Dec 16:30 UTC is already January", async () => {
    const { userId, groceries: categoryId } = await newUser();
    const newYear = new Date("2026-12-31T16:30:00.000Z");
    expect(await spend(userId, "900.00", { categoryId }, newYear)).toBe(0);
    expect(await spend(userId, "900.00", { categoryId, occurredOn: "2027-01-01" }, newYear)).toBe(1);
  });

  test("another currency is converted (USD 1 is SGD 1.5); one with no rate raises nothing", async () => {
    const { userId, groceries: categoryId } = await newUser("1.00");
    expect(await spend(userId, "900.00", { categoryId, currency: "PHP" })).toBe(0);
    // Large, and 330 of 400.
    expect(await spend(userId, "220.00", { categoryId, currency: "USD" })).toBe(2);
    expect((await listNotifications(userId, 1)).items.find((item) => item.kind === "budget_nearing")?.amount).toBe("330.00");
  });

  test("a budget saved already past its level waits for the next expense (Question D)", async () => {
    const { userId, groceries: categoryId, budgetId, limit } = await newUser();
    expect(await spend(userId, "100.00", { categoryId })).toBe(0);
    ok(await updateBudget(userId, budgetId, { ...limit, amount: "50.00" }, "2026-12"));
    expect(await kinds(userId)).toEqual([]);
    expect(await spend(userId, "1.00", { categoryId })).toBe(1);
  });

  test("two saves at the same moment give one alert", async () => {
    const { userId, groceries: categoryId } = await newUser();
    const entries = [await add(userId, "300.00", { categoryId }), await add(userId, "300.00", { categoryId })];
    const raised = await Promise.all([...entries, ...entries].map((entry) => raiseAlerts(userId, [entry], NOW)));
    expect(raised.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect(await kinds(userId)).toEqual(["budget_over"]);
  });
});

describe("large-transaction alerts", () => {
  test("above the amount only, income and expense, once per transaction, on any date", async () => {
    const { userId } = await newUser("1000.00");
    expect(await spend(userId, "1000.00")).toBe(0);
    const entry = await add(userId, "1000.01", { occurredOn: "2020-01-01" });
    expect(await raiseAlerts(userId, [entry], NOW)).toBe(1);
    expect(await raiseAlerts(userId, [{ ...entry, amount: "5000.00" }], NOW)).toBe(0);
    expect(await spend(userId, "2000.00", { type: "income" })).toBe(1);
    expect((await listNotifications(userId, 1)).items.map((item) => "type" in item && [item.type, item.amount])).toEqual([
      ["income", "2000.00"],
      ["expense", "1000.01"],
    ]);
  });

  test("one entry can raise both kinds; each switch stops only its own", async () => {
    const { userId, groceries: categoryId } = await newUser("300.00");
    expect(await spend(userId, "500.00", { categoryId })).toBe(2);
    const second = await newUser("300.00");
    ok(await saveNotificationPreferences(second.userId, prefs({ budgetAlerts: false, significantAlerts: true, amount: "300.00" })));
    expect(await spend(second.userId, "500.00", { categoryId: second.groceries })).toBe(1);
    ok(await saveNotificationPreferences(second.userId, prefs()));
    expect(await spend(second.userId, "500.00", { categoryId: second.groceries })).toBe(1);
    expect(await kinds(second.userId)).toEqual(["budget_over", "significant_transaction"]);
  });

  test("one deleted meanwhile raises nothing, and throws nothing", async () => {
    const { userId, budgetId } = await newUser("10.00");
    const entry = await add(userId, "50.00");
    await deleteTransaction(userId, entry.id);
    expect(await raiseAlerts(userId, [entry], NOW)).toBe(0);
    await deleteBudget(userId, budgetId, "2026-12");
    const about = { kind: "budget_over", budgetId, subject: "Groceries", amount: "1", currency: "SGD", limit: "1", monthStart: "2026-12-01" } as const;
    expect(await createNotification(userId, about)).toBe(false);
  });
});

describe("the preferences", () => {
  test("the defaults without a row; the amount is kept while off", async () => {
    const userId = randomUUID();
    const defaults = { currency: "USD", budgetAlerts: true, significantAlerts: false, significantAmount: null };
    expect(await getNotificationPreferences(userId)).toEqual(defaults);
    const input = { budgetAlerts: false, significantAlerts: true, amount: "750.00", currency: "USD" as const };
    const on = { currency: "USD", budgetAlerts: false, significantAlerts: true, significantAmount: "750.00" };
    expect(await saveNotificationPreferences(userId, input)).toEqual(on);
    const off = { ...on, significantAlerts: false };
    expect(await saveNotificationPreferences(userId, { ...input, significantAlerts: false, amount: "" })).toEqual(off);
    expect(await getNotificationPreferences(userId)).toEqual(off);
  });

  test("a stale currency is refused; saving the profile leaves them alone", async () => {
    const { userId } = await newUser("1000.00");
    expect(await saveNotificationPreferences(userId, prefs({ currency: "EUR" as never }))).toEqual({ error: "currency" });
    await saveProfile(userId, { displayName: "Ada", preferredCurrency: "SGD" });
    expect(await getNotificationPreferences(userId)).toMatchObject({ significantAlerts: true, significantAmount: "1000.00" });
  });

  test("a new preferred currency converts the amount with the limits, or saves nothing at all", async () => {
    const { userId, budgetId } = await newUser("1000.00");
    const change = (rates: { fromRate: string; toRate: string } | null, to: CurrencyCode = "EUR") =>
      saveProfile(userId, { displayName: null, preferredCurrency: to }, { expectedCurrency: "SGD", rates });
    const unchanged = async () => {
      expect((await getProfile(userId)).preferredCurrency).toBe("SGD");
      expect((await getNotificationPreferences(userId)).significantAmount).toBe("1000.00");
      const { rows } = await client.query("select limit_amount::text, currency from budget_limits where user_id = $1", [userId]);
      expect(rows).toEqual([{ limit_amount: "400.0000", currency: "SGD" }]);
    };
    expect(await change(null)).toEqual({ error: "no-rate", needs: "both" });
    await unchanged();
    // The limit would fit; the amount wouldn't.
    ok(await saveNotificationPreferences(userId, prefs({ significantAlerts: true, amount: "900000000000.00" })));
    expect(await change({ fromRate: "1", toRate: "2" })).toEqual({ error: "too-large", category: null });
    ok(await saveNotificationPreferences(userId, prefs({ significantAlerts: true, amount: "1000.00" })));
    await unchanged();
    expect(await change({ fromRate: "1.5", toRate: "1" })).toMatchObject({ preferredCurrency: "EUR" });
    expect(await getNotificationPreferences(userId)).toMatchObject({ currency: "EUR", significantAmount: "666.67" });

    await deleteBudget(userId, budgetId, "2026-12");
    expect(await saveProfile(userId, { displayName: null, preferredCurrency: "SGD" })).toEqual({ error: "no-rate", needs: "amount" });
  });

  test("the table's own checks", async () => {
    const { userId } = await newUser();
    const set = (sql: string) => client.query(`update profiles set ${sql} where id = $1`, [userId]);
    await expect(set("significant_alerts = true")).rejects.toMatchObject({ constraint: "profiles_significant_alerts_need_amount" });
    for (const amount of ["0", "-1", "1000000000000"]) {
      await expect(set(`significant_amount = ${amount}`)).rejects.toMatchObject({ constraint: "profiles_significant_amount_range" });
    }
  });
});

test("the daily job raises them for the entries it adds, late ones too, and a second run raises nothing", async () => {
  const { userId, groceries: categoryId } = await newUser("300.00");
  const rule = ok(
    await createRule(
      userId,
      {
        type: "expense",
        amount: "350.00",
        currency: "SGD",
        accountId: await accountFor(userId, "SGD"),
        categoryId,
        description: "Veg box",
        startsOn: "2026-12-24",
        unit: "day",
        count: 2,
        endsKind: "never",
        endsOn: null,
        endsAfter: null,
      },
      "2026-12-20",
    ),
  );
  // Only this file's rule: other files' may be due too.
  const listDue: typeof listDueRules = async (...args) => (await listDueRules(...args)).filter((due) => due.id === rule.id);
  const run = () => postDueEntries({ store: { listDue, post: postRuleEntry }, alert: raiseAlerts, now: () => NOW, pageSize: 1_000 });
  // The 24th and the 26th: two large ones, and the budget straight past its limit.
  expect((await run()).result).toMatchObject({ added: 2, alerts: 3, alertsFailed: 0 });
  expect((await run()).result).toMatchObject({ added: 0, alerts: 0 });
  expect(await kinds(userId)).toEqual(["budget_over", "significant_transaction", "significant_transaction"]);
});

test("cross-user: one user's save never reads or raises against another's", async () => {
  const owner = await newUser("10.00");
  const other = await newUser();
  await add(owner.userId, "390.00", { categoryId: owner.groceries });
  const entry = await add(other.userId, "50.00", { categoryId: other.groceries });
  // Their own 50 of 400, with large alerts off: neither the owner's spending nor preferences count.
  expect(await raiseAlerts(other.userId, [entry], NOW)).toBe(0);
  // The owner's entry or category under another user's ID raises nothing for either.
  expect(await raiseAlerts(owner.userId, [{ ...entry, amount: "999.00" }], NOW)).toBe(0);
  expect(await raiseAlerts(other.userId, [{ ...entry, categoryId: owner.groceries }], NOW)).toBe(0);
  expect(await kinds(owner.userId)).toEqual([]);
  expect(await kinds(other.userId)).toEqual([]);
  ok(await saveNotificationPreferences(other.userId, prefs({ budgetAlerts: false })));
  expect(await getNotificationPreferences(owner.userId)).toMatchObject({ budgetAlerts: true, significantAmount: "10.00" });
});
