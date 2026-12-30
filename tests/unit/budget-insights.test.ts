import { describe, expect, test, vi } from "vitest";

import { buildBudgetUsages } from "@/lib/budgets/build";
import { buildBudgetMessage, previousMonth } from "@/lib/budgets/insights";
import { budgetMonth, budgetMonthOf } from "@/lib/budgets/usage";
import type { BudgetView } from "@/lib/db/budgets";
import type { CategorySum } from "@/lib/db/history";

import { fakeLookup } from "./fx-rate-lookup-fake";

// What the dashboard's budgets message says (unit 6.4). The fake rates: EUR-based SGD 1.5 and PHP 60, so 60 PHP is
// 1.50 SGD; THB has none. See context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md.

const RATES = {
  SGD: { "2026-11-20": "1.5", "2026-12-01": "1.5", "2026-12-14": "1.5" },
  PHP: { "2026-11-20": "60", "2026-12-01": "60", "2026-12-14": "60" },
};

function budget(name: string, limit = "400.00", overrides: Partial<BudgetView> = {}): BudgetView {
  return { id: `b-${name}`, category: { id: name, name }, limit, currency: "SGD", alertPercent: 80, repeats: true, ...overrides };
}

function sum(category: string, day: string, amount: string, currency = "SGD"): CategorySum {
  return {
    type: "expense",
    categoryId: category,
    categoryName: category,
    currency,
    occurredOn: day.length === 2 ? `2026-12-${day}` : day,
    amount,
    count: 1,
  };
}

async function message(
  budgets: BudgetView[],
  sums: CategorySum[],
  { today = "2026-12-20", last = [] as CategorySum[] } = {},
) {
  const now = new Date(`${today}T04:00:00Z`);
  const lookup = fakeLookup(RATES);
  const readLastMonth = vi.fn(async () => last);
  const usages = await buildBudgetUsages(lookup, budgets, sums, "SGD", now);
  const result = await buildBudgetMessage({
    lookup,
    usages,
    month: budgetMonth(today),
    today,
    currency: "SGD",
    now,
    sums,
    readLastMonth,
  });
  return { result, readLastMonth };
}

describe("the headline", () => {
  test("no budgets", async () => {
    const { result } = await message([], []);
    expect(result.headline).toEqual({ kind: "none" });
  });

  test("all within: what is left across them; last month isn't read", async () => {
    const { result, readLastMonth } = await message(
      [budget("Groceries"), budget("Travel", "300.00")],
      [sum("Groceries", "05", "60.0000")],
    );
    expect(result.headline).toEqual({ kind: "within", total: 2, onlyName: null, left: "640.00", lastDay: false });
    expect(readLastMonth).not.toHaveBeenCalled();
  });

  test("one budget is named; the month's last day", async () => {
    const { result } = await message([budget("Groceries")], [sum("Groceries", "05", "60")], { today: "2026-12-31" });
    expect(result.headline).toMatchObject({ kind: "within", onlyName: "Groceries", lastDay: true });
  });

  test("nothing spent", async () => {
    const { result } = await message([budget("Groceries"), budget("Travel")], []);
    expect(result.headline).toEqual({ kind: "unspent" });
  });

  test("close to a limit, and exactly at it, is still within", async () => {
    const { result } = await message(
      [budget("Groceries"), budget("Travel"), budget("Rent")],
      [sum("Groceries", "05", "400"), sum("Travel", "05", "328")],
    );
    expect(result.headline).toEqual({ kind: "close", total: 3, close: 2, onlyName: null });
    expect(result.over).toEqual([]);
  });

  test("uncounted spending never congratulates, whether some or all of a budget's", async () => {
    const some = await message(
      [budget("Groceries")],
      [sum("Groceries", "05", "10"), sum("Groceries", "05", "10", "THB")],
    );
    expect(some.result.headline).toEqual({ kind: "uncounted" });
    expect(some.result.leftOut).toBe(1);
    const all = await message([budget("Groceries"), budget("Travel")], [sum("Groceries", "05", "10", "THB")]);
    expect(all.result.headline).toEqual({ kind: "uncounted" });
    const otherCurrency = await message([budget("Groceries", "400.00", { currency: "USD" })], []);
    expect(otherCurrency.result.headline).toEqual({ kind: "uncounted" });
  });

  test("over comes before everything else, furthest over first", async () => {
    const { result, readLastMonth } = await message(
      [budget("Groceries"), budget("Travel"), budget("Rent"), budget("Health")],
      [
        sum("Groceries", "05", "445"),
        sum("Travel", "05", "900"),
        sum("Rent", "05", "390"),
        sum("Health", "05", "1", "THB"),
      ],
    );
    expect(result.headline).toEqual({ kind: "over", names: ["Travel", "Groceries"] });
    expect(result.nearing.map((entry) => entry.item.budget.category.name)).toEqual(["Rent"]);
    // Health's spending is unknown, so nothing is said about "your other budgets".
    expect(readLastMonth).toHaveBeenCalledTimes(1);
  });
});

describe("a finished month (unit 6.5)", () => {
  async function november(sums: CategorySum[]) {
    const now = new Date("2026-12-20T04:00:00Z");
    const lookup = fakeLookup(RATES);
    const usages = await buildBudgetUsages(lookup, [budget("Groceries")], sums, "SGD", now);
    return buildBudgetMessage({
      lookup,
      usages,
      month: budgetMonthOf("2026-11", "2026-12-20"),
      today: "2026-12-20",
      currency: "SGD",
      now,
      sums,
      readLastMonth: async () => [],
    });
  }

  test("close to the limit was simply within, with nothing left to watch", async () => {
    const result = await november([sum("Groceries", "2026-11-20", "390")]);
    expect(result.headline).toMatchObject({ kind: "within", left: "10.00", lastDay: true });
    expect(result.nearing).toEqual([]);
  });

  test("the day it went over is never ahead", async () => {
    const result = await november([sum("Groceries", "2026-11-30", "500")]);
    expect(result.over[0].insights.crossed).toEqual({ date: "2026-11-30", ahead: false });
    expect(result.over[0].insights.lastMonth).toEqual({ kind: "none" });
  });
});

