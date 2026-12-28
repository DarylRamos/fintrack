import { describe, expect, test } from "vitest";

import { budgetUsage, budgetMonth } from "@/lib/budgets/usage";
import { affectsBudget, budgetAlert, type BudgetAlertKind, isSignificant, type SavedEntry } from "@/lib/notifications/rules";

// When a saved entry raises an alert (unit 6.3). See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Design.

const usage = (spent: string, alertPercent = 80) => budgetUsage(spent, "400.00", alertPercent, "SGD");
const raised = (...kinds: BudgetAlertKind[]) => new Set(kinds);

describe("budgetAlert", () => {
  test.each<[string, BudgetAlertKind[], BudgetAlertKind | null]>([
    ["319.99", [], null],
    ["320.00", [], "budget_nearing"],
    ["400.00", [], "budget_nearing"],
    ["400.01", [], "budget_over"],
    ["320.00", ["budget_nearing"], null],
    ["400.01", ["budget_nearing"], "budget_over"],
    ["900.00", ["budget_over"], null],
    // Back under the limit after "over": nearing would be old news.
    ["390.00", ["budget_over"], null],
    ["0.00", ["budget_nearing", "budget_over"], null],
  ])("spent %s of 400 at 80%%, raised %j: %s", (spent, already, expected) => {
    expect(budgetAlert(usage(spent), raised(...already))).toBe(expected);
  });

  test("an alert level of 100: nearing exactly at the limit, over past it", () => {
    expect(budgetAlert(usage("399.99", 100), raised())).toBeNull();
    expect(budgetAlert(usage("400.00", 100), raised())).toBe("budget_nearing");
    expect(budgetAlert(usage("400.01", 100), raised())).toBe("budget_over");
  });

  test("no usable rate: nothing", () => {
    expect(budgetAlert({ kind: "unavailable" }, raised())).toBeNull();
  });
});

describe("affectsBudget", () => {
  const month = budgetMonth("2026-12-27");
  const entry: SavedEntry = {
    id: "x",
    type: "expense",
    amount: "1.00",
    currency: "SGD",
    occurredOn: "2026-12-01",
    description: "x",
    categoryId: "c",
  };
  test.each<[string, Partial<SavedEntry>, boolean]>([
    ["the month's first day", {}, true],
    ["its last day, still to come", { occurredOn: "2026-12-31" }, true],
    ["the month before", { occurredOn: "2026-11-30" }, false],
    ["the month after", { occurredOn: "2027-01-01" }, false],
    ["an income", { type: "income" }, false],
    ["no category", { categoryId: null }, false],
  ])("%s", (_name, change, expected) => {
    expect(affectsBudget({ ...entry, ...change }, month)).toBe(expected);
  });
});

test("isSignificant: above the amount, never at it", () => {
  expect(isSignificant("1000.01", "1000.00")).toBe(true);
  expect(isSignificant("1000.00", "1000.00")).toBe(false);
  expect(isSignificant("999999999999", "1000")).toBe(true);
});
