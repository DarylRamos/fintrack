import { describe, expect, test } from "vitest";
import { z } from "zod";

import { ALERT_PERCENT_MESSAGE, BUDGET_CATEGORY_MESSAGE, budgetSchema } from "@/lib/validation/budget";

// The budget form's and actions' schema (unit 6.1). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, What a budget holds.

const CATEGORY = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
const valid = { categoryId: CATEGORY, amount: "1,200.5", currency: "SGD", alertPercent: "80", repeats: false };

function errors(input: unknown) {
  const result = budgetSchema.safeParse(input);
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
}

describe("budgetSchema", () => {
  test("accepts a budget and makes the limit canonical", () => {
    expect(budgetSchema.parse(valid)).toEqual({ categoryId: CATEGORY, amount: "1200.50", currency: "SGD", alertPercent: 80, repeats: false });
  });

  test("whether it repeats must be said (unit 6.5)", () => {
    expect(budgetSchema.parse({ ...valid, repeats: true }).repeats).toBe(true);
    expect(budgetSchema.safeParse({ ...valid, repeats: undefined }).success).toBe(false);
  });

  test("parsing its own output gives the same result", () => {
    const once = budgetSchema.parse(valid);
    expect(budgetSchema.parse(once)).toEqual(once);
  });

  test("a category is required and must be an ID", () => {
    expect(errors({ ...valid, categoryId: "" }).categoryId).toEqual([BUDGET_CATEGORY_MESSAGE]);
    expect(errors({ ...valid, categoryId: "groceries" }).categoryId).toEqual([BUDGET_CATEGORY_MESSAGE]);
  });

  test.each([
    ["", "Enter an amount."],
    ["0", "Enter an amount above 0."],
    ["1000000000000", "Enter an amount up to 999,999,999,999."],
    ["12.345", "SGD amounts have at most 2 decimal places."],
    ["-5", "Enter the amount without a sign."],
  ])("limit %j: %s", (amount, message) => {
    expect(errors({ ...valid, amount }).amount).toEqual([message]);
  });

  test("JPY limits have no decimal places", () => {
    expect(errors({ ...valid, currency: "JPY", amount: "1500.5" }).amount).toEqual(["JPY amounts have no decimal places."]);
    expect(budgetSchema.parse({ ...valid, currency: "JPY", amount: "45,714" }).amount).toBe("45714");
  });

  test.each(["0", "101", "80.5", "eighty", "", " ", "-1", 0, 101, 80.5])("alert level %j is refused", (alertPercent) => {
    expect(errors({ ...valid, alertPercent }).alertPercent).toEqual([ALERT_PERCENT_MESSAGE]);
  });

  test.each([
    ["1", 1],
    [" 100 ", 100],
    [75, 75],
  ] as const)("alert level %j is %i", (alertPercent, expected) => {
    expect(budgetSchema.parse({ ...valid, alertPercent }).alertPercent).toBe(expected);
  });

  test("an unknown currency is refused", () => {
    expect(errors({ ...valid, currency: "XXX" }).currency).toEqual(["Choose a currency from the list."]);
  });
});