describe("over budget", () => {
  test("at most three in detail, and how many more", async () => {
    const names = ["A", "B", "C", "D", "E"];
    const { result } = await message(
      [...names.map((name) => budget(name, "10.00")), budget("Rent"), budget("Travel")],
      [...names.map((name) => sum(name, "05", "20")), sum("Rent", "05", "90")],
    );
    expect(result.over).toHaveLength(3);
    expect(result.moreOver).toBe(2);
  });

  test("uncounted spending in the over budget itself: no comparison with last month", async () => {
    const { result } = await message(
      [budget("Groceries"), budget("Travel")],
      [sum("Groceries", "05", "500"), sum("Groceries", "06", "5", "THB")],
      { last: [sum("Groceries", "2026-11-20", "100")] },
    );
    // The month's total isn't complete, so it isn't compared.
    expect(result.over[0].insights.lastMonth).toBeNull();
  });

  test("the day it crossed: exactly at the limit isn't over yet", async () => {
    const { result } = await message(
      [budget("Groceries")],
      [sum("Groceries", "18", "0.01"), sum("Groceries", "05", "150"), sum("Groceries", "12", "250")],
    );
    expect(result.over[0].insights.crossed).toEqual({ date: "2026-12-18", ahead: false });
  });

  test("a crossing dated after today is ahead; today isn't", async () => {
    const sums = [sum("Groceries", "05", "300"), sum("Groceries", "20", "200")];
    const today = await message([budget("Groceries")], sums);
    expect(today.result.over[0].insights.crossed).toEqual({ date: "2026-12-20", ahead: false });
    const ahead = await message([budget("Groceries")], sums, { today: "2026-12-19" });
    expect(ahead.result.over[0].insights.crossed).toEqual({ date: "2026-12-20", ahead: true });
  });

  test("the biggest day adds a day's currencies; the earliest wins a tie; one day alone says nothing", async () => {
    const mixed = await message(
      [budget("Groceries", "10.00")],
      // 5 + 400 PHP (10.00) = 15.00 on the 14th.
      [sum("Groceries", "05", "10"), sum("Groceries", "14", "5"), sum("Groceries", "14", "400", "PHP")],
    );
    expect(mixed.result.over[0].insights.biggestDay).toEqual({ date: "2026-12-14", amount: "15.00", percent: "60%" });
    const tie = await message(
      [budget("Groceries", "10.00")],
      [sum("Groceries", "12", "20"), sum("Groceries", "05", "20")],
    );
    expect(tie.result.over[0].insights.biggestDay).toMatchObject({ date: "2026-12-05", percent: "50%" });
    const one = await message([budget("Groceries", "10.00")], [sum("Groceries", "12", "20")]);
    expect(one.result.over[0].insights.biggestDay).toBeNull();
  });

  test("against last month: more, less, none, equal, and no rate", async () => {
    const against = async (last: CategorySum[]) =>
      (await message([budget("Groceries")], [sum("Groceries", "05", "445")], { last })).result.over[0].insights
        .lastMonth;
    expect(await against([sum("Groceries", "2026-11-20", "360")])).toEqual({ kind: "more", by: "85.00" });
    expect(await against([sum("Groceries", "2026-11-20", "520")])).toEqual({ kind: "less", amount: "520.00" });
    expect(await against([sum("Travel", "2026-11-20", "520")])).toEqual({ kind: "none" });
    expect(await against([sum("Groceries", "2026-11-20", "445")])).toBeNull();
    expect(
      await against([sum("Groceries", "2026-11-20", "100"), sum("Groceries", "2026-11-20", "1", "THB")]),
    ).toBeNull();
  });
});

describe("close to a limit", () => {
  const nearing = async (today: string, spent = "328") =>
    (await message([budget("Groceries")], [sum("Groceries", "01", spent)], { today })).result.nearing[0];

  test("a day's share of what is left, today included, rounded down", async () => {
    expect(await nearing("2026-12-01")).toMatchObject({ left: "72.00", perDay: "2.32" });
    expect(await nearing("2026-12-29")).toMatchObject({ left: "72.00", perDay: "24.00" });
  });

  test("no daily amount on the last day, or when it rounds to zero; nothing left at the limit", async () => {
    expect(await nearing("2026-12-31")).toMatchObject({ left: "72.00", perDay: null });
    expect(await nearing("2026-12-01", "399.90")).toMatchObject({ left: "0.10", perDay: null });
    expect(await nearing("2026-12-10", "400")).toMatchObject({ left: null, perDay: null });
  });

  test("at most three lines, the rest counted", async () => {
    const names = ["A", "B", "C", "D"];
    const { result } = await message(
      names.map((name) => budget(name)),
      names.map((name) => sum(name, "05", "350")),
    );
    expect(result.nearing).toHaveLength(3);
    expect(result.moreNearing).toBe(1);
  });
});

test("the previous month, over a year's end and into February", () => {
  expect(previousMonth(budgetMonth("2027-01-15"))).toEqual({ month: "2026-12", from: "2026-12-01", to: "2026-12-31" });
  expect(previousMonth(budgetMonth("2028-03-31"))).toEqual({ month: "2028-02", from: "2028-02-01", to: "2028-02-29" });
});
