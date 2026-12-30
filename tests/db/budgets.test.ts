import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import {
  type BudgetView,
  countBudgets,
  createBudget as createOrRefuse,
  deleteBudget,
  getBudget,
  listBudgets,
  updateBudget,
} from "@/lib/db/budgets";
import { listCategories } from "@/lib/db/categories";
import { sumByCategory } from "@/lib/db/history";
import { createNotification } from "@/lib/db/notifications";
import { getProfile, saveProfile } from "@/lib/db/profiles";
import { createTransaction } from "@/lib/db/transactions";
import type { CurrencyCode } from "@/lib/money/currencies";
import type { BudgetValues } from "@/lib/validation/budget";
import { EMPTY_FILTERS } from "@/lib/validation/history";

import { accountFor } from "./fixtures";

// Budgets on CI's throwaway Postgres (unit 6.1): the data layer (add, list, read, edit, delete), one budget per
// category, the limit always in the preferred currency (a save in another is refused; changing the preferred
// currency converts every limit in the profile's own database transaction, or refuses and saves nothing), the
// month's usage read (sumByCategory, unchanged), the cross-user test (success criterion 9), and the table's own
// guards in raw SQL (pg). Fresh random user IDs keep it independent of other runs. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Tests.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

// A new user whose preferred currency is `currency` (saved, so the row exists).
async function newUser(currency: CurrencyCode = "SGD"): Promise<string> {
  const userId = randomUUID();
  await saveProfile(userId, { displayName: null, preferredCurrency: currency });
  return userId;
}

async function categoryId(userId: string, name: string, type: "expense" | "income" = "expense"): Promise<string> {
  const found = (await listCategories(userId)).find((category) => category.name === name && category.type === type);
  if (!found) {
    throw new Error("missing starter category");
  }
  return found.id;
}

function values(category: string, overrides: Partial<BudgetValues> = {}): BudgetValues {
  return { categoryId: category, amount: "400.00", currency: "SGD", alertPercent: 80, repeats: true, ...overrides };
}

const MONTH = "2026-12";

async function createBudget(userId: string, input: BudgetValues, month = MONTH): Promise<BudgetView> {
  const result = await createOrRefuse(userId, input, month);
  if ("error" in result) {
    throw new Error(`The budget was refused: ${result.error}.`);
  }
  return result;
}

async function rawBudget(budgetId: string) {
  const result = await client.query<{ limit_amount: string; currency: string; alert_percent: number }>(
    "select limit_amount::text, currency, alert_percent from budget_limits where budget_id = $1 order by from_month desc",
    [budgetId],
  );
  return result.rows[0];
}

