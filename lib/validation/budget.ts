import { z } from "zod";

import { moneyShape, withCanonicalAmount } from "@/lib/validation/money";

// A budget's fields (unit 6.1), shared by the budget form (browser) and the budget actions (server). Holds no
// secrets. The limit is `amount` with its `currency` (unit 2.1's money shape), so the Amount field and its
// messages are reused; the currency is always the preferred one (Question C, Alternative): the form sends the
// one it was shown, and the data layer refuses a save whose currency is no longer the profile's. Whether the
// category is one of the user's expense categories without a budget this month is the data layer's check. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, What a budget holds.

// A new budget's alert level, and the range allowed (Question D).
export const DEFAULT_ALERT_PERCENT = 80;
export const ALERT_PERCENT_MIN = 1;
export const ALERT_PERCENT_MAX = 100;

export const BUDGET_CATEGORY_MESSAGE = "Choose a category from the list.";
export const BUDGET_TAKEN_MESSAGE = "This category already has a budget.";
export const ALERT_PERCENT_MESSAGE = `Enter a whole percent from ${ALERT_PERCENT_MIN} to ${ALERT_PERCENT_MAX}.`;

export const budgetIdSchema = z.uuid();

export const budgetCategoryIdSchema = z.uuid({ error: BUDGET_CATEGORY_MESSAGE });

// A whole percent, 1 to 100. The form's number input sends text; the action parses the form's output (a
// number) again.
export const alertPercentSchema = z
  .union([z.number(), z.string()], { error: ALERT_PERCENT_MESSAGE })
  .transform((value, ctx) => {
    const text = typeof value === "number" ? String(value) : value.trim();
    const percent = /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
    if (!Number.isInteger(percent) || percent < ALERT_PERCENT_MIN || percent > ALERT_PERCENT_MAX) {
      ctx.addIssue({ code: "custom", message: ALERT_PERCENT_MESSAGE });
      return z.NEVER;
    }
    return percent;
  });

export const budgetSchema = z
  .object({
    categoryId: budgetCategoryIdSchema,
    ...moneyShape,
    alertPercent: alertPercentSchema,
    // Unit 6.5: whether the limit carries into later months, or is for this month only.
    repeats: z.boolean(),
  })
  .transform(withCanonicalAmount);

export type BudgetInput = z.input<typeof budgetSchema>;
export type BudgetValues = z.output<typeof budgetSchema>;
