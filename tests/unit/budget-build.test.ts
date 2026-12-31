import { describe, expect, test } from "vitest";

import { buildBudgetUsages } from "@/lib/budgets/build";
import type { BudgetView } from "@/lib/db/budgets";
import type { CategorySum } from "@/lib/db/history";

import { fakeLookup } from "./fx-rate-lookup-fake";

// Each budget's usage from the month's category sums (unit 6.1), with the fake rate lookup: EUR-based SGD 1.5
// and PHP 60 on 2026-12-01, so 60 PHP is 1.50 SGD. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Usage.

const NOW = new Date("2026-12-24T04:00:00Z");
const lookup = () => fakeLookup({ SGD: { "2026-12-01": "1.5" }, PHP: { "2026-12-01": "60" } });

function budget(id: string, name: string, limit = "400.00", currency = "SGD"): BudgetView {
  return { id: `b-${id}`, category: { id, name }, limit, currency, alertPercent: 80, repeats: true };
}

function sum(categoryId: string | null, amount: string, overrides: Partial<CategorySum> = {}): CategorySum {
  return {
    type: "expense",
    categoryId,
    categoryName: categoryId,
    currency: "SGD",
    occurredOn: "2026-12-05",
    amount,
    count: 1,
    ...overrides,
  };
}

describe("buildBudgetUsages", () => {
  test("spending in the preferred currency, summed per category", async () => {
    const result = await buildBudgetUsages(
      lookup(),
      [budget("groceries", "Groceries")],
      [sum("groceries", "200.0000"), sum("groceries", "128.0000", { occurredOn: "2026-12-10" })],
      "SGD",
      NOW,
    );
    expect(result.leftOut).toBe(0);
    expect(result.items[0].usage).toMatchObject({ kind: "amount", spent: "328.00", percent: "82%", state: "nearing" });
  });

  test("another currency converted at its date's rate, rounded once per budget", async () => {
    const result = await buildBudgetUsages(
      lookup(),
      [budget("groceries", "Groceries")],
      [sum("groceries", "0.0200"), sum("groceries", "60.0000", { currency: "PHP" })],
      "SGD",
      NOW,
    );
    expect(result.items[0].usage).toMatchObject({ spent: "1.52" });
  });

  test("entries with no rate are left out and counted; all left out is not available", async () => {
    const result = await buildBudgetUsages(
      lookup(),
      [budget("groceries", "Groceries"), budget("travel", "Travel")],
      [
        sum("groceries", "10.0000"),
        sum("groceries", "5.0000", { currency: "THB", count: 2 }),
        sum("travel", "100.0000", { currency: "THB" }),
      ],
      "SGD",
      NOW,
    );
    expect(result.leftOut).toBe(3);
    const byName = Object.fromEntries(result.items.map((item) => [item.budget.category.name, item.usage]));
    expect(byName.Groceries).toMatchObject({ kind: "amount", spent: "10.00" });
    expect(byName.Travel).toEqual({ kind: "unavailable" });
  });

  test("no spending is zero; other categories, uncategorised entries and incomes never count", async () => {
    const result = await buildBudgetUsages(
      lookup(),
      [budget("rent", "Rent", "1800.00")],
      [sum("groceries", "50.0000"), sum(null, "3.0000"), sum("rent", "99.0000", { type: "income" })],
      "SGD",
      NOW,
    );
    expect(result.items[0].usage).toMatchObject({ kind: "amount", spent: "0.00", percent: "0%", fill: 0 });
    expect(result.leftOut).toBe(0);
  });

  test("a budget whose currency isn't the preferred one is not available, never mixed", async () => {
    const result = await buildBudgetUsages(lookup(), [budget("rent", "Rent", "1800.00", "PHP")], [sum("rent", "10.0000")], "SGD", NOW);
    expect(result.items[0].usage).toEqual({ kind: "unavailable" });
  });

  test("ordered by share, highest first", async () => {
    const result = await buildBudgetUsages(
      lookup(),
      [budget("a", "Bills", "100.00"), budget("b", "Groceries", "100.00"), budget("c", "Dining out", "100.00")],
      [sum("a", "10.0000"), sum("b", "120.0000"), sum("c", "50.0000")],
      "SGD",
      NOW,
    );
    expect(result.items.map((item) => item.budget.category.name)).toEqual(["Groceries", "Dining out", "Bills"]);
  });

  test("no sums asks for no rates", async () => {
    const fake = lookup();
    await buildBudgetUsages(fake, [budget("a", "Bills")], [], "SGD", NOW);
    expect(fake.calls).toEqual([]);
  });
});