describe("add, list, read, edit and delete", () => {
  test("a budget is added, listed by category name and read back", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const dining = await categoryId(userId, "Dining out");
    const added = await createBudget(userId, values(groceries, { amount: "1200.50", alertPercent: 75 }));
    await createBudget(userId, values(dining));
    expect(added).toEqual({
      id: expect.any(String),
      category: { id: groceries, name: "Groceries" },
      limit: "1200.50",
      currency: "SGD",
      alertPercent: 75,
      repeats: true,
    });
    expect((await listBudgets(userId, MONTH)).map((budget) => budget.category.name)).toEqual(["Dining out", "Groceries"]);
    expect(await getBudget(userId, added.id, MONTH)).toEqual({ budget: added, ended: null });
    expect(await countBudgets(userId)).toBe(2);
    expect(await rawBudget(added.id)).toEqual({ limit_amount: "1200.5000", currency: "SGD", alert_percent: 75 });
  });

  test("a user who never saved a profile budgets in the default currency, and gets a profile row", async () => {
    const userId = randomUUID();
    const added = await createBudget(userId, values(await categoryId(userId, "Rent"), { currency: "USD" }));
    expect(added.currency).toBe("USD");
    expect(await getProfile(userId)).toEqual({ displayName: null, preferredCurrency: "USD" });
  });

  test("an edit changes the limit, alert level and toggle, never the category", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const added = await createBudget(userId, values(groceries));
    const change = { amount: "150.00", alertPercent: 100, repeats: false };
    expect(await updateBudget(userId, added.id, values(groceries, change), MONTH)).toEqual({
      ...added,
      limit: "150.00",
      alertPercent: 100,
      repeats: false,
    });
    const transport = await categoryId(userId, "Transport");
    expect(await updateBudget(userId, added.id, values(transport), MONTH)).toBeNull();
    expect((await getBudget(userId, added.id, MONTH))?.budget.category.id).toBe(groceries);
  });

  test("delete removes the budget and no transaction", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const added = await createBudget(userId, values(groceries));
    const account = await accountFor(userId, "SGD");
    await createTransaction(userId, {
      type: "expense",
      amount: "12.00",
      currency: "SGD",
      occurredOn: "2026-12-05",
      description: "Market",
      accountId: account,
      categoryId: groceries,
      tags: [],
    });
    expect(await deleteBudget(userId, added.id, MONTH)).toBe(true);
    expect(await getBudget(userId, added.id, MONTH)).toBeNull();
    expect(await deleteBudget(userId, added.id, MONTH)).toBe(false);
    const left = await client.query("select count(*)::int as n from transactions where user_id = $1", [userId]);
    expect(left.rows[0].n).toBe(1);
  });
});

describe("refusals", () => {
  test("one budget per category in a month", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    await createBudget(userId, values(groceries));
    expect(await createOrRefuse(userId, values(groceries), MONTH)).toEqual({ error: "taken" });
    expect(await createOrRefuse(userId, values(groceries), "2027-01")).toEqual({ error: "taken" });
    expect(await countBudgets(userId)).toBe(1);
  });

  test("two adds for one category at once: one is saved", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const results = await Promise.all([
      createOrRefuse(userId, values(groceries, { amount: "100.00" }), MONTH),
      createOrRefuse(userId, values(groceries, { amount: "200.00" }), MONTH),
    ]);
    expect(results.filter((result) => "error" in result)).toEqual([{ error: "taken" }]);
    expect(await listBudgets(userId, MONTH)).toHaveLength(1);
  });

  test("an income category, or one that doesn't exist, is refused", async () => {
    const userId = await newUser();
    expect(await createOrRefuse(userId, values(await categoryId(userId, "Salary", "income")), MONTH)).toEqual({ error: "category" });
    expect(await createOrRefuse(userId, values(randomUUID()), MONTH)).toEqual({ error: "category" });
  });

  test("a limit in a currency other than the preferred one is refused", async () => {
    const userId = await newUser("SGD");
    expect(await createOrRefuse(userId, values(await categoryId(userId, "Groceries"), { currency: "PHP" }), MONTH)).toEqual({
      error: "currency",
    });
    expect(await countBudgets(userId)).toBe(0);
  });
});

