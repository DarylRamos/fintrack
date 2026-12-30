import { describe, expect, test } from "vitest";

import { buildBudgetUsages } from "@/lib/budgets/build";
import {
  budgetAsOf,
  type BudgetLimit,
  type BudgetPlan,
  budgetsIn,
  firstBudgetMonth,
  limitIn,
  monthBefore,
  monthsBetween,
  planDelete,
  planEdit,
} from "@/lib/budgets/limits-by-month";
import { addOutside, budgetTotal } from "@/lib/budgets/total";
import { buildBudgetPeriod, periodChart, periodVerdict } from "@/lib/budgets/year";
import type { CategorySum } from "@/lib/db/history";

import { fakeLookup } from "./fx-rate-lookup-fake";

// Budgets by month (unit 6.5): which limit a month has, what the writes do, the total, the spending outside the budgets,
// and a year's or All time's results. The fake rates: EUR-based SGD 1.5 and PHP 60, so 60 PHP is 1.50 SGD; THB has none.
// See context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md.

const NOW = new Date("2026-12-20T04:00:00Z");
const THIS_MONTH = "2026-12";
const DAYS = monthsBetween("2025-01", "2026-12").map((month) => `${month}-01`);
const RATES = {
  SGD: Object.fromEntries(DAYS.map((day) => [day, "1.5"])),
  PHP: Object.fromEntries(DAYS.map((day) => [day, "60"])),
};

function row(from: string, until: string | null, limit = "400.00"): BudgetLimit {
  return { id: `${from}`, from, until, limit, currency: "SGD", alertPercent: 80 };
}

function plan(name: string, ...limits: BudgetLimit[]): BudgetPlan {
  return { id: `b-${name}`, category: { id: name, name }, limits };
}

function sum(category: string | null, date: string, amount: string, currency = "SGD"): CategorySum {
  return { type: "expense", categoryId: category, categoryName: category, currency, occurredOn: date, amount, count: 1 };
}

