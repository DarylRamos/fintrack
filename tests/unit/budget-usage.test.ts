import { describe, expect, test } from "vitest";

import { alertAmount, budgetMonth, budgetMonthOf, budgetState, budgetUsage, compareBudgetUsage, type BudgetUsage } from "@/lib/budgets/usage";

// A budget's usage figures, state and month (unit 6.1). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Usage.

function amount(usage: BudgetUsage) {
  if (usage.kind !== "amount") {
    throw new Error("expected figures");
  }
  return usage;
}

describe("budgetState", () => {
  test.each([
    ["0.00", "under"],
    ["319.99", "under"],
    ["320.00", "nearing"],
    ["399.99", "nearing"],
    ["400.00", "nearing"],
    ["400.01", "over"],
  ] as const)("%s of 400.00 at 80%% is %s", (spent, state) => {
    expect(budgetState(spent, "400.00", 80)).toBe(state);
  });

  test("an alert level of 100 has no nearing before the limit", () => {
    expect(budgetState("399.99", "400.00", 100)).toBe("under");
    expect(budgetState("400.00", "400.00", 100)).toBe("nearing");
    expect(budgetState("400.01", "400.00", 100)).toBe("over");
  });

  test("an alert level of 1", () => {
    expect(budgetState("3.99", "400.00", 1)).toBe("under");
    expect(budgetState("4.00", "400.00", 1)).toBe("nearing");
  });
});

describe("budgetUsage", () => {
  test("under the alert level: what is left and the share", () => {
    const usage = amount(budgetUsage("100.00", "400.00", 80, "SGD"));
    expect(usage).toMatchObject({
      spent: "100.00",
      limit: "400.00",
      remaining: { kind: "left", amount: "300.00" },
      percent: "25%",
      state: "under",
      fill: 0.25,
    });
  });

  test("nearing: 82%", () => {
    const usage = amount(budgetUsage("328.00", "400.00", 80, "SGD"));
    expect(usage.remaining).toEqual({ kind: "left", amount: "72.00" });
    expect(usage.percent).toBe("82%");
    expect(usage.state).toBe("nearing");
  });

  test("over: how far over, and a full bar", () => {
    const usage = amount(budgetUsage("425.00", "400.00", 80, "SGD"));
    expect(usage.remaining).toEqual({ kind: "over", amount: "25.00" });
    expect(usage.percent).toBe("106%");
    expect(usage.state).toBe("over");
    expect(usage.fill).toBe(1);
  });

  test("exactly at the limit: 100%, nothing left", () => {
    const usage = amount(budgetUsage("400.00", "400.00", 80, "SGD"));
    expect(usage.percent).toBe("100%");
    expect(usage.remaining).toEqual({ kind: "left", amount: "0.00" });
    expect(usage.fill).toBe(1);
  });

  test("never 100% by rounding on either side of the limit", () => {
    expect(amount(budgetUsage("399.98", "400.00", 80, "SGD")).percent).toBe("99%");
    expect(amount(budgetUsage("400.80", "400.00", 80, "SGD")).percent).toBe("101%");
  });

  test("no spending yet: an empty bar", () => {
    const usage = amount(budgetUsage("0.00", "400.00", 80, "SGD"));
    expect(usage).toMatchObject({ percent: "0%", state: "under", fill: 0, remaining: { kind: "left", amount: "400.00" } });
  });

  test("a tiny share reads <1%", () => {
    expect(amount(budgetUsage("0.50", "400.00", 80, "SGD")).percent).toBe("<1%");
  });

  test("JPY has no decimal places", () => {
    expect(amount(budgetUsage("12000", "10000", 80, "JPY")).remaining).toEqual({ kind: "over", amount: "2000" });
  });
});

describe("alertAmount", () => {
  test("the share of the limit, rounded to the currency", () => {
    expect(alertAmount("400.00", 80, "SGD")).toBe("320.00");
    expect(alertAmount("333.33", 75, "SGD")).toBe("250.00");
    expect(alertAmount("999", 50, "JPY")).toBe("500");
  });
});

describe("budgetMonth", () => {
  test.each([
    ["2026-12-01", "2026-12-31", 30],
    ["2026-12-24", "2026-12-31", 7],
    ["2026-12-31", "2026-12-31", 0],
    ["2027-02-10", "2027-02-28", 18],
    ["2028-02-10", "2028-02-29", 19],
    ["2027-04-30", "2027-04-30", 0],
  ] as const)("%s: to %s, %i days left", (today, to, daysLeft) => {
    const month = budgetMonth(today);
    expect(month.from).toBe(`${today.slice(0, 7)}-01`);
    expect(month.to).toBe(to);
    expect(month.daysLeft).toBe(daysLeft);
  });

  test("its label", () => {
    expect(budgetMonth("2026-12-24")).toMatchObject({ month: "2026-12", label: "December 2026" });
  });
});

describe("budgetMonthOf (unit 6.5)", () => {
  test("this month is as today sees it; an earlier one is whole and finished", () => {
    expect(budgetMonthOf("2026-12", "2026-12-24")).toEqual(budgetMonth("2026-12-24"));
    expect(budgetMonthOf("2026-02", "2026-12-24")).toEqual({
      month: "2026-02",
      from: "2026-02-01",
      to: "2026-02-28",
      label: "February 2026",
      daysLeft: 0,
      finished: true,
    });
  });
});

describe("compareBudgetUsage", () => {
  test("highest share first, not available last, then by name ignoring case", () => {
    const items = [
      { name: "rent", usage: budgetUsage("100.00", "1000.00", 80, "SGD") },
      { name: "Dining out", usage: { kind: "unavailable" } as const },
      { name: "Groceries", usage: budgetUsage("425.00", "400.00", 80, "SGD") },
      { name: "Bills", usage: budgetUsage("10.00", "100.00", 80, "SGD") },
      { name: "Transport", usage: budgetUsage("50.00", "100.00", 80, "SGD") },
    ];
    expect([...items].sort(compareBudgetUsage).map((item) => item.name)).toEqual([
      "Groceries",
      "Transport",
      "Bills",
      "rent",
      "Dining out",
    ]);
  });
});