describe("budgets by month (unit 6.5)", () => {
  const limits = async (userId: string, month: string) =>
    (await listBudgets(userId, month)).map((budget) => [budget.category.name, budget.limit, budget.repeats]);

  test("with the toggle on it carries on; off, it is for its month only, and can be added again", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const travel = await categoryId(userId, "Travel");
    const once = await createBudget(userId, values(groceries, { repeats: false }), "2026-11");
    await createBudget(userId, values(travel), "2026-11");
    expect(await limits(userId, "2026-10")).toEqual([]);
    expect(await limits(userId, "2026-11")).toEqual([["Groceries", "400.00", false], ["Travel", "400.00", true]]);
    expect(await limits(userId, "2027-03")).toEqual([["Travel", "400.00", true]]);
    expect(await getBudget(userId, once.id, MONTH)).toMatchObject({ ended: "2026-11" });
    // The same budget takes it up again, after a gap, and November keeps its own.
    const again = await createBudget(userId, values(groceries, { amount: "90.00" }), "2027-01");
    expect(again.id).toBe(once.id);
    expect(await limits(userId, "2026-12")).toEqual([["Travel", "400.00", true]]);
    expect((await limits(userId, "2027-01"))[0]).toEqual(["Groceries", "90.00", true]);
    expect((await limits(userId, "2026-11"))[0]).toEqual(["Groceries", "400.00", false]);
  });

  test("an edit applies from its month on; a second one in the same month changes the same row", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const budget = await createBudget(userId, values(groceries), "2026-10");
    await updateBudget(userId, budget.id, values(groceries, { amount: "500.00" }), MONTH);
    await updateBudget(userId, budget.id, values(groceries, { amount: "550.00", repeats: false }), MONTH);
    expect(await limits(userId, "2026-11")).toMatchObject([["Groceries", "400.00", false]]);
    expect(await limits(userId, MONTH)).toEqual([["Groceries", "550.00", false]]);
    expect(await limits(userId, "2027-01")).toEqual([]);
    const { rows } = await client.query("select count(*)::int as n from budget_limits where budget_id = $1", [budget.id]);
    expect(rows[0].n).toBe(2);
    // Ended: it can't be changed or deleted any more.
    expect(await updateBudget(userId, budget.id, values(groceries), "2027-01")).toBeNull();
    expect(await deleteBudget(userId, budget.id, "2027-01")).toBe(false);
  });

  test("two edits at once leave one limit for the month", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const budget = await createBudget(userId, values(groceries), "2026-10");
    await Promise.all(
      ["500.00", "600.00"].map((amount) => updateBudget(userId, budget.id, values(groceries, { amount }), MONTH)),
    );
    expect(["500.00", "600.00"]).toContain((await listBudgets(userId, MONTH))[0].limit);
    expect(await limits(userId, "2026-11")).toMatchObject([["Groceries", "400.00", false]]);
  });

  test("a delete ends it the month before, with this month's alerts only", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const budget = await createBudget(userId, values(groceries), "2026-10");
    await updateBudget(userId, budget.id, values(groceries, { amount: "500.00" }), MONTH);
    for (const monthStart of ["2026-11-01", "2026-12-01"]) {
      await createNotification(userId, {
        kind: "budget_over",
        budgetId: budget.id,
        subject: "Groceries",
        amount: "600.00",
        currency: "SGD",
        limit: "500.00",
        monthStart,
      });
    }
    expect(await deleteBudget(userId, budget.id, MONTH)).toBe(true);
    expect(await limits(userId, MONTH)).toEqual([]);
    expect(await limits(userId, "2026-11")).toMatchObject([["Groceries", "400.00", false]]);
    expect(await getBudget(userId, budget.id, MONTH)).toMatchObject({ ended: "2026-11" });
    const { rows } = await client.query("select budget_month::text from notifications where user_id = $1", [userId]);
    expect(rows).toEqual([{ budget_month: "2026-11-01" }]);
  });

  test("a new preferred currency converts past months' limits too, or none", async () => {
    const userId = await newUser("SGD");
    const groceries = await categoryId(userId, "Groceries");
    const budget = await createBudget(userId, values(groceries, { amount: "140.00" }), "2026-10");
    await updateBudget(userId, budget.id, values(groceries, { amount: "280.00" }), MONTH);
    const to = (preferredCurrency: CurrencyCode, rates: { fromRate: string; toRate: string } | null) =>
      saveProfile(userId, { displayName: null, preferredCurrency }, { expectedCurrency: "SGD", rates });
    expect(await to("EUR", null)).toEqual({ error: "no-rate" });
    expect((await listBudgets(userId, "2026-11"))[0]).toMatchObject({ limit: "140.00", currency: "SGD" });
    await to("EUR", { fromRate: "1.4", toRate: "1" });
    expect((await listBudgets(userId, "2026-11"))[0]).toMatchObject({ limit: "100.00", currency: "EUR" });
    expect((await listBudgets(userId, MONTH))[0]).toMatchObject({ limit: "200.00", currency: "EUR" });
  });
});

