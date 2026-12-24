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
  return { categoryId: category, amount: "400.00", currency: "SGD", alertPercent: 80, ...overrides };
}

async function createBudget(userId: string, input: BudgetValues): Promise<BudgetView> {
  const result = await createOrRefuse(userId, input);
  if ("error" in result) {
    throw new Error(`The budget was refused: ${result.error}.`);
  }
  return result;
}

async function rawBudget(budgetId: string) {
  const result = await client.query<{ limit_amount: string; currency: string; alert_percent: number }>(
    "select limit_amount::text, currency, alert_percent from budgets where id = $1",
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
    });
    expect((await listBudgets(userId)).map((budget) => budget.category.name)).toEqual(["Dining out", "Groceries"]);
    expect(await getBudget(userId, added.id)).toEqual(added);
    expect(await countBudgets(userId)).toBe(2);
    expect(await rawBudget(added.id)).toEqual({ limit_amount: "1200.5000", currency: "SGD", alert_percent: 75 });
  });

  test("a user who never saved a profile budgets in the default currency, and gets a profile row", async () => {
    const userId = randomUUID();
    const added = await createBudget(userId, values(await categoryId(userId, "Rent"), { currency: "USD" }));
    expect(added.currency).toBe("USD");
    expect(await getProfile(userId)).toEqual({ displayName: null, preferredCurrency: "USD" });
  });

  test("an edit changes the limit, alert level and category", async () => {
    const userId = await newUser();
    const added = await createBudget(userId, values(await categoryId(userId, "Groceries")));
    const transport = await categoryId(userId, "Transport");
    expect(await updateBudget(userId, added.id, values(transport, { amount: "150.00", alertPercent: 100 }))).toEqual({
      id: added.id,
      category: { id: transport, name: "Transport" },
      limit: "150.00",
      currency: "SGD",
      alertPercent: 100,
    });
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
    expect(await deleteBudget(userId, added.id)).toBe(true);
    expect(await getBudget(userId, added.id)).toBeNull();
    expect(await deleteBudget(userId, added.id)).toBe(false);
    const left = await client.query("select count(*)::int as n from transactions where user_id = $1", [userId]);
    expect(left.rows[0].n).toBe(1);
  });
});

describe("refusals", () => {
  test("one budget per category, also on an edit", async () => {
    const userId = await newUser();
    const groceries = await categoryId(userId, "Groceries");
    const rent = await createBudget(userId, values(await categoryId(userId, "Rent")));
    await createBudget(userId, values(groceries));
    expect(await createOrRefuse(userId, values(groceries))).toEqual({ error: "taken" });
    expect(await updateBudget(userId, rent.id, values(groceries))).toEqual({ error: "taken" });
    expect(await countBudgets(userId)).toBe(2);
  });

  test("an income category, or one that doesn't exist, is refused", async () => {
    const userId = await newUser();
    expect(await createOrRefuse(userId, values(await categoryId(userId, "Salary", "income")))).toEqual({ error: "category" });
    expect(await createOrRefuse(userId, values(randomUUID()))).toEqual({ error: "category" });
  });

  test("a limit in a currency other than the preferred one is refused", async () => {
    const userId = await newUser("SGD");
    expect(await createOrRefuse(userId, values(await categoryId(userId, "Groceries"), { currency: "PHP" }))).toEqual({
      error: "currency",
    });
    expect(await countBudgets(userId)).toBe(0);
  });
});

describe("one user never reads, changes or deletes another's budgets", () => {
  test("cross-user", async () => {
    const owner = await newUser();
    const other = await newUser();
    const groceries = await categoryId(owner, "Groceries");
    const budget = await createBudget(owner, values(groceries));

    expect(await getBudget(other, budget.id)).toBeNull();
    expect(await listBudgets(other)).toEqual([]);
    expect(await countBudgets(other)).toBe(0);
    expect(await updateBudget(other, budget.id, values(await categoryId(other, "Groceries")))).toBeNull();
    expect(await deleteBudget(other, budget.id)).toBe(false);
    // The owner's category, used by the other user: the composite key refuses it.
    expect(await createOrRefuse(other, values(groceries))).toEqual({ error: "category" });
    expect(await getBudget(owner, budget.id)).toEqual(budget);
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
    expect(await getBudget(userId, rent.id)).toMatchObject({ limit: "160000", currency: "JPY", alertPercent: 90 });
    expect(await getBudget(userId, food.id)).toMatchObject({ limit: "45714", currency: "JPY", alertPercent: 80 });
  });

  test("a name-only save touches no budget", async () => {
    const userId = await newUser("SGD");
    const rent = await createBudget(userId, values(await categoryId(userId, "Rent")));
    const before = await client.query("select updated_at from budgets where id = $1", [rent.id]);
    await saveProfile(userId, { displayName: "Ada", preferredCurrency: "SGD" }, { expectedCurrency: "SGD", rates: null });
    const after = await client.query("select updated_at from budgets where id = $1", [rent.id]);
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
    expect(await createOrRefuse(userId, values(await categoryId(userId, "Rent"), { currency: "SGD" }))).toEqual({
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

describe("the table's own guards", () => {
  async function insert(userId: string, category: string, overrides: Record<string, string | number> = {}) {
    const row = { category_type: "expense", limit_amount: "100", currency: "SGD", alert_percent: 80, ...overrides };
    return client.query(
      `insert into budgets (user_id, category_id, category_type, limit_amount, currency, alert_percent, updated_at)
       values ($1, $2, $3::transaction_type, $4, $5, $6, now())`,
      [userId, category, row.category_type, row.limit_amount, row.currency, row.alert_percent],
    );
  }

  test("RLS is on, with no policies", async () => {
    const result = await client.query<{ relrowsecurity: boolean; policies: number }>(
      `select c.relrowsecurity, (select count(*)::int from pg_policies p where p.tablename = 'budgets') as policies
       from pg_class c where c.relname = 'budgets'`,
    );
    expect(result.rows[0]).toEqual({ relrowsecurity: true, policies: 0 });
  });

  test.each([
    [{ limit_amount: "0" }, "budgets_limit_amount_range"],
    [{ limit_amount: "1000000000000" }, "budgets_limit_amount_range"],
    [{ currency: "sgd" }, "budgets_currency_format"],
    [{ alert_percent: 0 }, "budgets_alert_percent_range"],
    [{ alert_percent: 101 }, "budgets_alert_percent_range"],
  ])("%j is refused by %s", async (overrides, constraint) => {
    const userId = await newUser();
    await expect(insert(userId, await categoryId(userId, "Groceries"), overrides)).rejects.toMatchObject({ constraint });
  });

  test("an income category is refused by the type check or the key", async () => {
    const userId = await newUser();
    const salary = await categoryId(userId, "Salary", "income");
    await expect(insert(userId, salary, { category_type: "income" })).rejects.toMatchObject({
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