describe("months", () => {
  test("before, and between, across a year's end", () => {
    expect(monthBefore("2027-01")).toBe("2026-12");
    expect(monthBefore("2026-10")).toBe("2026-09");
    expect(monthsBetween("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(monthsBetween("2027-01", "2026-12")).toEqual([]);
  });
});

describe("the limit a month has", () => {
  const rows = [row("2026-03", "2026-03", "1.00"), row("2026-06", "2026-08", "2.00"), row("2026-09", null, "3.00")];

  test.each([
    ["2026-02", null],
    ["2026-03", "1.00"],
    ["2026-04", null],
    ["2026-06", "2.00"],
    ["2026-08", "2.00"],
    ["2026-09", "3.00"],
    ["2030-01", "3.00"],
  ])("%s", (month, limit) => {
    expect(limitIn(rows, month)?.limit ?? null).toBe(limit);
    expect(limitIn([...rows].reverse(), month)?.limit ?? null).toBe(limit);
  });

  test("a one-month change ends the budget, though an earlier limit carried on", () => {
    expect(limitIn([row("2026-01", null), row("2026-05", "2026-05")], "2026-06")).toBeNull();
  });

  test("a month's budgets, a budget as it last was, and the first month", () => {
    const plans = [plan("A", ...rows), plan("B", row("2026-05", "2026-05")), plan("Empty")];
    expect(budgetsIn(plans, "2026-05").map((budget) => budget.category.name)).toEqual(["B"]);
    expect(budgetsIn(plans, "2026-07")).toMatchObject([{ limit: "2.00", repeats: false }]);
    expect(budgetAsOf(plans[1], "2026-12")).toMatchObject({ ended: "2026-05", budget: { limit: "400.00" } });
    expect(budgetAsOf(plans[0], "2026-12")).toMatchObject({ ended: null, budget: { repeats: true } });
    expect(budgetAsOf(plans[2], "2026-12")).toBeNull();
    expect(firstBudgetMonth(plans)).toBe("2026-03");
    expect(firstBudgetMonth([])).toBeNull();
  });
});

describe("what the writes do", () => {
  test("an edit changes this month's row, or starts one and ends the earlier", () => {
    expect(planEdit([row("2026-12", null)], "2026-12")).toEqual({ kind: "update", id: "2026-12" });
    expect(planEdit([row("2026-10", null)], "2027-01")).toEqual({ kind: "split", endId: "2026-10", endMonth: "2026-12" });
    expect(planEdit([row("2026-10", "2026-11")], "2026-12")).toEqual({ kind: "missing" });
    expect(planEdit([], "2026-12")).toEqual({ kind: "missing" });
  });

  test("a delete removes a budget begun this month, or ends an older one", () => {
    expect(planDelete([row("2026-12", null)], "2026-12")).toEqual({ kind: "remove" });
    expect(planDelete([row("2026-10", null)], "2026-12")).toEqual({
      kind: "end",
      removeIds: [],
      endId: "2026-10",
      endMonth: "2026-11",
    });
    // The earlier row had already ended when this month's began.
    expect(planDelete([row("2026-10", "2026-11"), row("2026-12", null)], "2026-12")).toEqual({
      kind: "end",
      removeIds: ["2026-12"],
      endId: null,
      endMonth: "2026-11",
    });
    expect(planDelete([row("2026-10", "2026-11")], "2026-12")).toEqual({ kind: "missing" });
  });
});

describe("the total budget", () => {
  async function total(sums: CategorySum[], plans = [plan("A", row("2026-01", null)), plan("B", row("2026-01", null, "100.00"))]) {
    const usages = await buildBudgetUsages(fakeLookup(RATES), budgetsIn(plans, THIS_MONTH), sums, "SGD", NOW);
    return budgetTotal(usages.items, "SGD");
  }

  test("the budgets' own figures added up; a category over is counted though the total is fine", async () => {
    const result = await total([sum("A", "2026-12-05", "50"), sum("B", "2026-12-05", "130"), sum("C", "2026-12-05", "999")]);
    expect(result).toMatchObject({
      overCount: 1,
      usage: { spent: "180.00", limit: "500.00", percent: "36%", state: "under", remaining: { kind: "left", amount: "320.00" } },
    });
  });

  test("exactly at the total is within; past it is over", async () => {
    expect((await total([sum("A", "2026-12-05", "500")]))?.usage).toMatchObject({ state: "under", percent: "100%" });
    expect((await total([sum("A", "2026-12-05", "500.01")]))?.usage).toMatchObject({ state: "over", fill: 1 });
  });

  test("uncounted spending keeps its budget's limit; no budgets, no total", async () => {
    expect((await total([sum("A", "2026-12-05", "10", "THB")]))?.usage).toMatchObject({ spent: "0.00", limit: "500.00" });
    expect(await total([], [])).toBeNull();
  });
});

describe("a year", () => {
  const months = monthsBetween("2026-01", "2026-12");
  const build = (plans: BudgetPlan[], sums: CategorySum[], of = months, lookup = fakeLookup(RATES)) =>
    buildBudgetPeriod({ lookup, plans, months: of, thisMonth: THIS_MONTH, sums, currency: "SGD", now: NOW });

  test("each month against the limits it had, with what was outside them", async () => {
    const plans = [
      plan("Food", row("2026-09", "2026-10", "100.00"), row("2026-11", null, "200.00")),
      plan("Fun", row("2026-10", "2026-10", "50.00")),
    ];
    const lookup = fakeLookup(RATES);
    const result = await build(
      plans,
      [
        sum("Food", "2026-08-05", "900"), // before any budget
        sum("Food", "2026-09-05", "150"),
        sum("Food", "2026-10-05", "100"),
        sum("Fun", "2026-10-05", "2400", "PHP"), // 60.00
        sum("Food", "2026-11-05", "150"),
        sum("Fun", "2026-11-05", "70"), // no longer budgeted
        sum(null, "2026-11-06", "5"),
        sum("Food", "2026-12-05", "20"),
      ],
      months,
      lookup,
    );
    expect(result.months.map((month) => [month.month, month.state, month.running])).toEqual([
      ["2026-09", "over", false],
      ["2026-10", "over", false],
      ["2026-11", "within", false],
      ["2026-12", "within", true],
    ]);
    expect(result.months[0].over).toEqual([{ name: "Food", by: "50.00" }]);
    // The month's total isn't over by much, but one category is.
    expect(result.months[1].over).toEqual([{ name: "Fun", by: "10.00" }]);
    expect(result.total).toMatchObject({ spent: "480.00", limit: "650.00" });
    expect(result.outside).toEqual({
      total: "75.00",
      categories: [
        { id: "Fun", name: "Fun", amount: "70.00" },
        { id: null, name: null, amount: "5.00" },
      ],
    });
    // However many months, the rates are asked for once.
    expect(lookup.calls.filter((call) => call.kind === "onOrBefore")).toHaveLength(1);
    expect(periodVerdict(result.months)).toEqual({
      judged: 3,
      within: 1,
      over: 2,
      uncounted: 0,
      onlyMonth: null,
      running: { month: "2026-12", state: "within" },
    });
  });

  test("this month counts as soon as it is over, never as a success", async () => {
    const plans = [plan("Food", row("2026-12", null, "10.00"))];
    const fine = await build(plans, [sum("Food", "2026-12-05", "9")]);
    expect(periodVerdict(fine.months)).toMatchObject({ judged: 0, onlyMonth: null, running: { state: "within" } });
    const over = await build(plans, [sum("Food", "2026-12-05", "11")]);
    expect(periodVerdict(over.months)).toMatchObject({ judged: 1, over: 1, onlyMonth: "2026-12", running: null });
  });

  test("spending with no exchange rate is never within, only in its own month", async () => {
    const result = await build(
      [plan("Food", row("2026-10", null))],
      [sum("Food", "2026-10-05", "5", "THB"), sum("Fun", "2026-11-05", "5", "THB"), sum("Food", "2026-11-05", "1")],
    );
    expect(result.months.map((month) => month.state)).toEqual(["uncounted", "within", "within"]);
    expect(result.leftOut).toBe(2);
    expect(periodVerdict(result.months)).toMatchObject({ judged: 2, within: 1, uncounted: 1 });
  });

  test("a chart always has twelve slots: empty, drawn and still to come", async () => {
    const result = await build([plan("Food", row("2026-10", null, "100.00"))], [sum("Food", "2026-10-05", "150")]);
    const chart = periodChart(result, months, "2026-11", "SGD");
    expect(chart.unit).toBe("month");
    expect(chart.points).toHaveLength(12);
    expect(chart.points[8]).toMatchObject({ key: "2026-09", state: "empty", spent: null, spentValue: null, limitValue: null });
    expect(chart.points[9]).toMatchObject({ state: "over", spent: "150.00", limit: "100.00" });
    expect(chart.points[9].spentValue! / chart.points[9].limitValue!).toBeCloseTo(1.5);
    expect(chart.points[11].state).toBe("ahead");
    expect(chart.ticks[0]).toEqual({ amount: "0.00", value: 0 });
    expect(chart.ticks[chart.ticks.length - 1].value).toBe(1);
  });

  test("All time: a bar per year, counting its months", async () => {
    const all = monthsBetween("2025-11", "2026-12");
    const result = await build(
      [plan("Food", row("2025-11", null, "100.00"))],
      [sum("Food", "2025-12-05", "150"), sum("Food", "2026-01-05", "10")],
      all,
    );
    const chart = periodChart(result, ["2025", "2026"], THIS_MONTH, "SGD");
    expect(chart.unit).toBe("year");
    expect(chart.points).toMatchObject([
      { key: "2025", state: "over", monthsOver: 1, monthsBudgeted: 2, spent: "150.00", limit: "200.00" },
      { key: "2026", state: "within", monthsOver: 0, monthsBudgeted: 12, spent: "10.00", limit: "1200.00" },
    ]);
  });

  test("no budgets: nothing to show, and the chart still has an axis", async () => {
    const result = await build([], [sum("Food", "2026-12-05", "9")]);
    expect(result).toEqual({ months: [], total: null, outside: null, leftOut: 0 });
    expect(periodChart(result, months, THIS_MONTH, "SGD").ticks.length).toBeGreaterThan(1);
    expect(addOutside([], "SGD")).toBeNull();
  });
});