describe("one user never reads, changes or deletes another's budgets", () => {
  test("cross-user", async () => {
    const owner = await newUser();
    const other = await newUser();
    const groceries = await categoryId(owner, "Groceries");
    const budget = await createBudget(owner, values(groceries));

    expect(await getBudget(other, budget.id, MONTH)).toBeNull();
    expect(await listBudgets(other, MONTH)).toEqual([]);
    expect(await countBudgets(other)).toBe(0);
    expect(await updateBudget(other, budget.id, values(await categoryId(other, "Groceries")), MONTH)).toBeNull();
    expect(await deleteBudget(other, budget.id, MONTH)).toBe(false);
    // The owner's category, used by the other user: the composite key refuses it.
    expect(await createOrRefuse(other, values(groceries), MONTH)).toEqual({ error: "category" });
    expect(await getBudget(owner, budget.id, MONTH)).toEqual({ budget, ended: null });
  });

  test("changing one user's currency never converts another's limits", async () => {
    const owner = await newUser("SGD");
    const other = await newUser("SGD");
    const mine = await createBudget(owner, values(await categoryId(owner, "Rent"), { amount: "1400.00" }));
    const theirs = await createBudget(other, values(await categoryId(other, "Rent"), { amount: "1400.00" }));
    await saveProfile(
      owner,
      { displayName: null, preferredCurrency: "EUR" },
      { expectedCurrency: "SGD", rates: { fromRate: "1.4", toRate: "1" } },
    );
    expect(await rawBudget(mine.id)).toMatchObject({ limit_amount: "1000.0000", currency: "EUR" });
    expect(await rawBudget(theirs.id)).toMatchObject({ limit_amount: "1400.0000", currency: "SGD" });
  });
});

describe("changing the preferred currency (Question C, Alternative)", () => {
  test("every limit is converted with the profile, alert levels unchanged", async () => {
    const userId = await newUser("SGD");
    const rent = await createBudget(userId, values(await categoryId(userId, "Rent"), { amount: "1400.00", alertPercent: 90 }));
    const food = await createBudget(userId, values(await categoryId(userId, "Groceries"), { amount: "400.00" }));
    // EUR-based: SGD 1.4, JPY 160.
    const saved = await saveProfile(
      userId,
      { displayName: "Ada", preferredCurrency: "JPY" },
      { expectedCurrency: "SGD", rates: { fromRate: "1.4", toRate: "160" } },
    );
    expect(saved).toEqual({ displayName: "Ada", preferredCurrency: "JPY" });
    expect(await getBudget(userId, rent.id, MONTH)).toMatchObject({ budget: { limit: "160000", currency: "JPY", alertPercent: 90 } });
    expect(await getBudget(userId, food.id, MONTH)).toMatchObject({ budget: { limit: "45714", currency: "JPY", alertPercent: 80 } });
  });

  test("a name-only save touches no budget", async () => {
    const userId = await newUser("SGD");
    const rent = await createBudget(userId, values(await categoryId(userId, "Rent")));
    const before = await client.query("select updated_at from budget_limits where budget_id = $1", [rent.id]);
    await saveProfile(userId, { displayName: "Ada", preferredCurrency: "SGD" }, { expectedCurrency: "SGD", rates: null });
    const after = await client.query("select updated_at from budget_limits where budget_id = $1", [rent.id]);
    expect(after.rows[0].updated_at).toEqual(before.rows[0].updated_at);
  });

  test("no usable rate: nothing is saved, neither the profile nor a budget", async () => {
    const userId = await newUser("SGD");
    const rent = await createBudget(userId, values(await categoryId(userId, "Rent")));
    expect(
      await saveProfile(userId, { displayName: "Ada", preferredCurrency: "PHP" }, { expectedCurrency: "SGD", rates: null }),
    ).toEqual({ error: "no-rate" });
    expect(await getProfile(userId)).toEqual({ displayName: null, preferredCurrency: "SGD" });
    expect(await rawBudget(rent.id)).toMatchObject({ limit_amount: "400.0000", currency: "SGD" });
  });

  test("without budgets, a change needs no rate", async () => {
    const userId = await newUser("SGD");
    expect(
      await saveProfile(userId, { displayName: null, preferredCurrency: "PHP" }, { expectedCurrency: "SGD", rates: null }),
    ).toEqual({ displayName: null, preferredCurrency: "PHP" });
  });

  test("a limit too large to store refuses the change and names its category", async () => {
    const userId = await newUser("USD");
    const rent = await createBudget(userId, values(await categoryId(userId, "Rent"), { amount: "999999999999.00", currency: "USD" }));
    expect(
      await saveProfile(
        userId,
        { displayName: null, preferredCurrency: "IDR" },
        { expectedCurrency: "USD", rates: { fromRate: "1.1", toRate: "17000" } },
      ),
    ).toEqual({ error: "too-large", category: "Rent" });
    expect(await getProfile(userId)).toMatchObject({ preferredCurrency: "USD" });
    expect(await rawBudget(rent.id)).toMatchObject({ currency: "USD" });
  });

  test("a currency changed in another tab meanwhile: nothing is saved", async () => {
    const userId = await newUser("SGD");
    await saveProfile(userId, { displayName: null, preferredCurrency: "EUR" });
    expect(
      await saveProfile(
        userId,
        { displayName: null, preferredCurrency: "JPY" },
        { expectedCurrency: "SGD", rates: { fromRate: "1.4", toRate: "160" } },
      ),
    ).toEqual({ error: "stale" });
    expect(await getProfile(userId)).toMatchObject({ preferredCurrency: "EUR" });
  });

  test("after a change, a budget save in the old currency is refused", async () => {
    const userId = await newUser("SGD");
    await saveProfile(userId, { displayName: null, preferredCurrency: "EUR" });
    expect(await createOrRefuse(userId, values(await categoryId(userId, "Rent"), { currency: "SGD" }), MONTH)).toEqual({
      error: "currency",
    });
  });
});

describe("the month's usage read", () => {
  test("sumByCategory over a month, expenses only, gives each budgeted category's parts", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const salary = await categoryId(userId, "Salary", "income");
    const account = await accountFor(userId, "SGD");
    const entry = { currency: "SGD" as const, accountId: account, tags: [], description: "x" };
    await createTransaction(userId, { ...entry, type: "expense", amount: "100.00", occurredOn: "2026-12-01", categoryId: groceries });
    await createTransaction(userId, { ...entry, type: "expense", amount: "50.00", occurredOn: "2026-12-31", categoryId: groceries });
    await createTransaction(userId, { ...entry, type: "expense", amount: "70.00", occurredOn: "2026-11-30", categoryId: groceries });
    await createTransaction(userId, { ...entry, type: "expense", amount: "20.00", occurredOn: "2027-01-01", categoryId: groceries });
    await createTransaction(userId, { ...entry, type: "income", amount: "900.00", occurredOn: "2026-12-10", categoryId: salary });
    const sums = await sumByCategory(userId, { ...EMPTY_FILTERS, type: "expense", from: "2026-12-01", to: "2026-12-31" });
    expect(sums.map((sum) => [sum.categoryId, sum.occurredOn, sum.amount]).sort()).toEqual([
      [groceries, "2026-12-01", "100.0000"],
      [groceries, "2026-12-31", "50.0000"],
    ]);
  });
});

describe("the tables' own guards", () => {
  async function insert(userId: string, category: string, type = "expense") {
    return client.query(
      `insert into budgets (user_id, category_id, category_type, updated_at)
       values ($1, $2, $3::transaction_type, now()) returning id`,
      [userId, category, type],
    );
  }

  async function insertLimit(userId: string, budgetId: string, overrides: Record<string, string | number | null> = {}) {
    const row = {
      from_month: "2026-12-01",
      until_month: null,
      limit_amount: "100",
      currency: "SGD",
      alert_percent: 80,
      ...overrides,
    };
    return client.query(
      `insert into budget_limits (user_id, budget_id, from_month, until_month, limit_amount, currency, alert_percent, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, now())`,
      [userId, budgetId, row.from_month, row.until_month, row.limit_amount, row.currency, row.alert_percent],
    );
  }

  test.each(["budgets", "budget_limits"])("RLS is on for %s, with no policies", async (table) => {
    const result = await client.query<{ relrowsecurity: boolean; policies: number }>(
      `select c.relrowsecurity, (select count(*)::int from pg_policies p where p.tablename = $1) as policies
       from pg_class c where c.relname = $1`,
      [table],
    );
    expect(result.rows[0]).toEqual({ relrowsecurity: true, policies: 0 });
  });

  test.each([
    [{ limit_amount: "0" }, "budget_limits_limit_amount_range"],
    [{ limit_amount: "1000000000000" }, "budget_limits_limit_amount_range"],
    [{ currency: "sgd" }, "budget_limits_currency_format"],
    [{ alert_percent: 0 }, "budget_limits_alert_percent_range"],
    [{ alert_percent: 101 }, "budget_limits_alert_percent_range"],
    [{ from_month: "2026-12-02" }, "budget_limits_from_month_first_day"],
    [{ until_month: "2026-12-31" }, "budget_limits_until_month_valid"],
    [{ until_month: "2026-11-01" }, "budget_limits_until_month_valid"],
  ])("%j is refused by %s", async (overrides, constraint) => {
    const userId = await newUser();
    const { rows } = await insert(userId, await categoryId(userId, "Groceries"));
    await expect(insertLimit(userId, rows[0].id, overrides)).rejects.toMatchObject({ constraint });
  });

  test("a limit is one per month, for its own user's budget, and goes with it", async () => {
    const userId = await newUser();
    const other = await newUser();
    const { rows } = await insert(userId, await categoryId(userId, "Groceries"));
    await insertLimit(userId, rows[0].id, { until_month: "2026-12-01" });
    await expect(insertLimit(userId, rows[0].id)).rejects.toMatchObject({
      constraint: "budget_limits_budget_id_from_month_key",
    });
    await expect(insertLimit(other, rows[0].id, { from_month: "2027-01-01" })).rejects.toMatchObject({
      constraint: "budget_limits_budget_id_user_id_fkey",
    });
    await client.query("delete from budgets where id = $1", [rows[0].id]);
    const left = await client.query("select count(*)::int as n from budget_limits where budget_id = $1", [rows[0].id]);
    expect(left.rows[0].n).toBe(0);
  });

  test("an income category is refused by the type check or the key", async () => {
    const userId = await newUser();
    const salary = await categoryId(userId, "Salary", "income");
    await expect(insert(userId, salary, "income")).rejects.toMatchObject({
      constraint: "budgets_category_type_expense",
    });
    await expect(insert(userId, salary)).rejects.toMatchObject({ constraint: "budgets_category_id_user_id_category_type_fkey" });
  });

  test("a second budget for one category is refused by the unique key", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    await insert(userId, groceries);
    await expect(insert(userId, groceries)).rejects.toMatchObject({ constraint: "budgets_user_id_category_id_key" });
  });

  test("a category with a budget can't be deleted (Phase 14 must delete the budget first)", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    await insert(userId, groceries);
    await expect(client.query("delete from categories where id = $1", [groceries])).rejects.toMatchObject({
      constraint: "budgets_category_id_user_id_category_type_fkey",
    });
  });
});
